-- VELOCITY backend, step 4 (phase E2): chart data, the private audio bucket, and what the loader needs.
-- Run ONCE after schema-v3.sql:  Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
-- Safe to read first: it only ADDS things (a column, a trigger, a bucket, policies) and re-creates the chart_set_cards view.

-- 1. The chart itself (JSON v1, see VELOCITY-CHART-FORMAT.md) lives in charts.data ------------------
alter table public.charts add column if not exists data jsonb;
alter table public.charts drop constraint if exists charts_data_check;
alter table public.charts add constraint charts_data_check check (
  data is null or (
    jsonb_typeof(data) = 'object' and (data ->> 'v') = '1'
    and jsonb_typeof(data -> 'objects') = 'array' and jsonb_array_length(data -> 'objects') <= 2000
    and (data -> 'triggers' is null or (jsonb_typeof(data -> 'triggers') = 'array' and jsonb_array_length(data -> 'triggers') <= 1000))
    and octet_length(data::text) <= 2000000
  )
);

-- note_count can no longer be typed in by hand once a chart has data: it is counted from the JSON (click + hover + hold),
-- the same rule as VelChart.noteCount() in js/chart.js. submit_score uses it to reject impossible scores.
create or replace function public.charts_sync_count() returns trigger language plpgsql as $$
begin
  if new.data is not null then
    new.note_count := (select count(*) from jsonb_array_elements(new.data -> 'objects') o where o ->> 'type' in ('click', 'hover', 'hold'));
  end if;
  return new;
end $$;
drop trigger if exists charts_sync_count on public.charts;
create trigger charts_sync_count before insert or update of data, note_count on public.charts for each row execute function public.charts_sync_count();

-- 2. The audio path of a set must point INTO that set's own folder:  <set id>/audio.mp3  or  <set id>/audio.m4a ------
alter table public.chart_sets drop constraint if exists chart_sets_audio_path_check;
alter table public.chart_sets add constraint chart_sets_audio_path_check check (audio_path is null or audio_path ~ ('^' || id::text || '/audio\.(mp3|m4a)$'));

-- 3. Private audio bucket: MP3 / M4A only, 25 MB max (the bucket enforces it, not just the browser) ------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('chart-audio', 'chart-audio', false, 26214400, array['audio/mpeg', 'audio/mp3', 'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- who can touch the files. Folder name = the chart set's id, so the policy can look the set up.
drop policy if exists "chart audio: published sets are public" on storage.objects;
drop policy if exists "chart audio: devs read all"            on storage.objects;
drop policy if exists "chart audio: devs upload"              on storage.objects;
drop policy if exists "chart audio: devs replace"             on storage.objects;
drop policy if exists "chart audio: devs delete"              on storage.objects;
create policy "chart audio: published sets are public" on storage.objects for select
  using (bucket_id = 'chart-audio' and exists (select 1 from public.chart_sets s where s.id::text = (storage.foldername(name))[1] and s.status = 'published'));
create policy "chart audio: devs read all" on storage.objects for select using (bucket_id = 'chart-audio' and public.is_dev());
create policy "chart audio: devs upload"   on storage.objects for insert with check (bucket_id = 'chart-audio' and public.is_dev());
create policy "chart audio: devs replace"  on storage.objects for update using (bucket_id = 'chart-audio' and public.is_dev()) with check (bucket_id = 'chart-audio' and public.is_dev());
create policy "chart audio: devs delete"   on storage.objects for delete using (bucket_id = 'chart-audio' and public.is_dev());
-- drafts stay private: nobody but devs can read their audio. Published sets can be downloaded by anyone (so only upload music you have the rights to).

-- 4. The card view now also says whether a set has audio and whether each chart has data (the loader needs both) ------
drop view if exists public.chart_set_cards;
create view public.chart_set_cards with (security_invoker = true) as
  select cs.id, cs.title, cs.artist, cs.bpm, cs.length_ms, cs.source, cs.accent, cs.status, cs.created_at, cs.audio_path,
         coalesce(p.username, 'VELOCITY') as author_name,
         (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'difficulty', c.difficulty, 'stars', c.stars, 'has_data', c.data is not null) order by c.difficulty), '[]'::jsonb)
            from public.charts c where c.set_id = cs.id) as diffs
  from public.chart_sets cs left join public.profiles p on p.id = cs.author_id;
grant select on public.chart_set_cards to anon, authenticated;

-- Quick checks after running (each should return a row):
--   select id, file_size_limit, public from storage.buckets where id = 'chart-audio';
--   select policyname from pg_policies where tablename = 'objects' and policyname like 'chart audio%';
--   select column_name from information_schema.columns where table_name = 'charts' and column_name = 'data';
