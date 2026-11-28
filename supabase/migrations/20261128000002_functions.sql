-- Running Event Management Platform: functions, triggers, RPCs
-- All functions that change protected data run as SECURITY DEFINER and check auth.uid() themselves.

-- ============ helpers ============
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.users where id = auth.uid() and role = 'admin' and status = 'active');
$$;

create or replace function public.is_org_member(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizer_members where organizer_id = p_org and user_id = auth.uid());
$$;

create or replace function public.is_org_owner(p_org uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.organizer_members where organizer_id = p_org and user_id = auth.uid() and member_role = 'owner');
$$;

create or replace function public.is_event_staff(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events e
    join public.organizer_members m on m.organizer_id = e.organizer_id
    where e.id = p_event and m.user_id = auth.uid()
  );
$$;

create or replace function public.event_is_visible(p_event uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.events
    where id = p_event and status in ('published', 'registration_closed', 'ongoing', 'completed', 'archived')
  );
$$;

create or replace function public.is_friend(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.follows where follower_id = p_a and followee_id = p_b)
     and exists (select 1 from public.follows where follower_id = p_b and followee_id = p_a);
$$;

create or replace function public.is_group_member(p_group uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.group_run_members where group_id = p_group and user_id = auth.uid());
$$;

create or replace function public.log_audit(p_action text, p_entity text, p_entity_id text, p_detail jsonb default '{}')
returns void language sql security definer set search_path = public as $$
  insert into public.audit_logs (actor_id, action, entity, entity_id, detail)
  values (auth.uid(), p_action, p_entity, p_entity_id, coalesce(p_detail, '{}'));
$$;

-- Insert a notification if the user's preference for that type is on.
create or replace function public.notify(p_user uuid, p_type public.notif_type, p_title text, p_body text, p_link text default null, p_data jsonb default '{}')
returns void language plpgsql security definer set search_path = public as $$
declare
  v_on boolean := true;
begin
  select case p_type
    when 'event_open' then event_open
    when 'due' then due
    when 'invite' then invite
    when 'appointment' then appointment
    when 'follow' then follow
    when 'goal' then goal
    when 'result' then result
    else true end
  into v_on
  from public.notification_prefs where user_id = p_user;
  if coalesce(v_on, true) then
    insert into public.notifications (user_id, type, title, body, link, data)
    values (p_user, p_type, p_title, p_body, p_link, coalesce(p_data, '{}'));
  end if;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger events_touch before update on public.events for each row execute function public.touch_updated_at();
create trigger profiles_touch before update on public.user_profiles for each row execute function public.touch_updated_at();
create trigger prefs_touch before update on public.notification_prefs for each row execute function public.touch_updated_at();

-- ============ new user bootstrap ============
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text := nullif(trim(coalesce(new.raw_user_meta_data ->> 'display_name', '')), '');
begin
  insert into public.users (id, email) values (new.id, coalesce(new.email, ''));
  insert into public.user_profiles (user_id, display_name)
    values (new.id, coalesce(left(v_name, 80), split_part(coalesce(new.email, 'นักวิ่ง'), '@', 1)));
  insert into public.notification_prefs (user_id) values (new.id);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users may not change their own role/status; only admins can.
create or replace function public.guard_user_update()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.role is distinct from old.role or new.status is distinct from old.status)
     and auth.uid() is not null and not public.is_admin() then
    raise exception 'FORBIDDEN';
  end if;
  if new.id = auth.uid() and new.role is distinct from old.role then
    raise exception 'CANNOT_CHANGE_OWN_ROLE';
  end if;
  if new.role is distinct from old.role or new.status is distinct from old.status then
    perform public.log_audit('user.update', 'users', new.id::text,
      jsonb_build_object('role', new.role, 'status', new.status, 'old_role', old.role, 'old_status', old.status));
  end if;
  return new;
end;
$$;
create trigger users_guard before update on public.users for each row execute function public.guard_user_update();

-- ============ organizers ============
create or replace function public.apply_organizer(p_name text, p_slug text, p_description text, p_contact_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  insert into public.organizers (name, slug, description, contact_email, created_by)
    values (trim(p_name), lower(trim(p_slug)), p_description, p_contact_email, auth.uid())
    returning id into v_id;
  insert into public.organizer_members (organizer_id, user_id, member_role) values (v_id, auth.uid(), 'owner');
  perform public.log_audit('organizer.apply', 'organizers', v_id::text, jsonb_build_object('name', p_name));
  return v_id;
end;
$$;

create or replace function public.review_organizer(p_org uuid, p_status public.org_status, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_member record;
  v_name text;
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  update public.organizers set status = p_status, reject_reason = case when p_status = 'approved' then null else p_reason end
    where id = p_org returning name into v_name;
  if not found then raise exception 'NOT_FOUND'; end if;
  perform public.log_audit('organizer.' || p_status::text, 'organizers', p_org::text, jsonb_build_object('reason', p_reason));
  for v_member in select user_id from public.organizer_members where organizer_id = p_org loop
    perform public.notify(v_member.user_id, 'system',
      case p_status when 'approved' then 'บัญชีผู้จัดงานได้รับการอนุมัติ' when 'suspended' then 'บัญชีผู้จัดงานถูกระงับ' else 'สถานะบัญชีผู้จัดงานเปลี่ยน' end,
      coalesce(v_name || coalesce(' · ' || p_reason, ''), ''), '/org/' || p_org::text);
  end loop;
end;
$$;

-- Owner adds a staff member by email (the person must already have an account).
create or replace function public.add_org_member(p_org uuid, p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_user uuid;
begin
  if not (public.is_org_owner(p_org) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  select id into v_user from public.users where lower(email) = lower(trim(p_email));
  if v_user is null then raise exception 'USER_NOT_FOUND'; end if;
  insert into public.organizer_members (organizer_id, user_id, member_role) values (p_org, v_user, 'staff')
    on conflict do nothing;
  perform public.log_audit('organizer.add_member', 'organizers', p_org::text, jsonb_build_object('user', v_user));
end;
$$;

-- ============ events ============
create or replace function public.set_event_status(p_event uuid, p_status public.event_status, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  e public.events;
  v_admin boolean := public.is_admin();
  v_move text;
  v_org_status public.org_status;
  v_missing int;
  v_user record;
begin
  select * into e from public.events where id = p_event for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (v_admin or public.is_org_member(e.organizer_id)) then raise exception 'FORBIDDEN'; end if;
  if e.status = p_status then return; end if;

  v_move := e.status::text || '>' || p_status::text;
  if not v_admin and not (v_move = any (array[
    'draft>pending_approval', 'pending_approval>draft',
    'published>registration_closed', 'registration_closed>published',
    'ongoing>completed', 'completed>archived'])) then
    raise exception 'INVALID_TRANSITION';
  end if;

  if p_status in ('pending_approval', 'published') then
    select status into v_org_status from public.organizers where id = e.organizer_id;
    if v_org_status <> 'approved' then raise exception 'ORGANIZER_NOT_APPROVED'; end if;
    if not exists (select 1 from public.event_distances where event_id = p_event) then
      raise exception 'NO_DISTANCES';
    end if;
    if e.event_type = 'onsite' then
      select count(*) into v_missing from public.event_distances d
        where d.event_id = p_event and not exists (select 1 from public.event_routes r where r.distance_id = d.id);
      if v_missing > 0 then raise exception 'ROUTE_MISSING'; end if;
    end if;
  end if;

  if v_admin and v_move = 'pending_approval>draft' and coalesce(trim(p_reason), '') = '' then
    raise exception 'REASON_REQUIRED';
  end if;

  perform set_config('app.status_change', 'on', true);
  update public.events
    set status = p_status,
        reject_reason = case when v_move = 'pending_approval>draft' then p_reason else null end
    where id = p_event;

  perform public.log_audit('event.status', 'events', p_event::text,
    jsonb_build_object('from', e.status, 'to', p_status, 'reason', p_reason));

  if v_admin and v_move in ('pending_approval>published', 'pending_approval>draft') then
    for v_user in select user_id from public.organizer_members where organizer_id = e.organizer_id loop
      perform public.notify(v_user.user_id, 'system',
        case when p_status = 'published' then 'อนุมัติกิจกรรมแล้ว: ' || e.name else 'กิจกรรมถูกส่งกลับให้แก้ไข: ' || e.name end,
        case when p_status = 'published' then 'นักวิ่งเห็นกิจกรรมนี้แล้ว' else p_reason end,
        '/org/' || e.organizer_id::text || '/events/' || p_event::text);
    end loop;
  end if;

  -- Tell runners who joined this organizer's past events that a new one is open.
  if p_status = 'published' and e.status = 'pending_approval' then
    for v_user in
      select distinct r.user_id from public.registrations r
      join public.events pe on pe.id = r.event_id
      where pe.organizer_id = e.organizer_id and pe.id <> p_event
    loop
      perform public.notify(v_user.user_id, 'event_open', 'เปิดรับสมัครแล้ว: ' || e.name,
        'สมัครฟรี · ปิดรับ ' || to_char(e.reg_end_at at time zone 'Asia/Bangkok', 'DD/MM/YYYY'),
        '/events/' || p_event::text);
    end loop;
  end if;
end;
$$;

-- Time-based status changes. Safe to call often; run every 5 minutes with pg_cron.
create or replace function public.refresh_event_statuses()
returns int language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  c int;
begin
  perform set_config('app.status_change', 'on', true);
  update public.events set status = 'completed' where status in ('published', 'registration_closed', 'ongoing') and now() > end_at;
  get diagnostics c = row_count; n := n + c;
  update public.events set status = 'ongoing' where status in ('published', 'registration_closed') and now() >= start_at;
  get diagnostics c = row_count; n := n + c;
  update public.events set status = 'registration_closed' where status = 'published' and now() > reg_end_at;
  get diagnostics c = row_count; n := n + c;
  return n;
end;
$$;

create or replace function public.save_event_route(p_distance uuid, p_geojson jsonb, p_checkpoints jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_event uuid;
  v_route uuid;
  v_cp record;
  v_i int := 0;
begin
  select event_id into v_event from public.event_distances where id = p_distance;
  if v_event is null then raise exception 'NOT_FOUND'; end if;
  if not (public.is_event_staff(v_event) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if jsonb_array_length(p_geojson -> 'coordinates') < 2 then raise exception 'ROUTE_TOO_SHORT'; end if;

  insert into public.event_routes (event_id, distance_id, path)
    values (v_event, p_distance, extensions.st_geomfromgeojson(p_geojson::text)::extensions.geography)
    on conflict (distance_id) do update set path = excluded.path, updated_at = now()
    returning id into v_route;

  delete from public.checkpoints where route_id = v_route;
  for v_cp in select * from jsonb_to_recordset(coalesce(p_checkpoints, '[]')) as x(name text, lat double precision, lng double precision, radius_m int) loop
    v_i := v_i + 1;
    insert into public.checkpoints (route_id, seq, name, point, radius_m)
      values (v_route, v_i, coalesce(nullif(trim(v_cp.name), ''), 'CP' || v_i),
              extensions.st_setsrid(extensions.st_makepoint(v_cp.lng, v_cp.lat), 4326)::extensions.geography,
              coalesce(v_cp.radius_m, 50));
  end loop;
  perform public.log_audit('event.route', 'events', v_event::text, jsonb_build_object('distance', p_distance, 'checkpoints', v_i));
  return v_route;
end;
$$;

create or replace function public.get_event_routes(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v jsonb;
begin
  if not (public.event_is_visible(p_event) or public.is_event_staff(p_event) or public.is_admin()) then
    raise exception 'FORBIDDEN';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
      'distance_id', r.distance_id,
      'path', extensions.st_asgeojson(r.path)::jsonb,
      'checkpoints', coalesce((select jsonb_agg(jsonb_build_object('seq', c.seq, 'name', c.name, 'radius_m', c.radius_m,
          'lat', extensions.st_y(c.point::extensions.geometry), 'lng', extensions.st_x(c.point::extensions.geometry)) order by c.seq)
        from public.checkpoints c where c.route_id = r.id), '[]'::jsonb))), '[]'::jsonb)
  into v
  from public.event_routes r where r.event_id = p_event;
  return v;
end;
$$;

-- ============ registration ============
create or replace function public.register_for_event(p_event uuid, p_distance uuid, p_bib text, p_accept boolean)
returns public.registrations language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  e public.events;
  d public.event_distances;
  v_count int;
  v_reg public.registrations;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  if not coalesce(p_accept, false) then raise exception 'CONSENT_REQUIRED'; end if;
  if exists (select 1 from public.users where id = v_uid and status = 'suspended') then raise exception 'ACCOUNT_SUSPENDED'; end if;

  select * into e from public.events where id = p_event for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if e.status not in ('published', 'ongoing') or now() < e.reg_start_at or now() > e.reg_end_at then
    raise exception 'REGISTRATION_CLOSED';
  end if;
  select * into d from public.event_distances where id = p_distance and event_id = p_event;
  if not found then raise exception 'DISTANCE_NOT_FOUND'; end if;
  if exists (select 1 from public.registrations where event_id = p_event and user_id = v_uid and status = 'registered') then
    raise exception 'ALREADY_REGISTERED';
  end if;
  if e.max_participants is not null then
    select count(*) into v_count from public.registrations where event_id = p_event and status = 'registered';
    if v_count >= e.max_participants then raise exception 'EVENT_FULL'; end if;
  end if;
  if d.max_participants is not null then
    select count(*) into v_count from public.registrations where distance_id = p_distance and status = 'registered';
    if v_count >= d.max_participants then raise exception 'DISTANCE_FULL'; end if;
  end if;

  insert into public.consents (user_id, consent_type)
    select v_uid, t from unnest(array['terms', 'location']::public.consent_type[]) t
    where not exists (select 1 from public.consents c where c.user_id = v_uid and c.consent_type = t and c.revoked_at is null);

  select count(*) + 1 into v_count from public.registrations where event_id = p_event;
  insert into public.registrations (event_id, distance_id, user_id, reg_no, bib_name)
    values (p_event, p_distance, v_uid, e.code || '-' || lpad(v_count::text, 5, '0'), nullif(trim(coalesce(p_bib, '')), ''))
    returning * into v_reg;
  return v_reg;
end;
$$;

create or replace function public.cancel_registration(p_registration uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  e public.events;
begin
  select * into r from public.registrations where id = p_registration and user_id = auth.uid() for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if r.status <> 'registered' then raise exception 'ALREADY_CANCELLED'; end if;
  select * into e from public.events where id = r.event_id;
  if now() > e.reg_end_at then raise exception 'CANCEL_CLOSED'; end if;
  if exists (select 1 from public.running_sessions where registration_id = r.id and status = 'finished') then
    raise exception 'ALREADY_RAN';
  end if;
  update public.registrations set status = 'cancelled', cancelled_at = now() where id = r.id;
  delete from public.race_results where registration_id = r.id;
end;
$$;

-- ============ running sessions & GPS ============
create or replace function public.start_session(p_registration uuid default null, p_group uuid default null, p_client text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_existing uuid;
  r public.registrations;
  e public.events;
  v_id uuid;
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;

  select id into v_existing from public.running_sessions
    where user_id = v_uid and status in ('active', 'paused')
      and registration_id is not distinct from p_registration and group_id is not distinct from p_group
    order by started_at desc limit 1;
  if v_existing is not null then return v_existing; end if;

  update public.running_sessions set status = 'abandoned', finished_at = now()
    where user_id = v_uid and status in ('active', 'paused');

  if p_registration is not null then
    select * into r from public.registrations where id = p_registration and user_id = v_uid and status = 'registered';
    if not found then raise exception 'REGISTRATION_NOT_FOUND'; end if;
    select * into e from public.events where id = r.event_id;
    if e.status not in ('published', 'registration_closed', 'ongoing')
       or now() < e.start_at - (case when e.event_type = 'onsite' then 120 else 0 end) * interval '1 minute'
       or now() > e.end_at then
      raise exception 'EVENT_NOT_RUNNING';
    end if;
  end if;
  if p_group is not null and not public.is_group_member(p_group) then
    raise exception 'NOT_GROUP_MEMBER';
  end if;

  insert into public.running_sessions (user_id, registration_id, group_id, client_info)
    values (v_uid, p_registration, p_group, left(p_client, 200))
    returning id into v_id;
  return v_id;
end;
$$;

-- Recalculate distance/time from stored valid points. Distance never comes from the client.
create or replace function public.recompute_session(p_session uuid)
returns public.running_sessions language plpgsql security definer set search_path = public as $$
declare
  v_dist double precision;
  v_moving double precision;
  v_gap double precision;
  v_valid int;
  v_total int;
  v_last int;
  s public.running_sessions;
begin
  with pts as (
    select recorded_at, point,
           lag(point) over w as prev_point,
           lag(recorded_at) over w as prev_time
    from public.gps_tracks
    where session_id = p_session and is_valid
    window w as (partition by segment order by recorded_at)
  )
  select coalesce(sum(extensions.st_distance(point, prev_point)), 0),
         coalesce(sum(extract(epoch from recorded_at - prev_time)), 0),
         coalesce(max(extract(epoch from recorded_at - prev_time)), 0)
    into v_dist, v_moving, v_gap
  from pts where prev_point is not null;

  select count(*) filter (where is_valid), count(*), coalesce(max(client_seq), 0)
    into v_valid, v_total, v_last
  from public.gps_tracks where session_id = p_session;

  update public.running_sessions
    set distance_m = round(v_dist::numeric, 1),
        moving_seconds = round(v_moving)::int,
        max_gap_seconds = round(v_gap)::int,
        valid_points = v_valid,
        total_points = v_total,
        last_seq = v_last,
        elapsed_seconds = round(extract(epoch from coalesce(finished_at, now()) - started_at))::int
    where id = p_session
    returning * into s;
  return s;
end;
$$;

create or replace function public.ingest_gps_batch(p_session uuid, p_points jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.running_sessions;
  p record;
  prev record;
  v_time timestamptz;
  v_point extensions.geography;
  v_valid boolean;
  v_reason text;
  v_dt double precision;
  v_dd double precision;
  v_accepted int := 0;
begin
  select * into s from public.running_sessions where id = p_session and user_id = auth.uid() for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if s.status in ('finished', 'abandoned') then raise exception 'SESSION_CLOSED'; end if;
  if jsonb_typeof(p_points) <> 'array' or jsonb_array_length(p_points) > 500 then raise exception 'BAD_BATCH'; end if;

  for p in
    select * from jsonb_to_recordset(p_points)
      as x(seq int, t double precision, lat double precision, lng double precision, acc real, seg int)
    order by seq
  loop
    continue when p.seq is null or p.seq < 1 or p.t is null or p.lat is null or p.lng is null;
    continue when exists (select 1 from public.gps_tracks where session_id = p_session and client_seq = p.seq);

    v_time := to_timestamp(p.t / 1000.0);
    v_valid := true;
    v_reason := null;

    if p.lat not between -90 and 90 or p.lng not between -180 and 180 then
      v_valid := false; v_reason := 'coords';
      v_point := extensions.st_setsrid(extensions.st_makepoint(0, 0), 4326)::extensions.geography;
    else
      v_point := extensions.st_setsrid(extensions.st_makepoint(p.lng, p.lat), 4326)::extensions.geography;
      if v_time > now() + interval '2 minutes' then
        v_valid := false; v_reason := 'future';
      elsif v_time < s.started_at - interval '1 minute' then
        v_valid := false; v_reason := 'before_start';
      elsif p.acc is null or p.acc > 50 then
        v_valid := false; v_reason := 'accuracy';
      else
        select recorded_at, point into prev from public.gps_tracks
          where session_id = p_session and is_valid and segment = coalesce(p.seg, 1) and recorded_at <= v_time
          order by recorded_at desc limit 1;
        if found then
          v_dt := extract(epoch from v_time - prev.recorded_at);
          v_dd := extensions.st_distance(prev.point, v_point);
          if v_dt <= 0 then
            v_valid := false; v_reason := 'time_order';
          elsif v_dd / v_dt > 8.0 then
            v_valid := false; v_reason := 'speed';
          end if;
        end if;
      end if;
    end if;

    insert into public.gps_tracks (session_id, client_seq, segment, recorded_at, point, accuracy_m, is_valid, reject_reason)
      values (p_session, p.seq, greatest(coalesce(p.seg, 1), 1), v_time, v_point, p.acc, v_valid, v_reason)
      on conflict (session_id, client_seq) do nothing;
    v_accepted := v_accepted + 1;
  end loop;

  s := public.recompute_session(p_session);
  return jsonb_build_object('accepted', v_accepted, 'last_seq', s.last_seq,
    'distance_m', s.distance_m, 'moving_seconds', s.moving_seconds, 'valid_points', s.valid_points);
end;
$$;

create or replace function public.set_session_paused(p_session uuid, p_paused boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.running_sessions set status = case when p_paused then 'paused'::public.session_status else 'active'::public.session_status end
    where id = p_session and user_id = auth.uid() and status in ('active', 'paused');
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
end;
$$;

create or replace function public.recompute_result(p_registration uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  r public.registrations;
  e public.events;
  d public.event_distances;
  v_old public.race_results;
  v_dist numeric := 0;
  v_time int;
  v_best uuid;
  v_flags text[] := '{}';
  v_completed boolean := false;
  v_status public.result_status;
  b record;
begin
  select * into r from public.registrations where id = p_registration;
  if not found or r.status <> 'registered' then return; end if;
  select * into e from public.events where id = r.event_id;
  select * into d from public.event_distances where id = r.distance_id;
  select * into v_old from public.race_results where registration_id = r.id;

  if e.competition_type = 'distance' then
    select coalesce(sum(distance_m), 0), coalesce(sum(moving_seconds), 0),
           coalesce(array(select distinct f from public.running_sessions s2, unnest(s2.flags) f
                          where s2.registration_id = r.id and s2.status = 'finished'
                            and not ('too_short' = any (s2.flags))), '{}')
      into v_dist, v_time, v_flags
    from public.running_sessions
    where registration_id = r.id and status = 'finished'
      and started_at between e.start_at and e.end_at
      and not ('too_short' = any (flags));
    v_completed := v_dist >= d.distance_m;
    v_best := null;
  else
    select * into b from public.running_sessions
      where registration_id = r.id and status = 'finished'
        and distance_m >= d.distance_m * 0.98
        and not ('missed_checkpoint' = any (flags))
        and started_at between e.start_at - interval '2 hours' and e.end_at
        and (d.cutoff_seconds is null or moving_seconds <= d.cutoff_seconds)
      order by moving_seconds asc limit 1;
    if found then
      v_dist := b.distance_m; v_time := b.moving_seconds; v_best := b.id; v_flags := b.flags; v_completed := true;
    else
      select * into b from public.running_sessions
        where registration_id = r.id and status = 'finished'
        order by distance_m desc limit 1;
      if found then
        v_dist := b.distance_m; v_time := b.moving_seconds; v_best := b.id; v_flags := b.flags;
        if 'missed_checkpoint' = any (b.flags) is not true and b.distance_m < d.distance_m * 0.98 then
          v_flags := array_append(v_flags, 'incomplete');
        end if;
      else
        return;
      end if;
    end if;
  end if;

  -- Clean runs are verified automatically; flagged runs wait for the organizer.
  v_status := case when coalesce(array_length(v_flags, 1), 0) = 0 then 'verified' else 'pending' end;

  -- Keep a staff decision if nothing about the result changed.
  if v_old.id is not null and v_old.verified_by is not null
     and v_old.best_session_id is not distinct from v_best and v_old.distance_m = round(v_dist, 1) then
    v_status := v_old.status;
  end if;

  insert into public.race_results (registration_id, event_id, user_id, best_session_id, distance_m, elapsed_seconds,
                                   avg_pace_s, completed, status, flags, updated_at)
    values (r.id, r.event_id, r.user_id, v_best, round(v_dist, 1), v_time,
            case when v_dist > 0 and v_time is not null then round((v_time / (v_dist / 1000.0))::numeric, 1) end,
            v_completed, v_status, v_flags, now())
    on conflict (registration_id) do update set
      best_session_id = excluded.best_session_id, distance_m = excluded.distance_m,
      elapsed_seconds = excluded.elapsed_seconds, avg_pace_s = excluded.avg_pace_s,
      completed = excluded.completed, status = excluded.status, flags = excluded.flags,
      verified_by = case when excluded.status = v_old.status then v_old.verified_by else null end,
      verified_at = case when excluded.status = v_old.status then v_old.verified_at else null end,
      updated_at = now();

  if v_completed and not coalesce(v_old.completed, false) then
    perform public.notify(r.user_id, 'goal', 'ครบเป้าหมายแล้ว: ' || e.name,
      d.label || case when v_status = 'pending' then ' · รอผู้จัดตรวจสอบผล' else ' · ผลผ่านการตรวจแล้ว' end,
      '/events/' || e.id::text || '/leaderboard');
  end if;
end;
$$;

create or replace function public.award_achievements(p_user uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_total numeric;
begin
  select coalesce(sum(distance_m), 0) into v_total from public.running_sessions where user_id = p_user and status = 'finished';
  insert into public.user_achievements (user_id, achievement_id)
  select p_user, a.id from public.achievements a
  where (a.code = 'first_run' and exists (select 1 from public.running_sessions where user_id = p_user and status = 'finished' and distance_m >= 1000))
     or (a.code = 'run_10k' and exists (select 1 from public.running_sessions where user_id = p_user and status = 'finished' and distance_m >= 10000))
     or (a.code = 'run_half' and exists (select 1 from public.running_sessions where user_id = p_user and status = 'finished' and distance_m >= 21097))
     or (a.code = 'total_100k' and v_total >= 100000)
     or (a.code = 'total_500k' and v_total >= 500000)
     or (a.code = 'early_bird' and (select count(*) from public.running_sessions where user_id = p_user and status = 'finished'
          and distance_m >= 1000 and extract(hour from started_at at time zone 'Asia/Bangkok') < 6) >= 10)
     or (a.code = 'finisher' and exists (select 1 from public.race_results where user_id = p_user and completed and status = 'verified'))
  on conflict do nothing;
end;
$$;

create or replace function public.finish_session(p_session uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  s public.running_sessions;
  r public.registrations;
  e public.events;
  v_flags text[] := '{}';
  v_route uuid;
  v_missing int;
begin
  select * into s from public.running_sessions where id = p_session and user_id = auth.uid() for update;
  if not found then raise exception 'SESSION_NOT_FOUND'; end if;
  if s.status = 'finished' then return jsonb_build_object('id', s.id, 'already', true); end if;
  if s.status = 'abandoned' then raise exception 'SESSION_CLOSED'; end if;

  update public.running_sessions
    set status = 'finished',
        finished_at = coalesce((select max(recorded_at) from public.gps_tracks where session_id = p_session and is_valid), now())
    where id = p_session;
  s := public.recompute_session(p_session);

  if s.total_points > 0 and (s.total_points - s.valid_points)::numeric / s.total_points > 0.2 then
    v_flags := array_append(v_flags, 'low_quality');
  end if;
  if s.max_gap_seconds > 120 then v_flags := array_append(v_flags, 'gps_gap'); end if;
  if s.distance_m < 100 then v_flags := array_append(v_flags, 'too_short'); end if;

  if s.registration_id is not null then
    select * into r from public.registrations where id = s.registration_id;
    select * into e from public.events where id = r.event_id;
    if e.event_type = 'onsite' then
      select id into v_route from public.event_routes where distance_id = r.distance_id;
      if v_route is not null then
        insert into public.checkpoint_passes (session_id, checkpoint_id, passed_at)
          select p_session, c.id, min(g.recorded_at)
          from public.checkpoints c
          join public.gps_tracks g on g.session_id = p_session and g.is_valid
            and extensions.st_dwithin(g.point, c.point, c.radius_m)
          where c.route_id = v_route
          group by c.id
          on conflict do nothing;
        select count(*) into v_missing from public.checkpoints c
          where c.route_id = v_route
            and not exists (select 1 from public.checkpoint_passes cp where cp.session_id = p_session and cp.checkpoint_id = c.id);
        if v_missing > 0 then v_flags := array_append(v_flags, 'missed_checkpoint'); end if;
      end if;
    end if;
  end if;

  update public.running_sessions
    set flags = v_flags,
        path_simplified = (
          select extensions.st_simplify(extensions.st_makeline(point::extensions.geometry order by recorded_at), 0.00003)::extensions.geography
          from public.gps_tracks where session_id = p_session and is_valid
          having count(*) >= 2)
    where id = p_session;

  if s.registration_id is not null then
    perform public.recompute_result(s.registration_id);
  end if;
  perform public.award_achievements(s.user_id);

  select * into s from public.running_sessions where id = p_session;
  return jsonb_build_object('id', s.id, 'distance_m', s.distance_m, 'moving_seconds', s.moving_seconds, 'flags', s.flags);
end;
$$;

-- Route for display. Other people see a route with the first/last 200 m removed when the owner asks for it.
create or replace function public.get_session_route(p_session uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  s public.running_sessions;
  v_trim boolean;
  v_len double precision;
  v_path extensions.geography;
  v_cut double precision;
begin
  select * into s from public.running_sessions where id = p_session;
  if not found then return null; end if;
  if not (s.user_id = auth.uid() or public.can_view_session(p_session)) then raise exception 'FORBIDDEN'; end if;

  v_path := s.path_simplified;
  if v_path is null then
    select extensions.st_makeline(point::extensions.geometry order by recorded_at)::extensions.geography into v_path
      from public.gps_tracks where session_id = p_session and is_valid having count(*) >= 2;
  end if;
  if v_path is null then return null; end if;

  select trim_route into v_trim from public.user_profiles where user_id = s.user_id;
  if s.user_id <> coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000') and coalesce(v_trim, true) then
    v_len := extensions.st_length(v_path);
    if v_len <= 600 then return null; end if;
    v_cut := 200.0 / v_len;
    v_path := extensions.st_linesubstring(v_path::extensions.geometry, v_cut, 1 - v_cut)::extensions.geography;
  end if;
  return extensions.st_asgeojson(v_path)::jsonb;
end;
$$;

-- Per-km split times in seconds.
create or replace function public.get_session_splits(p_session uuid)
returns int[] language plpgsql stable security definer set search_path = public as $$
declare
  s public.running_sessions;
  v int[];
begin
  select * into s from public.running_sessions where id = p_session;
  if not found then return '{}'; end if;
  if not (s.user_id = auth.uid() or public.can_view_session(p_session)) then raise exception 'FORBIDDEN'; end if;
  with pts as (
    select recorded_at, point, lag(point) over w as pp, lag(recorded_at) over w as pt
    from public.gps_tracks where session_id = p_session and is_valid
    window w as (partition by segment order by recorded_at)
  ), steps as (
    select recorded_at,
           coalesce(extensions.st_distance(point, pp), 0) as d,
           coalesce(extract(epoch from recorded_at - pt), 0) as dt
    from pts
  ), cum as (
    select sum(d) over (order by recorded_at) as cd, sum(dt) over (order by recorded_at) as ct from steps
  ), marks as (
    select k, (select min(ct) from cum where cd >= k * 1000) as t
    from generate_series(1, greatest(floor(s.distance_m / 1000)::int, 0)) k
  )
  , diffs as (
    select k, round(t - coalesce(lag(t) over (order by k), 0))::int as sec from marks where t is not null
  )
  select coalesce(array_agg(sec order by k), '{}') into v from diffs;
  return v;
end;
$$;

-- ============ results & leaderboard ============
create or replace function public.verify_result(p_result uuid, p_status public.result_status, p_reason text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  rr public.race_results;
  e public.events;
begin
  select * into rr from public.race_results where id = p_result for update;
  if not found then raise exception 'NOT_FOUND'; end if;
  if not (public.is_event_staff(rr.event_id) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  if p_status = 'rejected' and coalesce(trim(p_reason), '') = '' then raise exception 'REASON_REQUIRED'; end if;
  update public.race_results
    set status = p_status, reject_reason = case when p_status = 'rejected' then p_reason end,
        verified_by = auth.uid(), verified_at = now(), updated_at = now()
    where id = p_result;
  select * into e from public.events where id = rr.event_id;
  perform public.log_audit('result.' || p_status::text, 'race_results', p_result::text, jsonb_build_object('reason', p_reason));
  perform public.notify(rr.user_id, 'result',
    case p_status when 'verified' then 'ผลของคุณผ่านการตรวจแล้ว' when 'rejected' then 'ผลของคุณไม่ผ่านการตรวจ' else 'ผลของคุณกลับไปรอตรวจ' end,
    e.name || coalesce(' · ' || p_reason, ''), '/events/' || e.id::text || '/leaderboard');
  if p_status = 'verified' then perform public.award_achievements(rr.user_id); end if;
end;
$$;

create or replace function public.age_group(p_birth date, p_at timestamptz)
returns text language sql immutable as $$
  select case
    when p_birth is null then 'ไม่ระบุ'
    when extract(year from age(p_at::date, p_birth)) < 18 then 'ต่ำกว่า 18'
    when extract(year from age(p_at::date, p_birth)) < 30 then '18–29'
    when extract(year from age(p_at::date, p_birth)) < 40 then '30–39'
    when extract(year from age(p_at::date, p_birth)) < 50 then '40–49'
    when extract(year from age(p_at::date, p_birth)) < 60 then '50–59'
    else '60+' end;
$$;

create or replace function public.get_leaderboard(p_event uuid, p_distance uuid default null, p_gender text default null, p_age_group text default null)
returns table (rank bigint, user_id uuid, display_name text, avatar_url text, gender text, age_group text,
               distance_label text, distance_m numeric, elapsed_seconds int, avg_pace_s numeric, status public.result_status)
language plpgsql stable security definer set search_path = public as $$
declare
  e public.events;
begin
  select * into e from public.events where id = p_event;
  if not found then return; end if;
  if not (public.event_is_visible(p_event) or public.is_event_staff(p_event) or public.is_admin()) then return; end if;

  return query
  with base as (
    select rr.user_id,
           case when p.show_on_leaderboard then p.display_name else 'นักวิ่งไม่ระบุชื่อ' end as display_name,
           case when p.show_on_leaderboard then p.avatar_url end as avatar_url,
           p.gender,
           public.age_group(p.birth_date, e.start_at) as age_group,
           d.label as distance_label,
           rr.distance_m, rr.elapsed_seconds, rr.avg_pace_s, rr.status, rr.completed
    from public.race_results rr
    join public.registrations r on r.id = rr.registration_id and r.status = 'registered'
    join public.event_distances d on d.id = r.distance_id
    join public.user_profiles p on p.user_id = rr.user_id
    where rr.event_id = p_event and rr.status = 'verified'
      and (p_distance is null or r.distance_id = p_distance)
      and (p_gender is null or p.gender = p_gender)
      and (p_age_group is null or public.age_group(p.birth_date, e.start_at) = p_age_group)
      and (e.competition_type = 'distance' or rr.completed)
  )
  select row_number() over (order by
           case when e.competition_type = 'distance' then -b.distance_m else b.elapsed_seconds end asc,
           b.elapsed_seconds asc) as rank,
         b.user_id, b.display_name, b.avatar_url, b.gender, b.age_group, b.distance_label,
         b.distance_m, b.elapsed_seconds, b.avg_pace_s, b.status
  from base b
  order by rank
  limit 1000;
end;
$$;

-- ============ dashboards ============
create or replace function public.admin_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'users', (select count(*) from public.users),
    'runners', (select count(*) from public.users where role = 'runner'),
    'organizers', (select count(*) from public.organizers where status = 'approved'),
    'organizers_pending', (select count(*) from public.organizers where status = 'pending'),
    'events', (select count(*) from public.events),
    'events_active', (select count(*) from public.events where status in ('published', 'registration_closed', 'ongoing')),
    'events_pending', (select count(*) from public.events where status = 'pending_approval'),
    'registrations', (select count(*) from public.registrations where status = 'registered'),
    'sessions', (select count(*) from public.running_sessions where status = 'finished'),
    'sessions_7d', (select count(*) from public.running_sessions where status = 'finished' and started_at > now() - interval '7 days'),
    'results_pending', (select count(*) from public.race_results where status = 'pending')
  );
end;
$$;

create or replace function public.organizer_stats(p_org uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_org_member(p_org) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  return jsonb_build_object(
    'events', (select count(*) from public.events where organizer_id = p_org),
    'events_open', (select count(*) from public.events where organizer_id = p_org and status in ('published', 'registration_closed', 'ongoing')),
    'events_draft', (select count(*) from public.events where organizer_id = p_org and status = 'draft'),
    'events_pending', (select count(*) from public.events where organizer_id = p_org and status = 'pending_approval'),
    'registrations', (select count(*) from public.registrations r join public.events e on e.id = r.event_id
                        where e.organizer_id = p_org and r.status = 'registered'),
    'participants', (select count(distinct r.user_id) from public.registrations r join public.events e on e.id = r.event_id
                        where e.organizer_id = p_org and r.status = 'registered'
                          and exists (select 1 from public.running_sessions s where s.registration_id = r.id and s.status = 'finished')),
    'finishers', (select count(*) from public.race_results rr join public.events e on e.id = rr.event_id
                        where e.organizer_id = p_org and rr.completed and rr.status = 'verified'),
    'flagged', (select count(*) from public.race_results rr join public.events e on e.id = rr.event_id
                        where e.organizer_id = p_org and rr.status = 'pending')
  );
end;
$$;

create or replace function public.event_live_status(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_event_staff(p_event) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  return (
    select jsonb_build_object(
      'registered', count(*),
      'not_started', count(*) filter (where not exists (select 1 from public.running_sessions s where s.registration_id = r.id)),
      'running', count(*) filter (where exists (select 1 from public.running_sessions s where s.registration_id = r.id and s.status in ('active', 'paused'))),
      'finished', count(*) filter (where exists (select 1 from public.race_results rr where rr.registration_id = r.id and rr.completed)),
      'in_progress', count(*) filter (where exists (select 1 from public.running_sessions s where s.registration_id = r.id)
                                     and not exists (select 1 from public.race_results rr where rr.registration_id = r.id and rr.completed)
                                     and not exists (select 1 from public.running_sessions s where s.registration_id = r.id and s.status in ('active', 'paused'))))
    from public.registrations r where r.event_id = p_event and r.status = 'registered'
  );
end;
$$;

create or replace function public.runner_stats()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_week_start timestamptz := date_trunc('week', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok';
begin
  if v_uid is null then raise exception 'AUTH_REQUIRED'; end if;
  return (
    select jsonb_build_object(
      'events', (select count(*) from public.registrations where user_id = v_uid and status = 'registered'),
      'sessions', count(*),
      'distance_m', coalesce(sum(distance_m), 0),
      'moving_seconds', coalesce(sum(moving_seconds), 0),
      'week_distance_m', coalesce(sum(distance_m) filter (where started_at >= v_week_start), 0),
      'prev4_week_avg_m', coalesce(sum(distance_m) filter (where started_at >= v_week_start - interval '28 days' and started_at < v_week_start), 0) / 4,
      'week_days', (select coalesce(jsonb_agg(coalesce(x.m, 0) order by g.d), '[]'::jsonb)
                    from generate_series(0, 6) g(d)
                    left join (select extract(isodow from started_at at time zone 'Asia/Bangkok')::int - 1 as d, sum(distance_m) as m
                               from public.running_sessions where user_id = v_uid and status = 'finished' and started_at >= v_week_start
                               group by 1) x on x.d = g.d)
    )
    from public.running_sessions where user_id = v_uid and status = 'finished'
  );
end;
$$;

-- ============ social ============
create or replace function public.can_view_session(p_session uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.running_sessions s
    left join public.registrations r on r.id = s.registration_id
    left join public.user_profiles p on p.user_id = s.user_id
    where s.id = p_session and (
      s.user_id = auth.uid()
      or (r.event_id is not null and public.is_event_staff(r.event_id))
      or public.is_admin()
      or (s.group_id is not null and public.is_group_member(s.group_id))
      or (s.status = 'finished' and coalesce(p.is_public, true))
      or (s.status = 'finished' and public.is_friend(auth.uid(), s.user_id))
    )
  );
$$;

create or replace function public.on_follow_created()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_name text;
  v_username text;
begin
  select display_name, username into v_name, v_username from public.user_profiles where user_id = new.follower_id;
  perform public.notify(new.followee_id, 'follow', coalesce(v_name, 'มีคน') || ' เริ่มติดตามคุณ',
    case when exists (select 1 from public.follows where follower_id = new.followee_id and followee_id = new.follower_id)
      then 'ตอนนี้คุณเป็นเพื่อนกันแล้ว ชวนวิ่งได้' else 'แตะเพื่อติดตามกลับ' end,
    case when v_username is not null then '/u/' || v_username else '/app/friends' end,
    jsonb_build_object('user_id', new.follower_id));
  return new;
end;
$$;
create trigger follows_notify after insert on public.follows for each row execute function public.on_follow_created();

create or replace function public.guard_follow()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not coalesce((select allow_follow from public.user_profiles where user_id = new.followee_id), true) then
    raise exception 'FOLLOW_NOT_ALLOWED';
  end if;
  return new;
end;
$$;
create trigger follows_guard before insert on public.follows for each row execute function public.guard_follow();

create or replace function public.gen_group_code()
returns text language plpgsql volatile as $$
declare
  v_chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..4 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * length(v_chars))::int, 1);
    end loop;
    exit when not exists (select 1 from public.group_runs where code = v_code);
  end loop;
  return v_code;
end;
$$;

create or replace function public.create_group_run(p_name text, p_start_at timestamptz, p_mode public.group_mode, p_target_m int, p_meeting_point text)
returns public.group_runs language plpgsql security definer set search_path = public as $$
declare
  g public.group_runs;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  if p_start_at < now() - interval '1 hour' then raise exception 'START_IN_PAST'; end if;
  insert into public.group_runs (owner_id, name, code, start_at, mode, target_m, meeting_point)
    values (auth.uid(), trim(p_name), public.gen_group_code(), p_start_at, p_mode, p_target_m, nullif(trim(coalesce(p_meeting_point, '')), ''))
    returning * into g;
  insert into public.group_run_members (group_id, user_id) values (g.id, auth.uid());
  return g;
end;
$$;

create or replace function public.find_group_by_code(p_code text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object('id', g.id, 'name', g.name, 'start_at', g.start_at, 'mode', g.mode, 'target_m', g.target_m,
    'meeting_point', g.meeting_point, 'owner_name', p.display_name,
    'members', (select count(*) from public.group_run_members m where m.group_id = g.id))
  from public.group_runs g join public.user_profiles p on p.user_id = g.owner_id
  where g.code = upper(trim(p_code));
$$;

create or replace function public.join_group_run(p_code text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  g public.group_runs;
  v_name text;
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED'; end if;
  select * into g from public.group_runs where code = upper(trim(p_code));
  if not found then raise exception 'GROUP_NOT_FOUND'; end if;
  insert into public.group_run_members (group_id, user_id) values (g.id, auth.uid()) on conflict do nothing;
  if found and g.owner_id <> auth.uid() then
    select display_name into v_name from public.user_profiles where user_id = auth.uid();
    perform public.notify(g.owner_id, 'invite', coalesce(v_name, 'มีคน') || ' เข้าร่วมกลุ่มของคุณ', g.name, '/app/groups/' || g.id::text);
  end if;
  return g.id;
end;
$$;

create or replace function public.group_summary(p_group uuid)
returns table (user_id uuid, display_name text, avatar_url text, session_id uuid, distance_m numeric, moving_seconds int, finished boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.is_group_member(p_group) or public.is_admin()) then raise exception 'FORBIDDEN'; end if;
  return query
  select m.user_id, p.display_name, p.avatar_url, s.id, coalesce(s.distance_m, 0), coalesce(s.moving_seconds, 0), s.id is not null
  from public.group_run_members m
  join public.user_profiles p on p.user_id = m.user_id
  left join lateral (
    select rs.id, rs.distance_m, rs.moving_seconds from public.running_sessions rs
    where rs.group_id = p_group and rs.user_id = m.user_id and rs.status = 'finished'
    order by rs.distance_m desc limit 1
  ) s on true;
end;
$$;

create or replace function public.on_invite_created()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  a public.run_appointments;
  v_name text;
begin
  select * into a from public.run_appointments where id = new.appointment_id;
  select display_name into v_name from public.user_profiles where user_id = a.owner_id;
  perform public.notify(new.user_id, 'invite', coalesce(v_name, 'เพื่อน') || ' ชวนคุณวิ่ง',
    a.title || ' · ' || to_char(a.start_at at time zone 'Asia/Bangkok', 'DD/MM HH24:MI') || coalesce(' · ' || a.location, ''),
    '/app/calendar', jsonb_build_object('appointment_id', a.id));
  return new;
end;
$$;
create trigger appointment_invites_notify after insert on public.appointment_invites for each row execute function public.on_invite_created();

create or replace function public.guard_invite()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_owner uuid;
begin
  select owner_id into v_owner from public.run_appointments where id = new.appointment_id;
  if tg_op = 'INSERT' and not public.is_friend(v_owner, new.user_id) then
    raise exception 'NOT_FRIENDS';
  end if;
  if tg_op = 'UPDATE' and (new.appointment_id <> old.appointment_id or new.user_id <> old.user_id) then
    raise exception 'FORBIDDEN';
  end if;
  return new;
end;
$$;
create trigger appointment_invites_guard before insert or update on public.appointment_invites for each row execute function public.guard_invite();

-- ============ reminders (pg_cron, every 5 minutes) ============
create or replace function public.send_reminders()
returns int language plpgsql security definer set search_path = public as $$
declare
  n int := 0;
  a record;
  u record;
begin
  for a in select * from public.run_appointments where not reminded_24h and start_at between now() + interval '23 hours' and now() + interval '24 hours' loop
    for u in select a.owner_id as user_id union select user_id from public.appointment_invites where appointment_id = a.id and status <> 'declined' loop
      perform public.notify(u.user_id, 'appointment', 'พรุ่งนี้มีนัดวิ่ง', a.title || ' · ' || to_char(a.start_at at time zone 'Asia/Bangkok', 'HH24:MI') || coalesce(' · ' || a.location, ''), '/app/calendar');
      n := n + 1;
    end loop;
    update public.run_appointments set reminded_24h = true where id = a.id;
  end loop;
  for a in select * from public.run_appointments where not reminded_30m and start_at between now() and now() + interval '30 minutes' loop
    for u in select a.owner_id as user_id union select user_id from public.appointment_invites where appointment_id = a.id and status <> 'declined' loop
      perform public.notify(u.user_id, 'appointment', 'อีกไม่ถึง 30 นาทีถึงเวลานัดวิ่ง', a.title || coalesce(' · ' || a.location, ''), '/app/calendar');
      n := n + 1;
    end loop;
    update public.run_appointments set reminded_30m = true, reminded_24h = true where id = a.id;
  end loop;
  for a in select * from public.group_runs where not reminded_24h and start_at between now() + interval '23 hours' and now() + interval '24 hours' loop
    for u in select user_id from public.group_run_members where group_id = a.id loop
      perform public.notify(u.user_id, 'appointment', 'พรุ่งนี้วิ่งกลุ่ม', a.name || ' · ' || to_char(a.start_at at time zone 'Asia/Bangkok', 'HH24:MI') || coalesce(' · ' || a.meeting_point, ''), '/app/groups/' || a.id::text);
      n := n + 1;
    end loop;
    update public.group_runs set reminded_24h = true where id = a.id;
  end loop;
  for a in select * from public.group_runs where not reminded_30m and start_at between now() and now() + interval '30 minutes' loop
    for u in select user_id from public.group_run_members where group_id = a.id loop
      perform public.notify(u.user_id, 'appointment', 'อีกไม่ถึง 30 นาทีถึงเวลาวิ่งกลุ่ม', a.name || coalesce(' · ' || a.meeting_point, ''), '/app/groups/' || a.id::text);
      n := n + 1;
    end loop;
    update public.group_runs set reminded_30m = true, reminded_24h = true where id = a.id;
  end loop;
  -- Events closing within 24 hours where the runner has not finished yet.
  for a in
    select r.id as reg_id, r.user_id, e.id as event_id, e.name, e.end_at, d.distance_m as target, coalesce(rr.distance_m, 0) as done
    from public.registrations r
    join public.events e on e.id = r.event_id
    join public.event_distances d on d.id = r.distance_id
    left join public.race_results rr on rr.registration_id = r.id
    where r.status = 'registered' and e.status in ('published', 'registration_closed', 'ongoing')
      and e.end_at between now() and now() + interval '24 hours'
      and not coalesce(rr.completed, false)
      and not exists (select 1 from public.notifications nn where nn.user_id = r.user_id and nn.type = 'due' and nn.data ->> 'registration_id' = r.id::text)
  loop
    perform public.notify(a.user_id, 'due', 'ใกล้ปิดส่งผล: ' || a.name,
      'เหลือไม่ถึง 24 ชม. ยังขาด ' || to_char(greatest(a.target - a.done, 0) / 1000.0, 'FM990.0') || ' กม.',
      '/app/run?registration=' || a.reg_id::text, jsonb_build_object('registration_id', a.reg_id));
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- Internal functions are not callable from the API.
revoke execute on function public.notify(uuid, public.notif_type, text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.log_audit(text, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.recompute_session(uuid) from public, anon, authenticated;
revoke execute on function public.recompute_result(uuid) from public, anon, authenticated;
revoke execute on function public.award_achievements(uuid) from public, anon, authenticated;
revoke execute on function public.send_reminders() from public, anon, authenticated;
revoke execute on function public.handle_new_user() from public, anon, authenticated;
