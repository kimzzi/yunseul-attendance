-- Some older appointments were saved as separate sessions before a weekly contract was recorded.
create function attendance_private.work_unlinked_delete_targets(p_id uuid) returns setof uuid
language sql stable security invoker set search_path = ''
as $$
  with anchor as (
    select s.*, s.starts_at at time zone 'Asia/Seoul' as local_start
    from public.work_sessions as s
    where (select attendance_private.is_admin()) and s.id = p_id and s.starts_at > statement_timestamp()
      and s.checked_in_at is null and s.confirmed_at is null and s.canceled_at is null
  ), contract_dates as (
    select c.first_at, c.ends_on
    from anchor a
    join attendance_private.work_weekly_contracts c
      on c.instructor_id = a.instructor_id and c.center = a.center and c.course = a.course
      and c.first_at::time = a.local_start::time and (c.first_at::date - a.local_start::date) % 7 = 0
    where c.ends_on >= a.local_start::date
  ), matching as (
    select s.id, s.checked_in_at, s.confirmed_at, s.canceled_at, same_slot.day
    from anchor a
    join public.work_sessions as s
      on s.instructor_id = a.instructor_id and s.center = a.center and s.course = a.course
      and s.starts_at >= a.starts_at
    cross join lateral (select (s.starts_at at time zone 'Asia/Seoul')::date as day,
      (s.starts_at at time zone 'Asia/Seoul')::time as time) as same_slot
    where same_slot.time = a.local_start::time and (same_slot.day - a.local_start::date) % 7 = 0
      -- A rest day booked separately, and a later registered contract, belong to their own scope.
      and not exists (select 1 from contract_dates c where c.first_at <= a.local_start)
      and not exists (select 1 from contract_dates c where c.first_at::date <= same_slot.day)
  ), ordered as (
    select *, day - lag(day) over (order by day) as gap_days from matching
  ), continuous as (
    select id, checked_in_at, confirmed_at, canceled_at
    from ordered
    where day < coalesce((select min(day) from ordered where gap_days > 14), 'infinity'::date)
  )
  select id from continuous where checked_in_at is null and confirmed_at is null and canceled_at is null;
$$;

revoke all on function attendance_private.work_unlinked_delete_targets(uuid) from public, anon;
grant execute on function attendance_private.work_unlinked_delete_targets(uuid) to authenticated;

create or replace function attendance_private.work_future_delete_targets(p_id uuid) returns setof uuid
language sql stable security invoker set search_path = ''
as $$
  with contract as (
    select plan.* from attendance_private.work_future_contract(p_id) as plan where plan.first_at is not null
  )
  select s.id
  from contract as plan
  join public.work_sessions as anchor on anchor.id = p_id
  join public.work_sessions as s
    on s.instructor_id = plan.instructor_id and s.center = plan.center and s.course = plan.course
  cross join lateral (select s.starts_at at time zone 'Asia/Seoul' as slot) as local
  where s.starts_at >= anchor.starts_at and local.slot::date <= plan.ends_on
    and s.checked_in_at is null and s.confirmed_at is null and s.canceled_at is null
    and local.slot::time = plan.first_at::time and (local.slot::date - plan.first_at::date) % 7 = 0
    and (plan.include_fifth_week
      or (plan.rest_dates is null and extract(day from local.slot) <= 28)
      or (plan.rest_dates is not null and not (local.slot::date = any(plan.rest_dates))))
  union all
  select id from attendance_private.work_unlinked_delete_targets(p_id) as id
    where not exists (select 1 from contract);
$$;

create or replace function public.work_future_delete_info(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  plan attendance_private.work_weekly_contracts;
  last_day date;
  target_count integer;
begin
  plan := attendance_private.work_future_contract(p_id);
  select count(*), max((s.starts_at at time zone 'Asia/Seoul')::date) into target_count, last_day
  from attendance_private.work_future_delete_targets(p_id) as target(id)
  join public.work_sessions as s on s.id = target.id;
  if plan.first_at is null and target_count < 2 then return null; end if;
  return jsonb_build_object('endDate', coalesce(plan.ends_on, last_day), 'count', target_count,
    'legacy', plan.first_at is null);
end;
$$;

create or replace function public.work_delete_future_assignments(
  p_id uuid, p_expected_start timestamptz, p_expected_end date, p_expected_count integer
) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  plan attendance_private.work_weekly_contracts;
  anchor public.work_sessions;
  instructor uuid;
  current_scope jsonb;
  cutoff date;
  removed integer;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  select instructor_id into instructor from public.work_sessions where id = p_id;
  if not found then raise exception 'WORK_FUTURE_DELETE_CHANGED'; end if;

  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || instructor::text, 0));
  select * into anchor from public.work_sessions where id = p_id for update;
  current_scope := public.work_future_delete_info(p_id);
  if current_scope is null or anchor.instructor_id is distinct from instructor
    or anchor.starts_at is distinct from p_expected_start
    or (current_scope ->> 'endDate')::date is distinct from p_expected_end
    or p_expected_count is distinct from (current_scope ->> 'count')::integer then
    raise exception 'WORK_FUTURE_DELETE_CHANGED';
  end if;
  plan := attendance_private.work_future_contract(p_id);

  delete from public.work_sessions as s
    where s.id in (select attendance_private.work_future_delete_targets(p_id))
      and s.checked_in_at is null and s.confirmed_at is null and s.canceled_at is null;
  get diagnostics removed = row_count;
  if removed <> p_expected_count then raise exception 'WORK_FUTURE_DELETE_CHANGED'; end if;

  if plan.first_at is not null then
    cutoff := (anchor.starts_at at time zone 'Asia/Seoul')::date;
    if plan.first_at::date < cutoff then
      update attendance_private.work_weekly_contracts as c set ends_on = cutoff - 1
        where c.instructor_id = plan.instructor_id and c.center = plan.center and c.course = plan.course
          and c.first_at = plan.first_at and c.ends_on = plan.ends_on and c.include_fifth_week = plan.include_fifth_week;
    else
      delete from attendance_private.work_weekly_contracts as c
        where c.instructor_id = plan.instructor_id and c.center = plan.center and c.course = plan.course
          and c.first_at = plan.first_at and c.ends_on = plan.ends_on and c.include_fifth_week = plan.include_fifth_week;
    end if;
  end if;
  return removed;
end;
$$;

notify pgrst, 'reload schema';
