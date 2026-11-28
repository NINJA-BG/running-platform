-- Read-only helpers for public pages (counts without exposing who registered).

create or replace function public.event_capacity(p_event uuid)
returns table (distance_id uuid, label text, distance_m int, max_participants int, registered bigint, sort int)
language sql stable security definer set search_path = public as $$
  select d.id, d.label, d.distance_m, d.max_participants,
         (select count(*) from public.registrations r where r.distance_id = d.id and r.status = 'registered'),
         d.sort
  from public.event_distances d
  where d.event_id = p_event
    and (public.event_is_visible(p_event) or public.is_event_staff(p_event) or public.is_admin())
  order by d.sort, d.distance_m;
$$;

create or replace function public.event_registered_count(p_event uuid)
returns bigint language sql stable security definer set search_path = public as $$
  select count(*) from public.registrations r
  where r.event_id = p_event and r.status = 'registered'
    and (public.event_is_visible(p_event) or public.is_event_staff(p_event) or public.is_admin());
$$;

create or replace function public.profile_stats(p_user uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'followers', (select count(*) from public.follows where followee_id = p_user),
    'following', (select count(*) from public.follows where follower_id = p_user),
    'month_distance_m', (select coalesce(sum(distance_m), 0) from public.running_sessions
                          where user_id = p_user and status = 'finished'
                            and started_at >= date_trunc('month', now() at time zone 'Asia/Bangkok') at time zone 'Asia/Bangkok'),
    'i_follow', exists (select 1 from public.follows where follower_id = auth.uid() and followee_id = p_user),
    'follows_me', exists (select 1 from public.follows where follower_id = p_user and followee_id = auth.uid())
  )
  where exists (select 1 from public.user_profiles p where p.user_id = p_user
                and (p.is_public or p.user_id = auth.uid() or public.is_friend(auth.uid(), p_user)));
$$;

-- Suggestions: people who ran in the same events or groups, plus friends of friends.
create or replace function public.suggest_people(p_limit int default 20)
returns table (user_id uuid, display_name text, username text, avatar_url text, reason text)
language sql stable security definer set search_path = public as $$
  with me as (select auth.uid() as id),
  cand as (
    select r2.user_id, 'ร่วมงานเดียวกัน' as reason
      from public.registrations r1 join public.registrations r2 on r2.event_id = r1.event_id
      where r1.user_id = (select id from me) and r2.user_id <> (select id from me)
    union
    select m2.user_id, 'อยู่กลุ่มวิ่งเดียวกัน'
      from public.group_run_members m1 join public.group_run_members m2 on m2.group_id = m1.group_id
      where m1.user_id = (select id from me) and m2.user_id <> (select id from me)
    union
    select f2.followee_id, 'เพื่อนของเพื่อน'
      from public.follows f1 join public.follows f2 on f2.follower_id = f1.followee_id
      where f1.follower_id = (select id from me) and f2.followee_id <> (select id from me)
  )
  select distinct on (c.user_id) c.user_id, p.display_name, p.username, p.avatar_url, c.reason
  from cand c join public.user_profiles p on p.user_id = c.user_id
  where p.is_public and p.allow_follow
    and not exists (select 1 from public.follows f where f.follower_id = (select id from me) and f.followee_id = c.user_id)
  limit greatest(least(p_limit, 50), 1);
$$;
