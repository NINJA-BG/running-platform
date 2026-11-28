-- Running Event Management Platform: schema
-- Run in order. Requires Supabase (auth schema) with PostGIS available.

create extension if not exists postgis with schema extensions;
create extension if not exists pgcrypto with schema extensions;

-- ---------- enums ----------
create type public.user_role as enum ('runner', 'admin');
create type public.account_status as enum ('active', 'suspended');
create type public.org_status as enum ('pending', 'approved', 'suspended');
create type public.member_role as enum ('owner', 'staff');
create type public.event_type as enum ('onsite', 'virtual');
create type public.competition_type as enum ('distance', 'race');
create type public.event_status as enum ('draft', 'pending_approval', 'published', 'registration_closed', 'ongoing', 'completed', 'archived');
create type public.registration_status as enum ('registered', 'cancelled');
create type public.session_status as enum ('active', 'paused', 'finished', 'abandoned');
create type public.result_status as enum ('pending', 'verified', 'rejected');
create type public.notif_type as enum ('event_open', 'due', 'invite', 'appointment', 'follow', 'goal', 'result', 'system');
create type public.group_mode as enum ('same_place', 'anywhere');
create type public.visibility as enum ('friends', 'public');
create type public.invite_status as enum ('invited', 'accepted', 'declined');
create type public.consent_type as enum ('terms', 'location', 'leaderboard');

-- ---------- users ----------
create table public.users (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  role public.user_role not null default 'runner',
  status public.account_status not null default 'active',
  created_at timestamptz not null default now()
);

create table public.user_profiles (
  user_id uuid primary key references public.users (id) on delete cascade,
  username text unique check (username ~ '^[a-z0-9_.]{3,30}$'),
  display_name text not null default 'นักวิ่ง' check (char_length(display_name) between 1 and 80),
  gender text check (gender in ('male', 'female', 'other')),
  birth_date date check (birth_date > '1900-01-01' and birth_date < now()::date),
  avatar_url text,
  bio text check (char_length(bio) <= 300),
  city text check (char_length(city) <= 80),
  weight_kg numeric(5,1) check (weight_kg between 25 and 250),
  height_cm numeric(5,1) check (height_cm between 90 and 250),
  is_public boolean not null default true,
  show_on_leaderboard boolean not null default true,
  trim_route boolean not null default true,
  allow_follow boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.notification_prefs (
  user_id uuid primary key references public.users (id) on delete cascade,
  event_open boolean not null default true,
  due boolean not null default true,
  invite boolean not null default true,
  appointment boolean not null default true,
  follow boolean not null default true,
  goal boolean not null default true,
  result boolean not null default true,
  km_split boolean not null default true,
  vibrate boolean not null default true,
  quiet_hours boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  consent_type public.consent_type not null,
  version text not null default '1.0',
  granted_at timestamptz not null default now(),
  revoked_at timestamptz
);
create index consents_user_idx on public.consents (user_id, consent_type);

-- ---------- organizers ----------
create table public.organizers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,60}$'),
  description text,
  contact_email text,
  status public.org_status not null default 'pending',
  reject_reason text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.organizer_members (
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  member_role public.member_role not null default 'staff',
  created_at timestamptz not null default now(),
  primary key (organizer_id, user_id)
);
create index organizer_members_user_idx on public.organizer_members (user_id);

-- ---------- events ----------
create table public.event_categories (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  sort int not null default 0
);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  organizer_id uuid not null references public.organizers (id) on delete cascade,
  category_id uuid references public.event_categories (id) on delete set null,
  name text not null check (char_length(name) between 3 and 160),
  code text not null unique check (code ~ '^[A-Z0-9]{3,8}$'),
  description text,
  banner_url text,
  event_type public.event_type not null,
  competition_type public.competition_type not null,
  status public.event_status not null default 'draft',
  start_at timestamptz not null,
  end_at timestamptz not null,
  reg_start_at timestamptz not null,
  reg_end_at timestamptz not null,
  location_name text,
  location extensions.geography(Point, 4326),
  max_participants int check (max_participants is null or max_participants > 0),
  rules text,
  reject_reason text,
  created_by uuid references public.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_at > start_at),
  check (reg_end_at > reg_start_at),
  check (reg_start_at <= end_at)
);
create index events_status_start_idx on public.events (status, start_at);
create index events_org_idx on public.events (organizer_id);

create table public.event_distances (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  distance_m int not null check (distance_m between 100 and 1000000),
  max_participants int check (max_participants is null or max_participants > 0),
  cutoff_seconds int check (cutoff_seconds is null or cutoff_seconds > 0),
  sort int not null default 0
);
create index event_distances_event_idx on public.event_distances (event_id);

create table public.event_routes (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  distance_id uuid not null unique references public.event_distances (id) on delete cascade,
  path extensions.geography(LineString, 4326) not null,
  updated_at timestamptz not null default now()
);
create index event_routes_path_idx on public.event_routes using gist (path);

create table public.checkpoints (
  id uuid primary key default gen_random_uuid(),
  route_id uuid not null references public.event_routes (id) on delete cascade,
  seq int not null check (seq >= 1),
  name text not null,
  point extensions.geography(Point, 4326) not null,
  radius_m int not null default 50 check (radius_m between 10 and 500),
  unique (route_id, seq)
);
create index checkpoints_point_idx on public.checkpoints using gist (point);

-- ---------- registrations ----------
create table public.registrations (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.events (id) on delete cascade,
  distance_id uuid not null references public.event_distances (id) on delete restrict,
  user_id uuid not null references public.users (id) on delete cascade,
  reg_no text not null,
  bib_name text check (char_length(bib_name) <= 40),
  status public.registration_status not null default 'registered',
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  unique (event_id, reg_no)
);
create unique index registrations_one_active_idx on public.registrations (event_id, user_id) where status = 'registered';
create index registrations_user_idx on public.registrations (user_id);
create index registrations_distance_idx on public.registrations (distance_id) where status = 'registered';

-- ---------- groups (social) ----------
create table public.group_runs (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 100),
  code text not null unique check (code ~ '^[A-Z0-9]{4}$'),
  start_at timestamptz not null,
  mode public.group_mode not null default 'same_place',
  target_m int check (target_m is null or target_m between 100 and 200000),
  meeting_point text check (char_length(meeting_point) <= 160),
  reminded_24h boolean not null default false,
  reminded_30m boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.group_run_members (
  group_id uuid not null references public.group_runs (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_run_members_user_idx on public.group_run_members (user_id);

-- ---------- running ----------
create table public.running_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  registration_id uuid references public.registrations (id) on delete set null,
  group_id uuid references public.group_runs (id) on delete set null,
  status public.session_status not null default 'active',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  distance_m numeric(10,1) not null default 0,
  moving_seconds int not null default 0,
  elapsed_seconds int not null default 0,
  valid_points int not null default 0,
  total_points int not null default 0,
  last_seq int not null default 0,
  max_gap_seconds int not null default 0,
  flags text[] not null default '{}',
  path_simplified extensions.geography(LineString, 4326),
  client_info text check (char_length(client_info) <= 200),
  created_at timestamptz not null default now()
);
create index running_sessions_user_idx on public.running_sessions (user_id, started_at desc);
create index running_sessions_reg_idx on public.running_sessions (registration_id) where registration_id is not null;
create index running_sessions_group_idx on public.running_sessions (group_id) where group_id is not null;

create table public.gps_tracks (
  id bigint generated always as identity primary key,
  session_id uuid not null references public.running_sessions (id) on delete cascade,
  client_seq int not null check (client_seq >= 1),
  segment int not null default 1 check (segment >= 1),
  recorded_at timestamptz not null,
  point extensions.geography(Point, 4326) not null,
  accuracy_m real,
  is_valid boolean not null default true,
  reject_reason text,
  received_at timestamptz not null default now(),
  unique (session_id, client_seq)
);
create index gps_tracks_session_time_idx on public.gps_tracks (session_id, recorded_at);

create table public.checkpoint_passes (
  session_id uuid not null references public.running_sessions (id) on delete cascade,
  checkpoint_id uuid not null references public.checkpoints (id) on delete cascade,
  passed_at timestamptz not null,
  primary key (session_id, checkpoint_id)
);

create table public.race_results (
  id uuid primary key default gen_random_uuid(),
  registration_id uuid not null unique references public.registrations (id) on delete cascade,
  event_id uuid not null references public.events (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  best_session_id uuid references public.running_sessions (id) on delete set null,
  distance_m numeric(10,1) not null default 0,
  elapsed_seconds int,
  avg_pace_s numeric(7,1),
  completed boolean not null default false,
  status public.result_status not null default 'pending',
  flags text[] not null default '{}',
  reject_reason text,
  verified_by uuid references public.users (id) on delete set null,
  verified_at timestamptz,
  updated_at timestamptz not null default now()
);
create index race_results_event_idx on public.race_results (event_id, status);

create table public.run_photos (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.running_sessions (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  path text not null,
  created_at timestamptz not null default now()
);
create index run_photos_session_idx on public.run_photos (session_id);

-- ---------- achievements ----------
create table public.achievements (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  description text not null,
  short_label text not null
);

create table public.user_achievements (
  user_id uuid not null references public.users (id) on delete cascade,
  achievement_id uuid not null references public.achievements (id) on delete cascade,
  earned_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);

-- ---------- social ----------
create table public.follows (
  follower_id uuid not null references public.users (id) on delete cascade,
  followee_id uuid not null references public.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee_idx on public.follows (followee_id);

create table public.run_appointments (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.users (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 100),
  start_at timestamptz not null,
  target_m int check (target_m is null or target_m between 100 and 200000),
  location text check (char_length(location) <= 160),
  visibility public.visibility not null default 'friends',
  group_id uuid references public.group_runs (id) on delete set null,
  reminded_24h boolean not null default false,
  reminded_30m boolean not null default false,
  created_at timestamptz not null default now()
);
create index run_appointments_owner_idx on public.run_appointments (owner_id, start_at);
create index run_appointments_start_idx on public.run_appointments (start_at);

create table public.appointment_invites (
  appointment_id uuid not null references public.run_appointments (id) on delete cascade,
  user_id uuid not null references public.users (id) on delete cascade,
  status public.invite_status not null default 'invited',
  created_at timestamptz not null default now(),
  primary key (appointment_id, user_id)
);
create index appointment_invites_user_idx on public.appointment_invites (user_id);

-- ---------- notifications ----------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  type public.notif_type not null,
  title text not null,
  body text,
  link text,
  data jsonb not null default '{}',
  read_at timestamptz,
  pushed_at timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unpushed_idx on public.notifications (created_at) where pushed_at is null;

create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);
create index push_subscriptions_user_idx on public.push_subscriptions (user_id);

-- ---------- audit ----------
create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.users (id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text,
  detail jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_logs_entity_idx on public.audit_logs (entity, entity_id);
create index audit_logs_created_idx on public.audit_logs (created_at desc);
