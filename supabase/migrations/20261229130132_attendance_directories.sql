create table public.work_centers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (name = btrim(name) and char_length(name) between 1 and 100),
  location_note text not null default '' check (char_length(location_note) <= 300)
);

create unique index work_centers_name_unique on public.work_centers (lower(name));

alter table public.work_centers enable row level security;
revoke all on public.work_centers from public, anon, authenticated;
grant select, insert on public.work_centers to authenticated;

create policy work_centers_read on public.work_centers for select to authenticated
  using ((select attendance_private.is_admin()));
create policy work_centers_register on public.work_centers for insert to authenticated
  with check ((select attendance_private.is_admin()));

insert into public.work_centers (name)
select min(btrim(center)) from public.work_sessions group by lower(btrim(center));

alter table public.work_profiles add column contact_email text;

-- Only the server-written Auth app metadata can create an instructor profile.
-- The profile and the new Auth account commit in the same transaction.
create function attendance_private.register_instructor_profile() returns trigger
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
    insert into public.work_profiles (id, display_name, role, contact_email)
    values (new.id, btrim(instructor_name), 'instructor', new.email)
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

revoke all on function attendance_private.register_instructor_profile() from public, anon, authenticated;

create trigger work_instructor_profile_on_auth_signup
after insert or update of raw_app_meta_data on auth.users
for each row execute function attendance_private.register_instructor_profile();

notify pgrst, 'reload schema';
