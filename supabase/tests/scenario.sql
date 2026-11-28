-- End-to-end scenario test. Run against a fresh database with tests/supabase_shim.sql + all migrations applied.
-- Every check raises an exception on failure; the script ends by printing ALL TESTS PASSED.
\set ON_ERROR_STOP 1

-- Users (signing up creates users/profiles/prefs through the trigger)
insert into auth.users (id, email, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', 'admin@test.local', '{"display_name":"Admin"}'),
  ('00000000-0000-0000-0000-0000000000b1', 'org1@test.local', '{"display_name":"Org One"}'),
  ('00000000-0000-0000-0000-0000000000b2', 'org2@test.local', '{"display_name":"Org Two"}'),
  ('00000000-0000-0000-0000-0000000000c1', 'runner1@test.local', '{"display_name":"Runner One"}'),
  ('00000000-0000-0000-0000-0000000000c2', 'runner2@test.local', '{"display_name":"Runner Two"}');
do $$ begin
  if (select count(*) from public.user_profiles) <> 5 then raise exception 'profiles not created'; end if;
  if (select count(*) from public.notification_prefs) <> 5 then raise exception 'prefs not created'; end if;
end $$;
-- Bootstrap admin from the SQL editor (no auth.uid())
update public.users set role = 'admin' where email = 'admin@test.local';

-- Runner cannot make themselves admin
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  begin
    update public.users set role = 'admin' where id = auth.uid();
    if exists (select 1 from public.users where id = auth.uid() and role = 'admin') then raise exception 'ESCALATION'; end if;
  exception when others then
    if sqlerrm = 'ESCALATION' then raise; end if;
  end;
end $$;
update public.user_profiles set username = 'runner_one', gender = 'male', birth_date = '1990-05-01', weight_kg = 68 where user_id = auth.uid();
reset role;

-- Organizers apply
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select public.apply_organizer('Run Bangkok Club', 'run-bkk', 'ชมรมวิ่ง', 'org1@test.local') as org1 \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
select public.apply_organizer('Isan Runners', 'isan-runners', null, null) as org2 \gset
reset role;

-- Pending org cannot create events
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin
  begin
    insert into public.events (organizer_id, name, code, event_type, competition_type, start_at, end_at, reg_start_at, reg_end_at)
      values ((select id from public.organizers where slug = 'run-bkk'), 'Too early', 'EARLY', 'virtual', 'race', now(), now() + interval '1 day', now(), now() + interval '1 day');
    raise exception 'PENDING_ORG_CREATED_EVENT';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Admin approves both
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
select public.review_organizer(:'org1', 'approved');
select public.review_organizer(:'org2', 'approved');
reset role;

-- Org1 creates a race (1 km virtual) and a distance challenge
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
insert into public.events (organizer_id, name, code, event_type, competition_type, start_at, end_at, reg_start_at, reg_end_at, max_participants)
  values (:'org1', 'Test Virtual 1K', 'TV1K', 'virtual', 'race', now() - interval '1 hour', now() + interval '1 day', now() - interval '1 hour', now() + interval '1 day', 2)
  returning id as ev1 \gset
insert into public.event_distances (event_id, label, distance_m) values (:'ev1', '1 กม.', 1000) returning id as d1 \gset
insert into public.events (organizer_id, name, code, event_type, competition_type, start_at, end_at, reg_start_at, reg_end_at)
  values (:'org1', 'Onsite 1K', 'ON1K', 'onsite', 'race', now() - interval '1 hour', now() + interval '1 day', now() - interval '1 hour', now() + interval '1 day')
  returning id as ev2 \gset
insert into public.event_distances (event_id, label, distance_m) values (:'ev2', '1 กม.', 1000) returning id as d2 \gset

-- Organizer cannot publish directly
do $$ begin
  begin
    perform public.set_event_status((select id from public.events where code = 'TV1K'), 'published');
    raise exception 'ORG_PUBLISHED_DIRECTLY';
  exception when others then
    if sqlerrm <> 'INVALID_TRANSITION' then raise; end if;
  end;
end $$;
-- Nor flip status by plain UPDATE
do $$ begin
  begin
    update public.events set status = 'published' where code = 'TV1K';
    raise exception 'STATUS_UPDATE_ALLOWED';
  exception when others then
    if sqlerrm <> 'USE_SET_EVENT_STATUS' then raise; end if;
  end;
end $$;
select public.set_event_status(:'ev1', 'pending_approval');
-- Onsite event without route cannot be submitted
do $$ begin
  begin
    perform public.set_event_status((select id from public.events where code = 'ON1K'), 'pending_approval');
    raise exception 'ONSITE_WITHOUT_ROUTE';
  exception when others then
    if sqlerrm <> 'ROUTE_MISSING' then raise; end if;
  end;
end $$;
select public.save_event_route(:'d2',
  '{"type":"LineString","coordinates":[[100.5410,13.7300],[100.5410,13.7400]]}'::jsonb,
  '[{"name":"CP1","lat":13.7345,"lng":100.5410,"radius_m":30}]'::jsonb);
select public.set_event_status(:'ev2', 'pending_approval');
reset role;

-- Org2 cannot see Org1's drafts or registrations
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  if exists (select 1 from public.events where code in ('TV1K', 'ON1K')) then raise exception 'CROSS_ORG_EVENT_LEAK'; end if;
end $$;
reset role;

-- Admin rejection needs a reason; approval publishes
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  begin
    perform public.set_event_status((select id from public.events where code = 'TV1K'), 'draft');
    raise exception 'REJECT_WITHOUT_REASON';
  exception when others then
    if sqlerrm <> 'REASON_REQUIRED' then raise; end if;
  end;
end $$;
select public.set_event_status(:'ev1', 'published');
select public.set_event_status(:'ev2', 'published');
reset role;
select public.refresh_event_statuses();
do $$ begin
  if (select status from public.events where code = 'TV1K') <> 'ongoing' then raise exception 'AUTO_STATUS_FAILED'; end if;
end $$;

-- Runners register
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  begin
    perform public.register_for_event((select id from public.events where code = 'TV1K'), (select d.id from public.event_distances d join public.events e on e.id = d.event_id where e.code = 'TV1K'), null, false);
    raise exception 'NO_CONSENT_ALLOWED';
  exception when others then
    if sqlerrm <> 'CONSENT_REQUIRED' then raise; end if;
  end;
end $$;
select (public.register_for_event(:'ev1', :'d1', 'TON', true)).id as reg1 \gset
select (public.register_for_event(:'ev2', :'d2', null, true)).id as reg1b \gset
do $$ begin
  if (select reg_no from public.registrations where id = (select id from public.registrations where user_id = auth.uid() and event_id = (select id from public.events where code = 'TV1K'))) <> 'TV1K-00001' then
    raise exception 'BAD_REG_NO';
  end if;
  begin
    perform public.register_for_event((select id from public.events where code = 'TV1K'), (select d.id from public.event_distances d join public.events e on e.id = d.event_id where e.code = 'TV1K'), null, true);
    raise exception 'DUPLICATE_REGISTRATION';
  exception when others then
    if sqlerrm <> 'ALREADY_REGISTERED' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
select (public.register_for_event(:'ev1', :'d1', null, true)).id as reg2 \gset
do $$ begin
  if exists (select 1 from public.registrations where user_id <> auth.uid()) then raise exception 'REGISTRATION_LEAK'; end if;
end $$;
reset role;

-- Capacity: third runner is refused (max 2)
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000c3', 'runner3@test.local');
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c3', false);
do $$ begin
  begin
    perform public.register_for_event((select id from public.events where code = 'TV1K'), (select d.id from public.event_distances d join public.events e on e.id = d.event_id where e.code = 'TV1K'), null, true);
    raise exception 'OVER_CAPACITY';
  exception when others then
    if sqlerrm <> 'EVENT_FULL' then raise; end if;
  end;
end $$;
reset role;

-- Runner 1 runs 1.2 km. Points every 4 s, ~12 m apart (3 m/s), plus junk points.
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select public.start_session(:'reg1', null, 'test') as s1 \gset
reset role;
update public.running_sessions set started_at = now() - interval '10 minutes' where id = :'s1';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select public.ingest_gps_batch(:'s1', (
  select jsonb_agg(jsonb_build_object('seq', i, 't', extract(epoch from now() - interval '9 minutes' + (i * 4) * interval '1 second') * 1000,
                                      'lat', 13.7300 + i * 0.000108, 'lng', 100.5410, 'acc', 8, 'seg', 1) order by i)
  from generate_series(1, 50) i));
-- Same batch again (retry after reconnect) must not double count
select public.ingest_gps_batch(:'s1', (
  select jsonb_agg(jsonb_build_object('seq', i, 't', extract(epoch from now() - interval '9 minutes' + (i * 4) * interval '1 second') * 1000,
                                      'lat', 13.7300 + i * 0.000108, 'lng', 100.5410, 'acc', 8, 'seg', 1) order by i)
  from generate_series(1, 50) i)) as r \gset
select public.ingest_gps_batch(:'s1', (
  select jsonb_agg(p order by (p->>'seq')::int) from (
    select jsonb_build_object('seq', i, 't', extract(epoch from now() - interval '9 minutes' + (i * 4) * interval '1 second') * 1000,
                              'lat', 13.7300 + i * 0.000108, 'lng', 100.5410, 'acc', 8, 'seg', 1) p
    from generate_series(51, 100) i
    union all select jsonb_build_object('seq', 101, 't', extract(epoch from now() - interval '9 minutes' + 401 * interval '1 second') * 1000, 'lat', 13.80, 'lng', 100.60, 'acc', 5, 'seg', 1)
    union all select jsonb_build_object('seq', 102, 't', extract(epoch from now() - interval '9 minutes' + 402 * interval '1 second') * 1000, 'lat', 13.7408, 'lng', 100.5410, 'acc', 120, 'seg', 1)
    union all select jsonb_build_object('seq', 103, 't', extract(epoch from now() + interval '1 hour') * 1000, 'lat', 13.7408, 'lng', 100.5410, 'acc', 5, 'seg', 1)
  ) x));
do $$
declare s public.running_sessions;
begin
  select * into s from public.running_sessions where user_id = auth.uid() and status = 'active';
  if s.total_points <> 103 then raise exception 'POINT_COUNT %', s.total_points; end if;
  if s.valid_points <> 100 then raise exception 'VALID_COUNT %', s.valid_points; end if;
  if s.distance_m not between 1170 and 1195 then raise exception 'DISTANCE %', s.distance_m; end if;
  if (select string_agg(reject_reason, ',' order by client_seq) from public.gps_tracks where session_id = s.id and not is_valid) <> 'speed,accuracy,future' then
    raise exception 'REJECT_REASONS %', (select string_agg(reject_reason, ',' order by client_seq) from public.gps_tracks where session_id = s.id and not is_valid);
  end if;
end $$;
select public.finish_session(:'s1');
do $$
declare rr public.race_results;
begin
  select * into rr from public.race_results where user_id = auth.uid();
  if not rr.completed then raise exception 'NOT_COMPLETED'; end if;
  if rr.status <> 'verified' then raise exception 'CLEAN_RUN_NOT_AUTO_VERIFIED (flags %)', rr.flags; end if;
  if array_length(public.get_session_splits(rr.best_session_id), 1) <> 1 then raise exception 'SPLITS'; end if;
  if not exists (select 1 from public.notifications where user_id = auth.uid() and type = 'goal') then raise exception 'NO_GOAL_NOTIFICATION'; end if;
  if not exists (select 1 from public.user_achievements where user_id = auth.uid()) then raise exception 'NO_ACHIEVEMENT'; end if;
end $$;
-- Runner cannot verify their own result
do $$ begin
  begin
    perform public.verify_result((select id from public.race_results where user_id = auth.uid()), 'verified');
    raise exception 'SELF_VERIFY';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;
end $$;
reset role;

-- Organizer sees names of their own participants even if profiles are private; not others
update public.user_profiles set is_public = false where user_id = '00000000-0000-0000-0000-0000000000c2';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin
  if not exists (select 1 from public.user_profiles where user_id = '00000000-0000-0000-0000-0000000000c2') then raise exception 'ORG_CANNOT_SEE_PARTICIPANT'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  if exists (select 1 from public.user_profiles where user_id = '00000000-0000-0000-0000-0000000000c2') then raise exception 'PRIVATE_PROFILE_LEAK'; end if;
end $$;
reset role;
-- Deleting a distance that has registrations is refused
do $$ begin
  begin
    delete from public.event_distances where id = (select distance_id from public.registrations limit 1);
    raise exception 'DISTANCE_DELETE_CASCADED';
  exception when foreign_key_violation then null;
  end;
end $$;

-- Org2 cannot verify Org1 results; Org1 can
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  if exists (select 1 from public.registrations) then raise exception 'CROSS_ORG_REGISTRATION_LEAK'; end if;
  if exists (select 1 from public.gps_tracks) then raise exception 'CROSS_ORG_GPS_LEAK'; end if;
  begin
    perform public.verify_result((select id from public.race_results limit 1), 'rejected', 'x');
    raise exception 'CROSS_ORG_VERIFY';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select public.verify_result((select id from public.race_results where registration_id = :'reg1'), 'rejected', 'ทดสอบ');
reset role;
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$ begin
  if exists (select 1 from public.get_leaderboard((select id from public.events where code = 'TV1K'))) then raise exception 'REJECTED_ON_LEADERBOARD'; end if;
end $$;
reset role;
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
select public.verify_result((select id from public.race_results where registration_id = :'reg1'), 'verified');
reset role;

-- Public (anon) leaderboard shows the verified runner
set role anon;
select set_config('request.jwt.claim.sub', '', false);
do $$
declare v record;
begin
  select * into v from public.get_leaderboard((select id from public.events where code = 'TV1K'));
  if v.rank <> 1 or v.display_name <> 'Runner One' or v.age_group <> '30–39' then raise exception 'LEADERBOARD %', v; end if;
  if exists (select 1 from public.gps_tracks) then raise exception 'ANON_GPS_LEAK'; end if;
end $$;
reset role;

-- Onsite: run that misses the checkpoint is flagged
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select public.start_session(:'reg1b', null, 'test') as s2 \gset
reset role;
update public.running_sessions set started_at = now() - interval '10 minutes' where id = :'s2';
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
select public.ingest_gps_batch(:'s2', (
  select jsonb_agg(jsonb_build_object('seq', i, 't', extract(epoch from now() - interval '9 minutes' + (i * 4) * interval '1 second') * 1000,
                                      'lat', 13.7300 + i * 0.000108, 'lng', 100.5440, 'acc', 8, 'seg', 1) order by i)
  from generate_series(1, 100) i));
select public.finish_session(:'s2');
do $$ begin
  if not exists (select 1 from public.running_sessions s join public.registrations r on r.id = s.registration_id
                 join public.events e on e.id = r.event_id
                 where e.code = 'ON1K' and s.user_id = auth.uid() and 'missed_checkpoint' = any (s.flags)) then
    raise exception 'CHECKPOINT_NOT_FLAGGED';
  end if;
end $$;
reset role;

-- Social: follow -> notification; friends; appointment invite; groups
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
insert into public.follows (follower_id, followee_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000c1');
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  if not exists (select 1 from public.notifications where type = 'follow') then raise exception 'NO_FOLLOW_NOTIFICATION'; end if;
end $$;
insert into public.run_appointments (owner_id, title, start_at, target_m, location) values (auth.uid(), 'วิ่งเช้า', now() + interval '23 hours 30 minutes', 5000, 'สวนลุม') returning id as appt \gset
-- Not friends yet: invite refused
do $$ begin
  begin
    insert into public.appointment_invites (appointment_id, user_id) values ((select id from public.run_appointments limit 1), '00000000-0000-0000-0000-0000000000c2');
    raise exception 'INVITE_NON_FRIEND';
  exception when others then
    if sqlerrm <> 'NOT_FRIENDS' then raise; end if;
  end;
end $$;
insert into public.follows (follower_id, followee_id) values (auth.uid(), '00000000-0000-0000-0000-0000000000c2');
insert into public.appointment_invites (appointment_id, user_id) values (:'appt', '00000000-0000-0000-0000-0000000000c2');
select (public.create_group_run('วิ่งกลุ่มทดสอบ', now() + interval '1 day', 'same_place', 5000, 'ประตู 1')).code as gcode \gset
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c2', false);
do $$ begin
  if not exists (select 1 from public.notifications where type = 'invite') then raise exception 'NO_INVITE_NOTIFICATION'; end if;
  if exists (select 1 from public.group_runs) then raise exception 'GROUP_VISIBLE_BEFORE_JOIN'; end if;
end $$;
select public.join_group_run(:'gcode') as gid \gset
do $$ begin
  if (select count(*) from public.group_summary((select id from public.group_runs limit 1))) <> 2 then raise exception 'GROUP_SUMMARY'; end if;
end $$;
reset role;
select public.send_reminders() as reminders \gset
do $$ begin
  if (select count(*) from public.notifications where type = 'appointment') < 2 then raise exception 'NO_REMINDERS'; end if;
end $$;

-- Dashboards
set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', false);
do $$ begin
  if (public.admin_stats() ->> 'users')::int <> 6 then raise exception 'ADMIN_STATS'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b1', false);
do $$ begin
  if (public.organizer_stats((select id from public.organizers where slug = 'run-bkk')) ->> 'finishers')::int <> 1 then raise exception 'ORG_STATS'; end if;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000b2', false);
do $$ begin
  begin
    perform public.organizer_stats((select id from public.organizers where slug = 'run-bkk'));
    raise exception 'CROSS_ORG_STATS';
  exception when others then
    if sqlerrm <> 'FORBIDDEN' then raise; end if;
  end;
end $$;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000c1', false);
do $$ begin
  if (public.runner_stats() ->> 'sessions')::int <> 2 then raise exception 'RUNNER_STATS %', public.runner_stats(); end if;
end $$;
reset role;

select 'ALL TESTS PASSED' as result;
