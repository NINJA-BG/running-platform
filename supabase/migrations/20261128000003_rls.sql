-- Running Event Management Platform: Row Level Security
-- Every table has RLS on. Writes that need cross-table checks go through SECURITY DEFINER functions.

alter table public.users enable row level security;
alter table public.user_profiles enable row level security;
alter table public.notification_prefs enable row level security;
alter table public.consents enable row level security;
alter table public.organizers enable row level security;
alter table public.organizer_members enable row level security;
alter table public.event_categories enable row level security;
alter table public.events enable row level security;
alter table public.event_distances enable row level security;
alter table public.event_routes enable row level security;
alter table public.checkpoints enable row level security;
alter table public.registrations enable row level security;
alter table public.group_runs enable row level security;
alter table public.group_run_members enable row level security;
alter table public.running_sessions enable row level security;
alter table public.gps_tracks enable row level security;
alter table public.checkpoint_passes enable row level security;
alter table public.race_results enable row level security;
alter table public.run_photos enable row level security;
alter table public.achievements enable row level security;
alter table public.user_achievements enable row level security;
alter table public.follows enable row level security;
alter table public.run_appointments enable row level security;
alter table public.appointment_invites enable row level security;
alter table public.notifications enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.audit_logs enable row level security;

-- users: yourself, admins. Role/status changes are guarded by trigger.
create policy users_select on public.users for select using (id = auth.uid() or public.is_admin());
create policy users_update_admin on public.users for update using (public.is_admin()) with check (public.is_admin());

-- profiles: public profiles readable by everyone; private ones by self, friends, admins.
create or replace function public.is_my_event_participant(p_user uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.registrations r
    join public.events e on e.id = r.event_id
    join public.organizer_members m on m.organizer_id = e.organizer_id
    where r.user_id = p_user and m.user_id = auth.uid()
  );
$$;
create policy profiles_select on public.user_profiles for select
  using (is_public or user_id = auth.uid() or public.is_friend(auth.uid(), user_id)
         or public.is_my_event_participant(user_id) or public.is_admin());
create policy profiles_update_own on public.user_profiles for update using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy prefs_own on public.notification_prefs for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy consents_select on public.consents for select using (user_id = auth.uid() or public.is_admin());
create policy consents_insert on public.consents for insert with check (user_id = auth.uid());
create policy consents_update on public.consents for update using (user_id = auth.uid()) with check (user_id = auth.uid());

-- organizers: approved ones are public; members and admins see their own.
create policy organizers_select on public.organizers for select
  using (status = 'approved' or public.is_org_member(id) or public.is_admin());
create policy organizers_update on public.organizers for update
  using (public.is_org_owner(id) or public.is_admin())
  with check (public.is_org_owner(id) or public.is_admin());

create policy org_members_select on public.organizer_members for select
  using (user_id = auth.uid() or public.is_org_member(organizer_id) or public.is_admin());
create policy org_members_delete on public.organizer_members for delete
  using ((public.is_org_owner(organizer_id) and user_id <> auth.uid()) or public.is_admin());

-- categories
create policy categories_select on public.event_categories for select using (true);
create policy categories_admin on public.event_categories for all using (public.is_admin()) with check (public.is_admin());

-- events: public once published; org members see their own; status changes only via set_event_status.
create policy events_select on public.events for select
  using (status in ('published', 'registration_closed', 'ongoing', 'completed', 'archived')
         or public.is_org_member(organizer_id) or public.is_admin());
create policy events_insert on public.events for insert
  with check (public.is_org_member(organizer_id) and status = 'draft'
              and exists (select 1 from public.organizers o where o.id = organizer_id and o.status = 'approved'));
create policy events_update on public.events for update
  using (public.is_org_member(organizer_id) or public.is_admin())
  with check (public.is_org_member(organizer_id) or public.is_admin());
create policy events_delete on public.events for delete
  using ((public.is_org_member(organizer_id) and status = 'draft') or public.is_admin());

-- Organizers can only edit event content, never the status column directly.
create or replace function public.guard_event_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status and coalesce(current_setting('app.status_change', true), '') <> 'on'
     and auth.uid() is not null and not public.is_admin() then
    raise exception 'USE_SET_EVENT_STATUS';
  end if;
  if new.organizer_id is distinct from old.organizer_id and not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  return new;
end;
$$;
create trigger events_guard before update on public.events for each row execute function public.guard_event_update();

create policy distances_select on public.event_distances for select
  using (public.event_is_visible(event_id) or public.is_event_staff(event_id) or public.is_admin());
create policy distances_write on public.event_distances for all
  using (public.is_event_staff(event_id) or public.is_admin())
  with check (public.is_event_staff(event_id) or public.is_admin());

create policy routes_select on public.event_routes for select
  using (public.event_is_visible(event_id) or public.is_event_staff(event_id) or public.is_admin());
create policy routes_delete on public.event_routes for delete using (public.is_event_staff(event_id) or public.is_admin());

create policy checkpoints_select on public.checkpoints for select
  using (exists (select 1 from public.event_routes r where r.id = route_id
                 and (public.event_is_visible(r.event_id) or public.is_event_staff(r.event_id) or public.is_admin())));

-- registrations: runner and that event's staff. Created only through register_for_event.
create policy registrations_select on public.registrations for select
  using (user_id = auth.uid() or public.is_event_staff(event_id) or public.is_admin());

-- groups
create policy groups_select on public.group_runs for select
  using (public.is_group_member(id) or owner_id = auth.uid() or public.is_admin());
create policy groups_update on public.group_runs for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy groups_delete on public.group_runs for delete using (owner_id = auth.uid());
create policy group_members_select on public.group_run_members for select
  using (public.is_group_member(group_id) or public.is_admin());
create policy group_members_leave on public.group_run_members for delete
  using (user_id = auth.uid() or exists (select 1 from public.group_runs g where g.id = group_id and g.owner_id = auth.uid()));

-- sessions: created through start_session; readable when can_view_session allows.
create policy sessions_select on public.running_sessions for select using (public.can_view_session(id));

-- raw GPS: owner, event staff, admins only. Inserts only through ingest_gps_batch.
create policy gps_select on public.gps_tracks for select
  using (exists (select 1 from public.running_sessions s
                 left join public.registrations r on r.id = s.registration_id
                 where s.id = session_id
                   and (s.user_id = auth.uid() or (r.event_id is not null and public.is_event_staff(r.event_id)) or public.is_admin())));

create policy cp_passes_select on public.checkpoint_passes for select
  using (exists (select 1 from public.running_sessions s
                 left join public.registrations r on r.id = s.registration_id
                 where s.id = session_id
                   and (s.user_id = auth.uid() or (r.event_id is not null and public.is_event_staff(r.event_id)) or public.is_admin())));

-- results: verified results are public for visible events; runner and staff see all of theirs.
create policy results_select on public.race_results for select
  using ((status = 'verified' and public.event_is_visible(event_id))
         or user_id = auth.uid() or public.is_event_staff(event_id) or public.is_admin());

create policy photos_select on public.run_photos for select using (public.can_view_session(session_id));
create policy photos_insert on public.run_photos for insert
  with check (user_id = auth.uid()
              and exists (select 1 from public.running_sessions s where s.id = session_id and s.user_id = auth.uid())
              and (select count(*) from public.run_photos p where p.session_id = run_photos.session_id) < 4);
create policy photos_delete on public.run_photos for delete using (user_id = auth.uid());

create policy achievements_select on public.achievements for select using (true);
create policy user_achievements_select on public.user_achievements for select
  using (user_id = auth.uid()
         or exists (select 1 from public.user_profiles p where p.user_id = user_achievements.user_id and p.is_public)
         or public.is_admin());

-- follows: anyone signed in can see follow edges of public profiles; you manage your own follows.
create policy follows_select on public.follows for select using (auth.uid() is not null);
create policy follows_insert on public.follows for insert with check (follower_id = auth.uid());
create policy follows_delete on public.follows for delete using (follower_id = auth.uid() or followee_id = auth.uid());

-- appointments (helpers avoid policy recursion between the two tables)
create or replace function public.is_appt_owner(p_appt uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.run_appointments where id = p_appt and owner_id = auth.uid());
$$;
create or replace function public.is_appt_invitee(p_appt uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.appointment_invites where appointment_id = p_appt and user_id = auth.uid());
$$;
create policy appts_select on public.run_appointments for select
  using (owner_id = auth.uid()
         or visibility = 'public'
         or (visibility = 'friends' and public.is_friend(auth.uid(), owner_id))
         or public.is_appt_invitee(id));
create policy appts_insert on public.run_appointments for insert with check (owner_id = auth.uid());
create policy appts_update on public.run_appointments for update using (owner_id = auth.uid()) with check (owner_id = auth.uid());
create policy appts_delete on public.run_appointments for delete using (owner_id = auth.uid());

create policy invites_select on public.appointment_invites for select
  using (user_id = auth.uid() or public.is_appt_owner(appointment_id));
create policy invites_insert on public.appointment_invites for insert
  with check (public.is_appt_owner(appointment_id));
create policy invites_update on public.appointment_invites for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy invites_delete on public.appointment_invites for delete
  using (public.is_appt_owner(appointment_id));

-- notifications: own only. Insert happens server side.
create policy notifications_select on public.notifications for select using (user_id = auth.uid());
create policy notifications_update on public.notifications for update using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy notifications_delete on public.notifications for delete using (user_id = auth.uid());

create policy push_own on public.push_subscriptions for all using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy audit_select on public.audit_logs for select using (public.is_admin());

-- Column-level protection: runners may only mark notifications read.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke update on public.race_results from authenticated;
revoke insert, update, delete on public.gps_tracks, public.running_sessions, public.registrations, public.race_results,
  public.checkpoint_passes, public.audit_logs, public.notifications, public.user_achievements from anon, authenticated;
grant delete on public.notifications to authenticated;
revoke insert on public.users, public.user_profiles, public.notification_prefs from anon, authenticated;
revoke all on public.users, public.notification_prefs, public.push_subscriptions, public.consents,
  public.run_appointments, public.appointment_invites, public.follows, public.run_photos, public.group_runs from anon;
