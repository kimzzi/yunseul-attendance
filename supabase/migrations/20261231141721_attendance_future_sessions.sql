alter table attendance_private.work_weekly_contracts
  add column prior_by_month jsonb not null default '{}'::jsonb,
  add column prior_day date;

grant update (ends_on) on attendance_private.work_weekly_contracts to authenticated;
grant delete on attendance_private.work_weekly_contracts to authenticated;

create policy work_weekly_contracts_edit on attendance_private.work_weekly_contracts for update to authenticated
  using ((select attendance_private.is_admin())) with check ((select attendance_private.is_admin()));
create policy work_weekly_contracts_remove on attendance_private.work_weekly_contracts for delete to authenticated
  using ((select attendance_private.is_admin()));

create function attendance_private.work_future_contract(p_id uuid)
returns attendance_private.work_weekly_contracts
language sql stable security invoker set search_path = ''
as $$
  select c.*
  from public.work_sessions as s
  cross join lateral (select s.starts_at at time zone 'Asia/Seoul' as local_slot) as slot
  join attendance_private.work_weekly_contracts as c
    on c.instructor_id = s.instructor_id and c.center = s.center and c.course = s.course
    and c.first_at <= slot.local_slot and c.ends_on >= slot.local_slot::date
    and c.first_at::time = slot.local_slot::time
    and (slot.local_slot::date - c.first_at::date) % 7 = 0
  where (select attendance_private.is_admin()) and s.id = p_id and s.starts_at > statement_timestamp()
    and s.checked_in_at is null and s.canceled_at is null
    and (c.include_fifth_week or
      (c.rest_dates is null and extract(day from slot.local_slot) <= 28) or
      (c.rest_dates is not null and not (slot.local_slot::date = any(c.rest_dates))))
  order by c.ends_on desc, c.first_at desc
  limit 1;
$$;

create function attendance_private.work_series_prior_info(p_id uuid, p_first timestamp, p_carried jsonb, p_prior_day date)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
  with current_period as (
    select to_char(s.starts_at at time zone 'Asia/Seoul', 'YYYY-MM') as month, count(*) as total,
      max((s.starts_at at time zone 'Asia/Seoul')::date) as last_day
    from public.work_sessions as anchor
    join public.work_sessions as s on s.instructor_id = anchor.instructor_id
      and s.center = anchor.center and s.course = anchor.course
    where anchor.id = p_id and s.canceled_at is null and s.starts_at < anchor.starts_at
      and (s.starts_at at time zone 'Asia/Seoul') >= p_first
      and (s.starts_at at time zone 'Asia/Seoul')::time = p_first::time
      and ((s.starts_at at time zone 'Asia/Seoul')::date - p_first::date) % 7 = 0
    group by 1
  ), combined as (
    select month, total from current_period
    union all
    select key, value::integer from jsonb_each_text(p_carried)
  ), counts as (
    select month, sum(total) as total from combined group by month
  )
  select jsonb_build_object(
    'priorByMonth', coalesce((select jsonb_object_agg(month, total) from counts), '{}'::jsonb),
    'priorDay', greatest(p_prior_day, (select max(last_day) from current_period))
  );
$$;

create function public.work_future_assignment_info(p_id uuid) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare plan attendance_private.work_weekly_contracts;
begin
  plan := attendance_private.work_future_contract(p_id);
  if plan.first_at is null then return null; end if;
  return jsonb_build_object('endDate', plan.ends_on, 'includeFifthWeek', plan.include_fifth_week,
    'restDates', coalesce(plan.rest_dates, array(
      select day::date from generate_series(plan.first_at, plan.ends_on + plan.first_at::time, interval '7 days') as day
      where not plan.include_fifth_week and extract(day from day) > 28
    ))) || attendance_private.work_series_prior_info(p_id, plan.first_at, plan.prior_by_month, plan.prior_day);
end;
$$;

create function public.work_save_future_assignment(
  p_id uuid, p_expected_start timestamptz,
  p_instructor uuid, p_center text, p_course text, p_location text,
  p_start_date date, p_start_time time without time zone,
  p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer,
  p_payment_rule text, p_assignment_note text, p_rest_dates date[]
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  plan attendance_private.work_weekly_contracts;
  anchor public.work_sessions;
  anchor_bill public.work_billing;
  row_to_move record;
  old_local timestamp;
  first_slot timestamp := p_start_date + p_start_time;
  target timestamp;
  target_day date;
  original_day date;
  original_instructor uuid;
  target_id uuid;
  first_id uuid;
  first_day date;
  old_days date[] := '{}';
  old_ids uuid[] := '{}';
  candidate_days date[];
  target_days date[];
  protected_days date[];
  prior jsonb;
  previous_day date;
  prior_by_month jsonb;
  day_offset integer;
  changed integer := 0;
  added integer := 0;
  canceled integer := 0;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  select instructor_id into original_instructor from public.work_sessions where id = p_id;
  if not found then raise exception 'WORK_FUTURE_UNAVAILABLE'; end if;

  -- Serialize changes with other weekly operations, including instructor transfers.
  perform pg_advisory_xact_lock(hashtextextended('yunseul.weekly:' || instructor::text, 0))
  from (select distinct instructor from unnest(array[original_instructor, p_instructor]) as instructor
    where instructor is not null order by instructor) as ordered;
  select * into anchor from public.work_sessions where id = p_id for update;
  plan := attendance_private.work_future_contract(p_id);
  if plan.first_at is null or anchor.instructor_id is distinct from original_instructor
    or anchor.starts_at is distinct from p_expected_start then raise exception 'WORK_FUTURE_UNAVAILABLE'; end if;
  old_local := anchor.starts_at at time zone 'Asia/Seoul';
  prior := attendance_private.work_series_prior_info(p_id, plan.first_at, plan.prior_by_month, plan.prior_day);
  previous_day := (prior ->> 'priorDay')::date;
  prior_by_month := prior -> 'priorByMonth';
  if p_start_date is null or not isfinite(p_start_date) or p_start_time is null or p_start_time >= time '24:00'
    or p_start_date > plan.ends_on or p_start_date <= previous_day
    or (first_slot at time zone 'Asia/Seoul') <= statement_timestamp() then
    raise exception 'WORK_BAD_FUTURE_START';
  end if;
  day_offset := p_start_date - old_local::date;
  select * into anchor_bill from public.work_billing where session_id = p_id;
  select array_agg(day::date order by day) into candidate_days
    from generate_series(first_slot, plan.ends_on + p_start_time, interval '7 days') as day;
  if p_rest_dates is null or (plan.include_fifth_week and cardinality(p_rest_dates) > 0)
    or cardinality(p_rest_dates) <> (select count(distinct day) from unnest(p_rest_dates) as day)
    or exists (select day from unnest(p_rest_dates) as day except select unnest(candidate_days))
    or (not plan.include_fifth_week and exists (
      select 1 from unnest(candidate_days) as candidate
      group by to_char(candidate, 'YYYY-MM')
      having count(*) filter (where not (candidate = any(p_rest_dates)))
        > greatest(0, 4 - coalesce((prior_by_month ->> to_char(candidate, 'YYYY-MM'))::integer, 0))
      or count(*) filter (where candidate = any(p_rest_dates)) >
        greatest(0, count(*) - greatest(0, 4 - coalesce((prior_by_month ->> to_char(candidate, 'YYYY-MM'))::integer, 0)))
    )) then
    raise exception 'WORK_BAD_REST_DATES';
  end if;

  for row_to_move in
    select s.id, (s.starts_at at time zone 'Asia/Seoul')::date as day
    from public.work_sessions as s
    where s.instructor_id = anchor.instructor_id and s.center = anchor.center and s.course = anchor.course
      and (s.starts_at at time zone 'Asia/Seoul')::time = old_local::time
      and ((s.starts_at at time zone 'Asia/Seoul')::date - old_local::date) % 7 = 0
      and s.starts_at >= anchor.starts_at and (s.starts_at at time zone 'Asia/Seoul')::date <= plan.ends_on
      and s.checked_in_at is null and s.canceled_at is null
      and (plan.include_fifth_week or
        (plan.rest_dates is null and extract(day from s.starts_at at time zone 'Asia/Seoul') <= 28) or
        (plan.rest_dates is not null and not ((s.starts_at at time zone 'Asia/Seoul')::date = any(plan.rest_dates))))
    order by s.starts_at
    for update
  loop
    old_days := array_append(old_days, row_to_move.day);
    old_ids := array_append(old_ids, row_to_move.id);
  end loop;

  -- Missing regular slots include previously moved, substituted, canceled, or recorded classes.
  -- Carry those exceptions into the new pattern instead of creating another class that week.
  select coalesce(array_agg(day::date), '{}') into protected_days
  from generate_series(old_local, plan.ends_on + old_local::time, interval '7 days') as day
  where not (day::date = any(old_days)) and (plan.include_fifth_week
    or (plan.rest_dates is null and extract(day from day) <= 28)
    or (plan.rest_dates is not null and not (day::date = any(plan.rest_dates))));
  select coalesce(array_agg(day order by day), '{}') into target_days
  from unnest(candidate_days) as day
  where not (day = any(p_rest_dates)) and not ((day - day_offset) = any(protected_days));
  if cardinality(target_days) = 0 then raise exception 'WORK_EMPTY_PERIOD'; end if;

  for original_day in select day from unnest(old_days) as day where not ((day + day_offset) = any(target_days))
  loop
    perform public.work_exception(old_ids[array_position(old_days, original_day)], '정기 일정 변경', true);
    canceled := canceled + 1;
  end loop;

  -- A forward change frees later slots first. A backward change frees earlier slots first.
  for target_day in select day from unnest(target_days) as day
    order by case when day_offset > 0 then day end desc, day
  loop
    target := target_day + p_start_time;
    target_id := old_ids[array_position(old_days, target_day - day_offset)];
    select s.*, b.center_fee, b.payment_rule, b.assignment_note into row_to_move
      from public.work_sessions as s left join public.work_billing as b on b.session_id = s.id
      where s.id = target_id;
    begin
      target_id := public.work_save_assignment(target_id, p_instructor, p_center, p_course,
        case when target_id is not null and p_location is not distinct from anchor.location_note
          then row_to_move.location_note else p_location end,
        target at time zone 'Asia/Seoul',
        case when target_id is not null and p_before = extract(epoch from anchor.starts_at - anchor.opens_at) / 60
          then (extract(epoch from row_to_move.starts_at - row_to_move.opens_at) / 60)::integer else p_before end,
        case when target_id is not null and p_after = extract(epoch from anchor.closes_at - anchor.starts_at) / 60
          then (extract(epoch from row_to_move.closes_at - row_to_move.starts_at) / 60)::integer else p_after end,
        case when target_id is not null and p_instructor_fee = anchor.instructor_fee
          then row_to_move.instructor_fee else p_instructor_fee end,
        case when target_id is not null and p_center_fee is not distinct from anchor_bill.center_fee
          then coalesce(row_to_move.center_fee, p_center_fee) else p_center_fee end,
        case when target_id is not null and p_payment_rule is not distinct from anchor_bill.payment_rule
          then row_to_move.payment_rule else p_payment_rule end,
        case when target_id is not null and p_assignment_note is not distinct from anchor_bill.assignment_note
          then row_to_move.assignment_note else p_assignment_note end);
    exception when unique_violation then
      raise exception 'WORK_WEEKLY_CONFLICT' using detail = to_char(target, 'YYYY-MM-DD HH24:MI');
    end;
    if row_to_move.id is null then added := added + 1; else changed := changed + 1; end if;
    if first_day is null or target_day < first_day then
      first_day := target_day;
      first_id := target_id;
    end if;
  end loop;

  -- End the replaced part of the contract while keeping the earlier period for existing records.
  if plan.first_at::date < old_local::date then
    update attendance_private.work_weekly_contracts as c set ends_on = old_local::date - 1
      where c.instructor_id = plan.instructor_id and c.center = plan.center and c.course = plan.course
        and c.first_at = plan.first_at and c.ends_on = plan.ends_on and c.include_fifth_week = plan.include_fifth_week;
  else
    delete from attendance_private.work_weekly_contracts as c
      where c.instructor_id = plan.instructor_id and c.center = plan.center and c.course = plan.course
        and c.first_at = plan.first_at and c.ends_on = plan.ends_on and c.include_fifth_week = plan.include_fifth_week;
  end if;
  insert into attendance_private.work_weekly_contracts
    (instructor_id, center, course, first_at, ends_on, include_fifth_week, rest_dates, prior_by_month, prior_day)
  values (p_instructor, btrim(p_center), btrim(p_course), first_slot, plan.ends_on, plan.include_fifth_week,
    p_rest_dates, prior_by_month, previous_day)
  on conflict do nothing;

  return jsonb_build_object('id', first_id, 'date', first_day, 'changed', changed, 'added', added, 'canceled', canceled);
end;
$$;

revoke all on function attendance_private.work_future_contract(uuid),
  attendance_private.work_series_prior_info(uuid, timestamp, jsonb, date),
  public.work_future_assignment_info(uuid),
  public.work_save_future_assignment(uuid, timestamptz, uuid, text, text, text, date, time, integer, integer, integer, integer, text, text, date[])
  from public, anon;
grant execute on function attendance_private.work_future_contract(uuid),
  attendance_private.work_series_prior_info(uuid, timestamp, jsonb, date),
  public.work_future_assignment_info(uuid),
  public.work_save_future_assignment(uuid, timestamptz, uuid, text, text, text, date, time, integer, integer, integer, integer, text, text, date[])
  to authenticated;

notify pgrst, 'reload schema';
