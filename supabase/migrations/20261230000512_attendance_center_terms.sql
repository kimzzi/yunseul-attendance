alter table public.work_centers
  add column center_fee integer check (center_fee between 0 and 100000000),
  add column include_fifth_week boolean not null default true,
  add column payment_rule text check (payment_rule ~ '^(current|next):(last|[1-9]|[12][0-9]|3[01])$'),
  add column contract_note text not null default '' check (char_length(contract_note) <= 1000);

-- The directory's name also identifies historical sessions. Settings may be edited independently.
grant update (location_note, center_fee, include_fifth_week, payment_rule, contract_note)
  on public.work_centers to authenticated;
create policy work_centers_update on public.work_centers for update to authenticated
  using ((select attendance_private.is_admin()))
  with check ((select attendance_private.is_admin()));

alter table public.work_billing
  add column payment_rule text check (payment_rule ~ '^(current|next):(last|[1-9]|[12][0-9]|3[01])$'),
  add column assignment_note text not null default '' check (char_length(assignment_note) <= 1000);

alter table attendance_private.work_weekly_contracts
  add column include_fifth_week boolean not null default true,
  drop constraint work_weekly_contracts_pkey,
  add primary key (instructor_id, center, course, first_at, ends_on, include_fifth_week);

-- Snapshot the effective terms with each new or edited session.
create function public.work_save_assignment(
  p_id uuid, p_instructor uuid, p_center text, p_course text, p_location text,
  p_start timestamptz, p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer,
  p_payment_rule text, p_assignment_note text
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  saved_id uuid;
begin
  saved_id := public.work_save_sessions(p_id, p_instructor, p_center, p_course, p_location, array[p_start],
    p_before, p_after, p_instructor_fee, p_center_fee);
  update public.work_billing
    set payment_rule = p_payment_rule, assignment_note = coalesce(btrim(p_assignment_note), '')
    where session_id = saved_id;
  return saved_id;
end;
$$;

revoke all on function public.work_save_assignment(uuid, uuid, text, text, text, timestamptz, integer, integer, integer, integer, text, text)
  from public, anon;
grant execute on function public.work_save_assignment(uuid, uuid, text, text, text, timestamptz, integer, integer, integer, integer, text, text)
  to authenticated;

create function public.work_save_weekly_assignment(
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone, p_end_date date,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer,
  p_include_fifth_week boolean, p_payment_rule text, p_assignment_note text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  center_name text := btrim(p_center);
  course_name text := btrim(p_course);
  first_slot timestamp without time zone := p_start_date + p_start_time;
  local_slot timestamp without time zone;
  slot timestamptz;
  created_count integer := 0;
  retained_count integer := 0;
  existing_center text;
  existing_course text;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  if not p_include_fifth_week and extract(day from p_start_date) > 28
     and p_end_date < p_start_date + 7 then
    raise exception 'WORK_EMPTY_PERIOD';
  end if;
  if not exists (select 1 from public.work_profiles where id = p_instructor and role = 'instructor') then
    raise exception 'WORK_BAD_INSTRUCTOR';
  end if;
  if p_start_date is null or not isfinite(p_start_date)
     or p_end_date is null or not isfinite(p_end_date)
     or p_end_date < p_start_date or p_start_time is null or p_start_time >= time '24:00'
     or p_include_fifth_week is null then
    raise exception 'WORK_BAD_PERIOD';
  end if;

  -- Separate requests for the same instructor see committed coverage before adding sessions.
  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || p_instructor::text, 0));

  for local_slot in
    select candidate
    from generate_series(first_slot, p_end_date + p_start_time, interval '7 days') as candidate
    where p_include_fifth_week or extract(day from candidate) <= 28
  loop
    slot := local_slot at time zone 'Asia/Seoul';
    if exists (
      select 1 from attendance_private.work_weekly_contracts as prior
      where prior.instructor_id = p_instructor and prior.center = center_name and prior.course = course_name
        and prior.first_at <= local_slot and local_slot::date <= prior.ends_on
        and (prior.include_fifth_week or extract(day from local_slot) <= 28)
        and prior.first_at::time = p_start_time
        and (local_slot::date - prior.first_at::date) % 7 = 0
    ) or exists (
      select 1 from public.work_sessions as canceled
      where canceled.instructor_id = p_instructor and canceled.starts_at = slot
        and canceled.center = center_name and canceled.course = course_name and canceled.canceled_at is not null
    ) then
      retained_count := retained_count + 1;
      continue;
    end if;

    begin
      -- Preserve the existing validation, fee setup, and per-session workflow.
      perform public.work_save_assignment(null, p_instructor, center_name, course_name, p_location,
        slot, p_before, p_after, p_instructor_fee, p_center_fee, p_payment_rule, p_assignment_note);
      created_count := created_count + 1;
    exception when unique_violation then
      select scheduled.center, scheduled.course into existing_center, existing_course
      from public.work_sessions as scheduled
      where scheduled.instructor_id = p_instructor and scheduled.starts_at = slot and scheduled.canceled_at is null;

      if not found then raise; end if;
      if existing_center = center_name and existing_course = course_name then
        retained_count := retained_count + 1;
      else
        raise exception 'WORK_WEEKLY_CONFLICT' using detail = to_char(local_slot, 'YYYY-MM-DD HH24:MI');
      end if;
    end;
  end loop;

  insert into attendance_private.work_weekly_contracts (instructor_id, center, course, first_at, ends_on, include_fifth_week)
  values (p_instructor, center_name, course_name, first_slot, p_end_date, p_include_fifth_week)
  on conflict do nothing;

  return jsonb_build_object('created', created_count, 'retained', retained_count);
end;
$$;

revoke all on function public.work_save_weekly_assignment(uuid, text, text, text, date, time, date, integer, integer, integer, integer, boolean, text, text)
  from public, anon;
grant execute on function public.work_save_weekly_assignment(uuid, text, text, text, date, time, date, integer, integer, integer, integer, boolean, text, text)
  to authenticated;

-- Maintain the previous RPC for clients using an older application bundle.
create or replace function public.work_save_weekly_contract(
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone, p_end_date date,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select public.work_save_weekly_assignment(p_instructor, p_center, p_course, p_location,
    p_start_date, p_start_time, p_end_date, p_before, p_after, p_instructor_fee, p_center_fee, true, null, '');
$$;

notify pgrst, 'reload schema';
