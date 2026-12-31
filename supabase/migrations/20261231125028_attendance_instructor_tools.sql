create table public.work_session_reviews (
  session_id uuid primary key references public.work_sessions(id) on delete cascade,
  note text not null default '' check (char_length(note) <= 1500),
  photo_jpeg text check (
    char_length(photo_jpeg) <= 800000 and left(photo_jpeg, 4) = '/9j/'
    and photo_jpeg ~ '^[A-Za-z0-9+/]+={0,2}$'
  ),
  updated_at timestamptz not null default statement_timestamp()
);

alter table public.work_session_reviews enable row level security;
revoke all on public.work_session_reviews from public, anon, authenticated;
grant select, insert, update (note, photo_jpeg, updated_at)
  on public.work_session_reviews to authenticated;

create policy work_session_reviews_read on public.work_session_reviews for select to authenticated
  using ((select attendance_private.is_admin()) or exists (
    select 1 from public.work_sessions as s
    where s.id = session_id and s.instructor_id = (select auth.uid())
  ));

create function attendance_private.can_review_session(p_id uuid) returns boolean
language sql stable security invoker set search_path = ''
as $$
  select exists (
    select 1 from public.work_sessions as s
    join public.work_profiles as author on author.id = s.instructor_id
    where s.id = p_id and author.id = (select auth.uid())
      and author.role = 'instructor' and not author.must_change_password
      and s.checked_in_at is not null and s.canceled_at is null
  );
$$;
revoke all on function attendance_private.can_review_session(uuid) from public, anon;
grant execute on function attendance_private.can_review_session(uuid) to authenticated;

create policy work_session_reviews_insert on public.work_session_reviews for insert to authenticated
  with check (attendance_private.can_review_session(session_id));
create policy work_session_reviews_update on public.work_session_reviews for update to authenticated
  using (attendance_private.can_review_session(session_id))
  with check (attendance_private.can_review_session(session_id));

create function public.work_save_session_review(
  p_id uuid, p_note text, p_photo_jpeg text, p_replace_photo boolean
) returns public.work_session_reviews
language plpgsql security invoker set search_path = ''
as $$
declare saved public.work_session_reviews;
begin
  if not attendance_private.can_review_session(p_id) then raise exception 'WORK_REVIEW_NOT_ALLOWED'; end if;
  insert into public.work_session_reviews as current_review(session_id, note, photo_jpeg)
  values (p_id, coalesce(btrim(p_note), ''), case when p_replace_photo then p_photo_jpeg end)
  on conflict (session_id) do update
    set note = excluded.note,
      photo_jpeg = case when p_replace_photo then excluded.photo_jpeg else current_review.photo_jpeg end,
      updated_at = statement_timestamp()
  returning * into saved;
  return saved;
end;
$$;

revoke all on function public.work_save_session_review(uuid, text, text, boolean) from public, anon;
grant execute on function public.work_save_session_review(uuid, text, text, boolean) to authenticated;

-- Derive the available swap from the assigned contract and the current four sessions.
-- The private contract table is read only after checking the session owner's identity.
create function attendance_private.work_rest_option(p_id uuid)
returns table (rest_at timestamptz, contract_start timestamp, contract_end date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  lesson public.work_sessions;
  local_slot timestamp;
  first_in_month date;
  fifth_in_month date;
  open_slots integer;
  missing_day date;
begin
  select s.* into lesson
  from public.work_sessions as s
  join public.work_profiles as p on p.id = s.instructor_id
  where s.id = p_id
    and ((s.instructor_id = (select auth.uid()) and p.role = 'instructor' and not p.must_change_password)
      or (select attendance_private.is_admin()))
    and s.checked_in_at is null and s.canceled_at is null and s.starts_at > statement_timestamp();
  if not found then return; end if;

  local_slot := lesson.starts_at at time zone 'Asia/Seoul';
  first_in_month := local_slot::date - ((extract(day from local_slot)::integer - 1) / 7) * 7;
  fifth_in_month := first_in_month + 28;
  if date_trunc('month', first_in_month::timestamp) <> date_trunc('month', fifth_in_month::timestamp) then
    return;
  end if;

  select count(s.id), min(day::date) filter (where s.id is null) into open_slots, missing_day
  from generate_series(first_in_month::timestamp, fifth_in_month::timestamp, interval '7 days') as day
  left join public.work_sessions as s
    on s.instructor_id = lesson.instructor_id and s.center = lesson.center and s.course = lesson.course
    and s.starts_at = ((day::date + local_slot::time) at time zone 'Asia/Seoul') and s.canceled_at is null;
  if open_slots <> 4 or ((missing_day + local_slot::time) at time zone 'Asia/Seoul') <= statement_timestamp() then
    return;
  end if;

  return query
    select ((missing_day + local_slot::time) at time zone 'Asia/Seoul'), c.first_at, c.ends_on
    from attendance_private.work_weekly_contracts as c
    where c.instructor_id = lesson.instructor_id and c.center = lesson.center and c.course = lesson.course
      and not c.include_fifth_week and c.first_at::date <= first_in_month and c.ends_on >= fifth_in_month
      and c.first_at::time = local_slot::time and (first_in_month - c.first_at::date) % 7 = 0
      and (missing_day = any(c.rest_dates) or (c.rest_dates is null and missing_day = fifth_in_month))
    order by c.first_at desc, c.ends_on desc
    limit 1;
end;
$$;
revoke all on function attendance_private.work_rest_option(uuid) from public, anon;
grant execute on function attendance_private.work_rest_option(uuid) to authenticated;

create function attendance_private.work_swap_rest(p_id uuid, p_expected_rest timestamptz) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  instructor uuid;
  lesson public.work_sessions;
  available record;
  delta interval;
begin
  select s.instructor_id into instructor from public.work_sessions as s
    where s.id = p_id and (s.instructor_id = actor or (select attendance_private.is_admin()));
  if not found then raise exception 'WORK_REST_UNAVAILABLE'; end if;

  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || instructor::text, 0));
  select s.* into lesson from public.work_sessions as s
    where s.id = p_id and s.instructor_id = instructor for update;
  select * into available from attendance_private.work_rest_option(p_id);
  if not found or lesson.id is null or available.rest_at is distinct from p_expected_rest then
    raise exception 'WORK_REST_UNAVAILABLE';
  end if;

  delta := available.rest_at - lesson.starts_at;
  update public.work_sessions
    set starts_at = available.rest_at, opens_at = lesson.opens_at + delta, closes_at = lesson.closes_at + delta
    where id = p_id;

  update attendance_private.work_weekly_contracts as c
    set rest_dates = array_append(
      array_remove(coalesce(c.rest_dates, array(
        select day::date
        from generate_series(c.first_at, c.ends_on + c.first_at::time, interval '7 days') as day
        where extract(day from day) > 28
      )), (available.rest_at at time zone 'Asia/Seoul')::date),
      (lesson.starts_at at time zone 'Asia/Seoul')::date
    )
    where c.instructor_id = lesson.instructor_id and c.center = lesson.center and c.course = lesson.course
      and c.first_at = available.contract_start and c.ends_on = available.contract_end and not c.include_fifth_week;
  return available.rest_at;
end;
$$;
revoke all on function attendance_private.work_swap_rest(uuid, timestamptz) from public, anon;
grant execute on function attendance_private.work_swap_rest(uuid, timestamptz) to authenticated;

create function public.work_rest_option(p_id uuid) returns timestamptz
language sql stable security invoker set search_path = ''
as $$ select rest_at from attendance_private.work_rest_option(p_id); $$;

create function public.work_swap_rest(p_id uuid, p_expected_rest timestamptz) returns timestamptz
language sql security invoker set search_path = ''
as $$ select attendance_private.work_swap_rest(p_id, p_expected_rest); $$;

revoke all on function public.work_rest_option(uuid), public.work_swap_rest(uuid, timestamptz) from public, anon;
grant execute on function public.work_rest_option(uuid), public.work_swap_rest(uuid, timestamptz) to authenticated;

notify pgrst, 'reload schema';
