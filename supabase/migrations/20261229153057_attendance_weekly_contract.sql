-- Remember the original weekly dates so overlapping registrations retain
-- one-off moves, substitute instructors, and cancellations.
create table attendance_private.work_weekly_contracts (
  instructor_id uuid not null references public.work_profiles(id) on delete restrict,
  center text not null check (char_length(center) between 1 and 100),
  course text not null check (char_length(course) between 1 and 100),
  first_at timestamp without time zone not null check (isfinite(first_at)),
  ends_on date not null check (isfinite(ends_on) and ends_on >= first_at::date),
  primary key (instructor_id, center, course, first_at, ends_on)
);

alter table attendance_private.work_weekly_contracts enable row level security;
revoke all on attendance_private.work_weekly_contracts from public, anon, authenticated;
grant select, insert on attendance_private.work_weekly_contracts to authenticated;

create policy work_weekly_contracts_read on attendance_private.work_weekly_contracts for select to authenticated
  using ((select attendance_private.is_admin()));
create policy work_weekly_contracts_create on attendance_private.work_weekly_contracts for insert to authenticated
  with check ((select attendance_private.is_admin()));

create function public.work_save_weekly_contract(
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone, p_end_date date,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer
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
  if not exists (select 1 from public.work_profiles where id = p_instructor and role = 'instructor') then
    raise exception 'WORK_BAD_INSTRUCTOR';
  end if;
  if p_start_date is null or not isfinite(p_start_date)
     or p_end_date is null or not isfinite(p_end_date)
     or p_end_date < p_start_date or p_start_time is null or p_start_time >= time '24:00' then
    raise exception 'WORK_BAD_PERIOD';
  end if;

  -- Separate requests for the same instructor see committed coverage before adding sessions.
  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || p_instructor::text, 0));

  for local_slot in select generate_series(first_slot, p_end_date + p_start_time, interval '7 days') loop
    slot := local_slot at time zone 'Asia/Seoul';
    if exists (
      select 1 from attendance_private.work_weekly_contracts as prior
      where prior.instructor_id = p_instructor and prior.center = center_name and prior.course = course_name
        and prior.first_at <= local_slot and local_slot::date <= prior.ends_on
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
      perform public.work_save_sessions(null, p_instructor, center_name, course_name, p_location,
        array[slot], p_before, p_after, p_instructor_fee, p_center_fee);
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

  insert into attendance_private.work_weekly_contracts (instructor_id, center, course, first_at, ends_on)
  values (p_instructor, center_name, course_name, first_slot, p_end_date)
  on conflict do nothing;

  return jsonb_build_object('created', created_count, 'retained', retained_count);
end;
$$;

revoke all on function public.work_save_weekly_contract(uuid, text, text, text, date, time, date, integer, integer, integer, integer)
  from public, anon;
grant execute on function public.work_save_weekly_contract(uuid, text, text, text, date, time, date, integer, integer, integer, integer)
  to authenticated;

notify pgrst, 'reload schema';
