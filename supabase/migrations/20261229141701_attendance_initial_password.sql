alter table public.work_profiles
  add column must_change_password boolean not null default false;

create or replace function attendance_private.register_instructor_profile() returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  instructor_name text := new.raw_app_meta_data ->> 'yunseul_attendance_instructor';
begin
  if tg_op = 'UPDATE' and instructor_name is not distinct from
    (old.raw_app_meta_data ->> 'yunseul_attendance_instructor') then
    return new;
  end if;

  if instructor_name is not null then
    insert into public.work_profiles (id, display_name, role, contact_email, must_change_password)
    values (new.id, btrim(instructor_name), 'instructor', new.email,
      coalesce(new.raw_app_meta_data -> 'yunseul_attendance_password_pending' = 'true'::jsonb, false))
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

-- Only a password update committed by Supabase Auth can complete setup.
create function attendance_private.finish_instructor_password_setup() returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.work_profiles set must_change_password = false
    where id = new.id and role = 'instructor' and must_change_password;
  return new;
end;
$$;
revoke all on function attendance_private.finish_instructor_password_setup() from public, anon, authenticated;

create trigger work_auth_password_changed
after update of encrypted_password on auth.users
for each row
when (old.encrypted_password is not null and new.encrypted_password is not null
      and new.encrypted_password <> '' and old.encrypted_password is distinct from new.encrypted_password)
execute function attendance_private.finish_instructor_password_setup();

alter policy work_sessions_read on public.work_sessions
  using ((select attendance_private.is_admin()) or
    (instructor_id = (select auth.uid()) and exists (
      select 1 from public.work_profiles
      where id = (select auth.uid()) and role = 'instructor' and not must_change_password
    )));

create or replace function attendance_private.register(p_id uuid) returns timestamptz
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
  if exists (select 1 from public.work_profiles where id = actor and must_change_password) then
    raise exception 'WORK_PASSWORD_CHANGE_REQUIRED';
  end if;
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

notify pgrst, 'reload schema';
