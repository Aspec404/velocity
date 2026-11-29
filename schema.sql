-- VELOCITY backend for Supabase.
-- Run once: Supabase dashboard > SQL Editor > New query > paste this whole file > Run.

-- 1. Players ---------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique check (username ~ '^[A-Za-z0-9_]{3,16}$'),
  created_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
create policy "profiles are public" on public.profiles for select using (true);
create policy "players edit their own profile" on public.profiles for update using (auth.uid() = id) with check (auth.uid() = id);

-- every new account (including anonymous ones) gets a profile automatically
create function public.handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, username) values (new.id, 'player_' || substr(replace(new.id::text, '-', ''), 1, 8));
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- 2. Cloud save (skin, volume, offset, best scores...) - private to each player ---
create table public.user_data (
  user_id uuid primary key references auth.users (id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.user_data enable row level security;
create policy "players read and write only their own save" on public.user_data for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- 3. Song catalog (used to sanity-check scores). Add a row whenever you add a song. ---
create table public.songs (title text primary key, bpm int not null, length_s int not null);
insert into public.songs (title, bpm, length_s) values
  ('First Motion', 120, 130), ('Neon Drift', 140, 165), ('Orbit Bloom', 100, 185), ('Hyperlane', 170, 150);
alter table public.songs enable row level security;
create policy "songs are public" on public.songs for select using (true);

-- 4. Scores: one best per player + song + difficulty. Players can NOT write this table directly. ---
create table public.scores (
  user_id uuid not null references auth.users (id) on delete cascade,
  song text not null references public.songs (title),
  diff smallint not null check (diff between 0 and 2),
  score int not null check (score >= 0),
  accuracy numeric(5,2) not null check (accuracy between 0 and 100),
  max_combo int not null check (max_combo >= 0),
  rank text not null check (rank in ('S','A','B','C','D')),
  updated_at timestamptz not null default now(),
  primary key (user_id, song, diff)
);
create index scores_board on public.scores (song, diff, score desc);
alter table public.scores enable row level security;
create policy "scores are public" on public.scores for select using (true);

create function public.submit_score(p_song text, p_diff int, p_score int, p_accuracy numeric, p_combo int, p_rank text)
returns void language plpgsql security definer set search_path = public as $$
declare s public.songs; beat numeric; gap numeric; n int;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into s from public.songs where title = p_song;
  if not found then raise exception 'unknown song'; end if;
  -- how many notes the chart generator makes (mirrors js/game.js: first note on beat 8, last 3.5 s before the end)
  beat := 60000.0 / s.bpm;
  gap := beat * (case p_diff when 0 then 2 else 1 end);
  n := ceil((s.length_s * 1000 - 3500 - beat * 8) / gap);
  -- best case is every note PERFECT with the full combo bonus: 300 x 3 = 900 points per note
  if p_score > n * 900 or p_combo > n or p_accuracy > 100 then raise exception 'implausible score'; end if;
  insert into public.scores (user_id, song, diff, score, accuracy, max_combo, rank)
  values (auth.uid(), p_song, p_diff, p_score, p_accuracy, p_combo, p_rank)
  on conflict (user_id, song, diff) do update
    set score = excluded.score, accuracy = excluded.accuracy, max_combo = excluded.max_combo, rank = excluded.rank, updated_at = now()
    where excluded.score > public.scores.score;
end $$;
revoke all on function public.submit_score from public, anon;
grant execute on function public.submit_score to authenticated;

create view public.leaderboard with (security_invoker = true) as
  select s.song, s.diff, s.score, s.accuracy, s.max_combo, s.rank, s.updated_at, p.username
  from public.scores s join public.profiles p on p.id = s.user_id;
grant select on public.leaderboard to anon, authenticated;

-- 5. Global chat ---------------------------------------------------------------
create table public.chat_messages (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  username text not null default '',
  body text not null check (char_length(body) between 1 and 200),
  created_at timestamptz not null default now()
);
create index chat_recent on public.chat_messages (created_at desc);
alter table public.chat_messages enable row level security;
create policy "chat is public" on public.chat_messages for select using (true);
create policy "signed-in players can chat" on public.chat_messages for insert with check (auth.uid() = user_id);
-- OPTIONAL: only allow non-anonymous accounts to chat, by adding to the check above:
--   and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false

create function public.chat_guard() returns trigger language plpgsql security definer set search_path = public as $$
begin
  select username into new.username from public.profiles where id = new.user_id;   -- the name can't be spoofed
  if exists (select 1 from public.chat_messages where user_id = new.user_id and created_at > now() - interval '2 seconds') then
    raise exception 'slow down';
  end if;
  new.body := btrim(new.body);
  return new;
end $$;
create trigger chat_guard before insert on public.chat_messages for each row execute function public.chat_guard();
alter publication supabase_realtime add table public.chat_messages;
