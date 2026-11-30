-- VELOCITY backend, step 2 (migration). Run ONCE after the first schema.sql.
-- Supabase dashboard > SQL Editor > New query > paste this whole file > Run.
-- What it does: scores are keyed by chart (built-in test charts AND official/community charts), adds chart_sets + charts,
-- the chart_set_cards view that main.js reads, a leaderboard per chart, and a new submit_score().

-- 1. Chart sets (a song) and charts (one difficulty of a song) ------------------------
create table public.chart_sets (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 80),
  artist text not null default '' check (char_length(artist) <= 80),
  bpm int not null check (bpm between 40 and 400),
  length_ms int not null check (length_ms between 10000 and 900000),
  source text not null default 'custom' check (source in ('dev', 'custom')),
  accent text check (accent is null or accent ~ '^#[0-9a-fA-F]{6}$'),
  author_id uuid references auth.users (id) on delete set null,
  status text not null default 'published' check (status in ('published', 'pending', 'hidden')),
  cover_path text,
  audio_path text,
  created_at timestamptz not null default now()
);
create table public.charts (
  id uuid primary key default gen_random_uuid(),
  set_id uuid not null references public.chart_sets (id) on delete cascade,
  difficulty smallint not null check (difficulty between 0 and 2),
  stars numeric(3,1) not null default 1 check (stars between 0 and 10),
  note_count int not null default 0 check (note_count >= 0),   -- used by submit_score to reject impossible scores
  chart_path text,                                              -- real beatmap JSON in Storage comes later
  unique (set_id, difficulty)
);
alter table public.chart_sets enable row level security;
alter table public.charts enable row level security;
-- anyone can read published sets; nobody can write from the browser (you add official sets in the dashboard)
create policy "published sets are public" on public.chart_sets for select using (status = 'published');
create policy "charts of published sets are public" on public.charts for select
  using (exists (select 1 from public.chart_sets s where s.id = set_id and s.status = 'published'));

create view public.chart_set_cards with (security_invoker = true) as
  select cs.id, cs.title, cs.artist, cs.bpm, cs.length_ms, cs.source, cs.accent, cs.created_at,
         coalesce(p.username, 'VELOCITY') as author_name,
         (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'difficulty', c.difficulty, 'stars', c.stars) order by c.difficulty), '[]'::jsonb)
            from public.charts c where c.set_id = cs.id) as diffs
  from public.chart_sets cs left join public.profiles p on p.id = cs.author_id
  where cs.status = 'published';
grant select on public.chart_set_cards to anon, authenticated;

-- 2. Re-key scores: one best per player + chart_key ------------------------------------
-- chart_key is  builtin:<song-slug>:<difficulty>  for the built-in test songs, or the chart's uuid for online charts.
drop view if exists public.leaderboard;
drop function if exists public.submit_score(text, int, int, numeric, int, text);
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'scores' and column_name = 'song') then
    alter table public.scores add column chart_key text;
    update public.scores set chart_key = 'builtin:' || trim(both '-' from regexp_replace(lower(song), '[^a-z0-9]+', '-', 'g')) || ':' || diff;
    alter table public.scores alter column chart_key set not null;
    alter table public.scores drop constraint scores_pkey;
    drop index if exists public.scores_board;
    alter table public.scores drop column song, drop column diff;
    alter table public.scores add primary key (user_id, chart_key);
    create index scores_board on public.scores (chart_key, score desc);
  end if;
end $$;

create view public.leaderboard with (security_invoker = true) as
  select s.chart_key, s.score, s.accuracy, s.max_combo, s.rank, s.updated_at, p.username
  from public.scores s join public.profiles p on p.id = s.user_id;
grant select on public.leaderboard to anon, authenticated;

-- 3. submit_score: the ONLY way to write a score; checks the score is possible for that chart ---
create function public.submit_score(p_key text, p_score int, p_accuracy numeric, p_combo int, p_rank text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.songs; beat numeric; gap numeric; n int; d int; v_len int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_rank not in ('S','A','B','C','D') or p_score < 0 or p_combo < 0 or p_accuracy < 0 or p_accuracy > 100 then raise exception 'invalid score'; end if;
  if p_key like 'builtin:%' then
    d := split_part(p_key, ':', 3)::int;
    if d not between 0 and 2 then raise exception 'unknown chart'; end if;
    select * into s from public.songs where trim(both '-' from regexp_replace(lower(title), '[^a-z0-9]+', '-', 'g')) = split_part(p_key, ':', 2);
    if not found then raise exception 'unknown chart'; end if;
    -- how many notes the chart generator makes (mirrors js/game.js: first note on beat 8, last 3.5 s before the end)
    beat := 60000.0 / s.bpm;
    gap := beat * (case d when 0 then 2 else 1 end);
    n := ceil((s.length_s * 1000 - 3500 - beat * 8) / gap);
  else
    select c.note_count into n from public.charts c join public.chart_sets cs on cs.id = c.set_id
      where c.id = p_key::uuid and cs.status = 'published';
    if not found then raise exception 'unknown chart'; end if;
    if n <= 0 then raise exception 'chart is not scoreable yet'; end if;
  end if;
  -- best case is every note PERFECT with the full combo bonus: 300 x 3 = 900 points per note
  if p_score > n * 900 or p_combo > n then raise exception 'implausible score'; end if;
  insert into public.scores (user_id, chart_key, score, accuracy, max_combo, rank)
  values (auth.uid(), p_key, p_score, p_accuracy, p_combo, p_rank)
  on conflict (user_id, chart_key) do update
    set score = excluded.score, accuracy = excluded.accuracy, max_combo = excluded.max_combo, rank = excluded.rank, updated_at = now()
    where excluded.score > public.scores.score;
end $$;
revoke all on function public.submit_score from public, anon;
grant execute on function public.submit_score to authenticated;

-- 4. OPTIONAL test row so you can see an online card in song select (it can not be played until the chart loader exists).
-- Remove it again with:  delete from public.chart_sets where title = 'Online Test Song';
-- with s as (insert into public.chart_sets (title, artist, bpm, length_ms, source, accent) values ('Online Test Song', 'The Devs', 130, 120000, 'dev', '#ff4d6d') returning id)
-- insert into public.charts (set_id, difficulty, stars, note_count) select id, d, 1 + d * 1.5, 100 from s, generate_series(0, 2) d;
