-- =============================================================================
-- World of Ideas: money guards for the public launch
-- =============================================================================
-- 2026-12-21 Campton dropped the member-milestone wave plan: every ready,
-- non-money feature is switched on for everyone. Money stays off until its own
-- wave, but until now only the browser hid the money parts of features that are
-- now on. These triggers make the database refuse them too, while their
-- switches are off:
--   * a paid mission or a paid role   (switch roles_paid)
--   * a sponsor ask or pledge         (switch sponsors_grants)
-- Staff can still create them (to prepare the money wave), and so can the SQL
-- editor and seeds (no signed-in user). Rows already there
-- are left alone. Turning a switch on lifts its guard with no other change.
-- =============================================================================

create or replace function public.woi_guard_paid_listing()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.kind = 'paid'
     and (tg_op = 'INSERT' or old.kind is distinct from 'paid')
     and auth.uid() is not null
     and not public.woi_feature_on('roles_paid', auth.uid())
     and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'Paid listings open later. Post it as a volunteer listing for now.';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_paid_mission on public.missions;
create trigger trg_guard_paid_mission before insert or update of kind on public.missions
  for each row execute function public.woi_guard_paid_listing();

drop trigger if exists trg_guard_paid_role on public.roles;
create trigger trg_guard_paid_role before insert or update of kind on public.roles
  for each row execute function public.woi_guard_paid_listing();

create or replace function public.woi_guard_sponsor_rows()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.woi_feature_on('sponsors_grants', auth.uid())
     and not public.woi_is_admin_or_moderator(auth.uid()) then
    raise exception 'Sponsors and grants open later.';
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_sponsor_ask on public.sponsor_asks;
create trigger trg_guard_sponsor_ask before insert on public.sponsor_asks
  for each row execute function public.woi_guard_sponsor_rows();

drop trigger if exists trg_guard_sponsor_pledge on public.sponsor_pledges;
create trigger trg_guard_sponsor_pledge before insert on public.sponsor_pledges
  for each row execute function public.woi_guard_sponsor_rows();
