create function attendance_private.work_future_delete_targets(p_id uuid) returns setof uuid
language sql stable security invoker set search_path = ''
as $$
  select s.id
  from attendance_private.work_future_contract(p_id) as plan
  join public.work_sessions as anchor on anchor.id = p_id
  join public.work_sessions as s
    on s.instructor_id = plan.instructor_id and s.center = plan.center and s.course = plan.course
  cross join lateral (select s.starts_at at time zone 'Asia/Seoul' as slot) as local
  where s.starts_at >= anchor.starts_at and local.slot::date <= plan.ends_on
    and s.checked_in_at is null and s.confirmed_at is null and s.canceled_at is null
    and local.slot::time = plan.first_at::time and (local.slot::date - plan.first_at::date) % 7 = 0
    and (plan.include_fifth_week
      or (plan.rest_dates is null and extract(day from local.slot) <= 28)
      or (plan.rest_dates is not null and not (local.slot::date = any(plan.rest_dates))));
$$;

create function public.work_future_delete_info(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare plan attendance_private.work_weekly_contracts;
begin
  plan := attendance_private.work_future_contract(p_id);
  if plan.first_at is null then return null; end if;
  return jsonb_build_object('endDate', plan.ends_on, 'count',
    (select count(*) from attendance_private.work_future_delete_targets(p_id)));
end;
$$;

create function public.work_delete_future_assignments(
  p_id uuid, p_expected_start timestamptz, p_expected_end date, p_expected_count integer
) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare
  plan attendance_private.work_weekly_contracts;
  anchor public.work_sessions;
  instructor uuid;
  cutoff date;
  removed integer;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  select instructor_id into instructor from public.work_sessions where id = p_id;
  if not found then raise exception 'WORK_FUTURE_DELETE_CHANGED'; end if;

  -- Use the same lock as weekly registration, rescheduling, and rest-day changes.
  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || instructor::text, 0));
  select * into anchor from public.work_sessions where id = p_id for update;
  plan := attendance_private.work_future_contract(p_id);
  if plan.first_at is null or anchor.instructor_id is distinct from instructor
    or anchor.starts_at is distinct from p_expected_start or plan.ends_on is distinct from p_expected_end
    or p_expected_count is null or p_expected_count < 1 then
    raise exception 'WORK_FUTURE_DELETE_CHANGED';
  end if;

  delete from public.work_sessions as s
    where s.id in (select attendance_private.work_future_delete_targets(p_id))
      and s.checked_in_at is null and s.confirmed_at is null and s.canceled_at is null;
  get diagnostics removed = row_count;
  if removed <> p_expected_count then raise exception 'WORK_FUTURE_DELETE_CHANGED'; end if;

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
  return removed;
end;
$$;

revoke all on function attendance_private.work_future_delete_targets(uuid),
  public.work_future_delete_info(uuid),
  public.work_delete_future_assignments(uuid, timestamptz, date, integer) from public, anon;
grant execute on function attendance_private.work_future_delete_targets(uuid),
  public.work_future_delete_info(uuid),
  public.work_delete_future_assignments(uuid, timestamptz, date, integer) to authenticated;

notify pgrst, 'reload schema';
