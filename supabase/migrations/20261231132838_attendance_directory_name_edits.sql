-- Keep schedule labels in sync when an administrator corrects a directory entry.
alter table public.work_centers
  add constraint work_centers_name_key unique (name);

alter table public.work_sessions
  add constraint work_sessions_center_fkey foreign key (center)
    references public.work_centers(name) on update cascade;

alter table attendance_private.work_weekly_contracts
  add constraint work_weekly_contracts_center_fkey foreign key (center)
    references public.work_centers(name) on update cascade;

create index work_sessions_center_idx on public.work_sessions (center);
create index work_weekly_contracts_center_idx on attendance_private.work_weekly_contracts (center);

grant update (name) on public.work_centers to authenticated;
grant update (display_name) on public.work_profiles to authenticated;
create policy work_profiles_rename_instructor on public.work_profiles for update to authenticated
  using (role = 'instructor' and (select attendance_private.is_admin()))
  with check (role = 'instructor' and (select attendance_private.is_admin()));

notify pgrst, 'reload schema';
