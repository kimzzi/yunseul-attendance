-- A NULL rest list identifies contracts created by the earlier fifth-date rule.
alter table attendance_private.work_weekly_contracts add column rest_dates date[];

create function public.work_save_weekly_assignment(
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone, p_end_date date,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer,
  p_include_fifth_week boolean, p_payment_rule text, p_assignment_note text, p_rest_dates date[]
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  center_name text := btrim(p_center);
  course_name text := btrim(p_course);
  first_slot timestamp without time zone := p_start_date + p_start_time;
  candidates timestamp without time zone[];
  conflicting_rest date;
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
     or p_end_date < p_start_date or p_start_time is null or p_start_time >= time '24:00'
     or p_include_fifth_week is null then
    raise exception 'WORK_BAD_PERIOD';
  end if;

  -- Separate requests for the same instructor see committed coverage before adding sessions.
  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || p_instructor::text, 0));

  select array_agg(candidate order by candidate) into candidates
  from generate_series(first_slot, p_end_date + p_start_time, interval '7 days') as candidate;

  if p_rest_dates is not null then
    if (p_include_fifth_week and cardinality(p_rest_dates) > 0)
       or cardinality(p_rest_dates) <> (select count(distinct day) from unnest(p_rest_dates) as day)
       or exists (
         select day from unnest(p_rest_dates) as day
         except
         select candidate::date from unnest(candidates) as candidate
       )
       or (not p_include_fifth_week and exists (
         select 1 from unnest(candidates) as candidate
         group by date_trunc('month', candidate)
         having count(*) filter (where candidate::date = any(p_rest_dates))
                <> case when count(*) = 5 then 1 else 0 end
       )) then
      raise exception 'WORK_BAD_REST_DATES';
    end if;

    select requested.day into conflicting_rest
    from unnest(p_rest_dates) as requested(day)
    join public.work_sessions as existing
      on existing.starts_at = ((requested.day + p_start_time) at time zone 'Asia/Seoul')
    where existing.instructor_id = p_instructor and existing.center = center_name
      and existing.course = course_name and existing.canceled_at is null
    order by requested.day limit 1;
    if found then
      raise exception 'WORK_REST_ALREADY_ASSIGNED' using detail = to_char(conflicting_rest, 'YYYY-MM-DD');
    end if;
  end if;

  for local_slot in
    select candidate
    from unnest(candidates) as candidate
    where p_include_fifth_week
       or (p_rest_dates is null and extract(day from candidate) <= 28)
       or (p_rest_dates is not null and not (candidate::date = any(p_rest_dates)))
  loop
    slot := local_slot at time zone 'Asia/Seoul';
    if exists (
      select 1 from attendance_private.work_weekly_contracts as prior
      where prior.instructor_id = p_instructor and prior.center = center_name and prior.course = course_name
        and prior.first_at <= local_slot and local_slot::date <= prior.ends_on
        -- A later four-class contract preserves the rest choices of covered dates.
        and (prior.include_fifth_week or (not p_include_fifth_week and p_rest_dates is not null)
          or (prior.rest_dates is null and extract(day from local_slot) <= 28)
          or (prior.rest_dates is not null and not (local_slot::date = any(prior.rest_dates))))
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

  if created_count = 0 and retained_count = 0 then raise exception 'WORK_EMPTY_PERIOD'; end if;

  insert into attendance_private.work_weekly_contracts (
    instructor_id, center, course, first_at, ends_on, include_fifth_week, rest_dates
  ) values (p_instructor, center_name, course_name, first_slot, p_end_date, p_include_fifth_week, p_rest_dates)
  on conflict do nothing;

  return jsonb_build_object('created', created_count, 'retained', retained_count);
end;
$$;

revoke all on function public.work_save_weekly_assignment(uuid, text, text, text, date, time, date, integer, integer, integer, integer, boolean, text, text, date[])
  from public, anon;
grant execute on function public.work_save_weekly_assignment(uuid, text, text, text, date, time, date, integer, integer, integer, integer, boolean, text, text, date[])
  to authenticated;

-- Older clients keep their existing signature and default until they reload.
create or replace function public.work_save_weekly_assignment(
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone, p_end_date date,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer,
  p_include_fifth_week boolean, p_payment_rule text, p_assignment_note text
) returns jsonb
language sql security invoker set search_path = ''
as $$
  select public.work_save_weekly_assignment(p_instructor, p_center, p_course, p_location,
    p_start_date, p_start_time, p_end_date, p_before, p_after, p_instructor_fee, p_center_fee,
    p_include_fifth_week, p_payment_rule, p_assignment_note, null::date[]);
$$;

notify pgrst, 'reload schema';
