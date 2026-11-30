-- VELOCITY backend, step 3: dev role, private draft charts, and a switch for the built-in test charts.
-- Run ONCE after schema-v2.sql:  Supabase dashboard > SQL Editor > New query > paste > Run.
-- BEFORE running: change YOUR_USERNAME (last block of the file) to your online name (game > Profile > Online name).

-- 1. Who is a dev ----------------------------------------------------------------------
create table public.devs (user_id uuid primary key references auth.users (id) on delete cascade);
alter table public.devs enable row level security;
create policy "a dev can see their own row" on public.devs for select using (auth.uid() = user_id);   -- nobody can write it from the browser

create function public.is_dev() returns boolean language sql stable security definer set search_path = public as
  $$ select exists (select 1 from public.devs where user_id = auth.uid()) $$;
grant execute on function public.is_dev() to anon, authenticated;   -- anon gets false; it must be callable because policies below use it

-- 2. Chart status: draft (devs only) -> published (everyone) / hidden (devs only) ------------------
do $$
declare c text;
begin
  for c in select conname from pg_constraint where conrelid = 'public.chart_sets'::regclass and contype = 'c' and pg_get_constraintdef(oid) like '%status%'
  loop execute format('alter table public.chart_sets drop constraint %I', c); end loop;
end $$;
update public.chart_sets set status = 'draft' where status = 'pending';
alter table public.chart_sets add constraint chart_sets_status_check check (status in ('draft', 'published', 'hidden'));
alter table public.chart_sets alter column status set default 'draft';   -- new charts start private

-- devs see, add, edit and delete every set + chart; everyone else still only reads published ones (policies from schema-v2 stay)
create policy "devs see every set"   on public.chart_sets for select using (public.is_dev());
create policy "devs add sets"        on public.chart_sets for insert with check (public.is_dev());
create policy "devs edit sets"       on public.chart_sets for update using (public.is_dev()) with check (public.is_dev());
create policy "devs delete sets"     on public.chart_sets for delete using (public.is_dev());
create policy "devs see every chart" on public.charts for select using (public.is_dev());
create policy "devs add charts"      on public.charts for insert with check (public.is_dev());
create policy "devs edit charts"     on public.charts for update using (public.is_dev()) with check (public.is_dev());
create policy "devs delete charts"   on public.charts for delete using (public.is_dev());

-- the card view no longer filters by status itself: row security does it (players get published only, devs get everything)
drop view if exists public.chart_set_cards;
create view public.chart_set_cards with (security_invoker = true) as
  select cs.id, cs.title, cs.artist, cs.bpm, cs.length_ms, cs.source, cs.accent, cs.status, cs.created_at,
         coalesce(p.username, 'VELOCITY') as author_name,
         (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'difficulty', c.difficulty, 'stars', c.stars) order by c.difficulty), '[]'::jsonb)
            from public.charts c where c.set_id = cs.id) as diffs
  from public.chart_sets cs left join public.profiles p on p.id = cs.author_id;
grant select on public.chart_set_cards to anon, authenticated;

-- 3. Site flags (devs flip them from the song select). show_test_charts = the built-in First Motion etc. ---
create table public.app_flags (key text primary key, value jsonb not null default 'true'::jsonb);
alter table public.app_flags enable row level security;
create policy "flags are public"   on public.app_flags for select using (true);
create policy "devs add flags"     on public.app_flags for insert with check (public.is_dev());
create policy "devs edit flags"    on public.app_flags for update using (public.is_dev()) with check (public.is_dev());
insert into public.app_flags (key, value) values ('show_test_charts', 'true'::jsonb);

-- 4. Make yourself a dev. Change YOUR_USERNAME first! Check afterwards with:  select * from public.devs;
insert into public.devs (user_id) select id from public.profiles where username = 'YOUR_USERNAME';
