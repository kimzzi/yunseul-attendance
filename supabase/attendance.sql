create schema if not exists attendance_private;
revoke all on schema attendance_private from public, anon;
grant usage on schema attendance_private to authenticated;

create table public.work_profiles (
  id uuid primary key references auth.users(id) on delete restrict,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  role text not null check (role in ('admin', 'instructor'))
);

create table public.work_sessions (
  id uuid primary key default gen_random_uuid(),
  instructor_id uuid not null constraint work_sessions_instructor_fkey references public.work_profiles(id) on delete restrict,
  center text not null check (char_length(btrim(center)) between 1 and 100),
  course text not null check (char_length(btrim(course)) between 1 and 100),
  location_note text not null default '' check (char_length(location_note) <= 300),
  starts_at timestamptz not null,
  opens_at timestamptz not null,
  closes_at timestamptz not null,
  instructor_fee integer not null check (instructor_fee between 0 and 100000000),
  checked_in_at timestamptz,
  confirmed_at timestamptz,
  canceled_at timestamptz,
  checkin_note text check (char_length(checkin_note) <= 160),
  check (opens_at <= starts_at and starts_at <= closes_at and opens_at < closes_at),
  check ((opens_at at time zone 'Asia/Seoul')::date = (starts_at at time zone 'Asia/Seoul')::date
     and (closes_at at time zone 'Asia/Seoul')::date = (starts_at at time zone 'Asia/Seoul')::date),
  check (confirmed_at is null or (checked_in_at is not null and canceled_at is null))
);

create unique index work_sessions_active_slot_idx on public.work_sessions (instructor_id, starts_at)
  where canceled_at is null;
create index work_sessions_instructor_date_idx on public.work_sessions (instructor_id, starts_at);
create index work_sessions_date_idx on public.work_sessions (starts_at);

create table public.work_billing (
  session_id uuid primary key references public.work_sessions(id) on delete cascade,
  center_fee integer not null check (center_fee between 0 and 100000000)
);

alter table public.work_profiles enable row level security;
alter table public.work_sessions enable row level security;
alter table public.work_billing enable row level security;
revoke all on public.work_profiles, public.work_sessions, public.work_billing from public, anon, authenticated;
grant select on public.work_profiles to authenticated;
grant select, insert, update, delete on public.work_sessions, public.work_billing to authenticated;

-- Access to roles is checked from the private owner-managed directory.
create function attendance_private.is_admin() returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.work_profiles where id = (select auth.uid()) and role = 'admin');
$$;
revoke all on function attendance_private.is_admin() from public, anon;
grant execute on function attendance_private.is_admin() to authenticated;

create policy work_profiles_read on public.work_profiles for select to authenticated
  using (id = (select auth.uid()) or (select attendance_private.is_admin()));
create policy work_sessions_read on public.work_sessions for select to authenticated
  using (instructor_id = (select auth.uid()) or (select attendance_private.is_admin()));
create policy work_sessions_insert on public.work_sessions for insert to authenticated
  with check ((select attendance_private.is_admin()));
create policy work_sessions_modify on public.work_sessions for update to authenticated
  using ((select attendance_private.is_admin())) with check ((select attendance_private.is_admin()));
create policy work_sessions_remove on public.work_sessions for delete to authenticated
  using ((select attendance_private.is_admin()) and checked_in_at is null);
create policy work_billing_admin on public.work_billing for all to authenticated
  using ((select attendance_private.is_admin())) with check ((select attendance_private.is_admin()));

-- A single atomic update validates ownership, window and duplicate retries on server time.
create function attendance_private.register(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = ''
as $$
declare
  actor uuid := auth.uid();
  moment timestamptz := pg_catalog.statement_timestamp();
  recorded timestamptz;
begin
  if actor is null or not exists (
    select 1 from public.work_profiles where id = actor and role = 'instructor'
  ) then raise exception 'WORK_INSTRUCTOR_ONLY'; end if;
  update public.work_sessions set checked_in_at = moment
    where id = p_id and instructor_id = actor and checked_in_at is null
      and canceled_at is null and moment between opens_at and closes_at
    returning checked_in_at into recorded;
  if found then return recorded; end if;
  select checked_in_at into recorded from public.work_sessions
    where id = p_id and instructor_id = actor and canceled_at is null;
  if recorded is not null then return recorded; end if;
  raise exception 'WORK_WINDOW_CLOSED';
end;
$$;
revoke all on function attendance_private.register(uuid) from public, anon;
grant execute on function attendance_private.register(uuid) to authenticated;

create function public.work_check_in(p_id uuid) returns timestamptz
language sql security invoker set search_path = ''
as $$ select attendance_private.register(p_id); $$;

create function public.work_now() returns timestamptz
language sql stable security invoker set search_path = ''
as $$ select pg_catalog.statement_timestamp(); $$;

-- Rates and every weekly occurrence are saved in one database transaction.
create function public.work_save_sessions(
  p_id uuid, p_instructor uuid, p_center text, p_course text, p_location text,
  p_starts timestamptz[], p_before integer, p_after integer, p_instructor_fee integer, p_center_fee integer
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  slot timestamptz;
  current_id uuid;
  first_id uuid;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  if coalesce(cardinality(p_starts), 0) not between 1 and 16 or
     p_before is null or p_after is null or p_before not between 0 and 120 or
     p_after not between 0 and 180 or p_before + p_after = 0 or
     (p_id is not null and cardinality(p_starts) <> 1) then
    raise exception 'WORK_BAD_WINDOW';
  end if;
  if not exists (select 1 from public.work_profiles where id = p_instructor and role = 'instructor') then
    raise exception 'WORK_BAD_INSTRUCTOR';
  end if;
  foreach slot in array p_starts loop
    if p_id is null then
      insert into public.work_sessions(instructor_id, center, course, location_note, starts_at, opens_at, closes_at, instructor_fee)
      values (p_instructor, btrim(p_center), btrim(p_course), coalesce(btrim(p_location), ''), slot,
        slot - make_interval(mins => p_before), slot + make_interval(mins => p_after), p_instructor_fee)
      returning id into current_id;
    else
      update public.work_sessions set instructor_id = p_instructor, center = btrim(p_center),
        course = btrim(p_course), location_note = coalesce(btrim(p_location), ''), starts_at = slot,
        opens_at = slot - make_interval(mins => p_before), closes_at = slot + make_interval(mins => p_after),
        instructor_fee = p_instructor_fee
      where id = p_id and checked_in_at is null and canceled_at is null
      returning id into current_id;
      if not found then raise exception 'WORK_ALREADY_RECORDED'; end if;
    end if;
    insert into public.work_billing(session_id, center_fee) values (current_id, p_center_fee)
      on conflict (session_id) do update set center_fee = excluded.center_fee;
    first_id := coalesce(first_id, current_id);
  end loop;
  return first_id;
end;
$$;

create function public.work_verify(p_ids uuid[]) returns integer
language plpgsql security invoker set search_path = ''
as $$
declare changed integer;
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  update public.work_sessions set confirmed_at = pg_catalog.statement_timestamp()
    where id = any(p_ids) and checked_in_at is not null and confirmed_at is null and canceled_at is null;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

create function public.work_exception(p_id uuid, p_note text, p_cancel boolean) returns void
language plpgsql security invoker set search_path = ''
as $$
begin
  if not attendance_private.is_admin() then raise exception 'WORK_ADMIN_ONLY'; end if;
  if p_note is null or char_length(btrim(p_note)) not between 2 and 160 then
    raise exception 'WORK_EXCEPTION_NOTE';
  end if;
  if p_cancel then
    update public.work_sessions set canceled_at = pg_catalog.statement_timestamp(), checkin_note = btrim(p_note)
      where id = p_id and confirmed_at is null and canceled_at is null;
  else
    update public.work_sessions set checked_in_at = pg_catalog.statement_timestamp(), checkin_note = btrim(p_note)
      where id = p_id and canceled_at is null and checked_in_at is null and starts_at <= pg_catalog.statement_timestamp();
  end if;
  if not found then raise exception 'WORK_INVALID_CHANGE'; end if;
end;
$$;

revoke all on function public.work_check_in(uuid), public.work_now(),
  public.work_save_sessions(uuid, uuid, text, text, text, timestamptz[], integer, integer, integer, integer),
  public.work_verify(uuid[]), public.work_exception(uuid, text, boolean) from public, anon;
grant execute on function public.work_check_in(uuid), public.work_now(),
  public.work_save_sessions(uuid, uuid, text, text, text, timestamptz[], integer, integer, integer, integer),
  public.work_verify(uuid[]), public.work_exception(uuid, text, boolean) to authenticated;
