-- Storage buckets, seed data, scheduled jobs.

-- ---------- storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('avatars', 'avatars', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('event-banners', 'event-banners', true, 5242880, array['image/jpeg', 'image/png', 'image/webp']),
  ('run-photos', 'run-photos', true, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

-- Files live under "<user id>/..." (avatars, run-photos) or "<organizer id>/..." (event-banners).
create policy "avatars read" on storage.objects for select using (bucket_id = 'avatars');
create policy "avatars write own" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars update own" on storage.objects for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "avatars delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "photos read" on storage.objects for select using (bucket_id = 'run-photos');
create policy "photos write own" on storage.objects for insert to authenticated
  with check (bucket_id = 'run-photos' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "photos delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'run-photos' and (storage.foldername(name))[1] = auth.uid()::text);

create policy "banners read" on storage.objects for select using (bucket_id = 'event-banners');
create policy "banners write staff" on storage.objects for insert to authenticated
  with check (bucket_id = 'event-banners' and public.is_org_member(((storage.foldername(name))[1])::uuid));
create policy "banners update staff" on storage.objects for update to authenticated
  using (bucket_id = 'event-banners' and public.is_org_member(((storage.foldername(name))[1])::uuid));
create policy "banners delete staff" on storage.objects for delete to authenticated
  using (bucket_id = 'event-banners' and public.is_org_member(((storage.foldername(name))[1])::uuid));

-- ---------- seed ----------
insert into public.event_categories (name, slug, sort) values
  ('Fun Run', 'fun-run', 1),
  ('มินิมาราธอน', 'mini-marathon', 2),
  ('ฮาล์ฟมาราธอน', 'half-marathon', 3),
  ('มาราธอน', 'marathon', 4),
  ('เทรล', 'trail', 5),
  ('การกุศล', 'charity', 6)
on conflict do nothing;

insert into public.achievements (code, name, description, short_label) values
  ('first_run', 'ก้าวแรก', 'วิ่งครบ 1 กม. ครั้งแรก', '1K'),
  ('run_10k', 'วิ่งครบ 10 กม.', 'วิ่ง 10 กม. ในครั้งเดียว', '10K'),
  ('run_half', 'ฮาล์ฟมาราธอน', 'วิ่ง 21.1 กม. ในครั้งเดียว', '21K'),
  ('total_100k', 'สะสม 100 กม.', 'ระยะวิ่งรวมครบ 100 กม.', '100'),
  ('total_500k', 'สะสม 500 กม.', 'ระยะวิ่งรวมครบ 500 กม.', '500'),
  ('early_bird', 'นักวิ่งเช้า', 'เริ่มวิ่งก่อน 6 โมงเช้าครบ 10 ครั้ง', '5AM'),
  ('finisher', 'Finisher', 'จบงานแข่งที่ผลผ่านการตรวจครั้งแรก', 'FIN')
on conflict (code) do nothing;

-- ---------- scheduled jobs (needs the pg_cron extension: Database > Extensions > pg_cron) ----------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('refresh-event-statuses', '*/5 * * * *', 'select public.refresh_event_statuses()');
    perform cron.schedule('send-reminders', '*/5 * * * *', 'select public.send_reminders()');
  else
    raise notice 'pg_cron not available: enable it, then schedule refresh_event_statuses() and send_reminders() every 5 minutes';
  end if;
end;
$$;
