-- Run this once in your Supabase SQL Editor.
-- In Authentication > Providers, enable Anonymous Sign-Ins.
create table if not exists public.case_rooms (
  code text primary key check (code ~ '^[A-HJ-NP-Z2-9]{6}$'),
  host_id uuid not null references auth.users(id),
  mode text not null check (mode in ('cooperative', 'competitive')),
  status text not null default 'lobby' check (status in ('lobby', 'playing', 'finished')),
  public_case jsonb not null,
  final_report jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.case_players (
  room_code text not null references public.case_rooms(code) on delete cascade,
  user_id uuid not null references auth.users(id),
  display_name text not null default 'Detective',
  accusation jsonb,
  score integer not null default 0,
  joined_at timestamptz not null default now(),
  primary key (room_code, user_id)
);

alter table public.case_rooms enable row level security;
alter table public.case_players enable row level security;

create or replace function public.is_case_room_member(room_code_input text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    exists (select 1 from public.case_rooms r where r.code = room_code_input and r.host_id = auth.uid())
    or exists (select 1 from public.case_players p where p.room_code = room_code_input and p.user_id = auth.uid());
$$;

create or replace function public.get_case_room(room_code_input text)
returns jsonb
language sql
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'code', r.code,
    'host_id', r.host_id,
    'mode', r.mode,
    'status', r.status,
    'public_case', r.public_case,
    'final_report', r.final_report
  )
  from public.case_rooms r
  where r.code = upper(trim(room_code_input));
$$;

revoke all on function public.is_case_room_member(text) from public;
revoke all on function public.get_case_room(text) from public;
grant execute on function public.is_case_room_member(text) to authenticated;
grant execute on function public.get_case_room(text) to authenticated;

drop policy if exists "Room details are readable" on public.case_rooms;
create policy "Room details are readable" on public.case_rooms
  for select to authenticated using (public.is_case_room_member(code));

drop policy if exists "Players create their own rooms" on public.case_rooms;
create policy "Players create their own rooms" on public.case_rooms
  for insert to authenticated with check (host_id = auth.uid());

drop policy if exists "Only the host controls a room" on public.case_rooms;
create policy "Only the host controls a room" on public.case_rooms
  for update to authenticated using (host_id = auth.uid()) with check (host_id = auth.uid());

drop policy if exists "Room players are readable" on public.case_players;
create policy "Room players are readable" on public.case_players
  for select to authenticated using (public.is_case_room_member(room_code));

drop policy if exists "Players add themselves" on public.case_players;
create policy "Players add themselves" on public.case_players
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "Players edit only their own submission" on public.case_players;
create policy "Players edit only their own submission" on public.case_players
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Enable realtime updates for room state and submissions.
do $$
begin
  alter publication supabase_realtime add table public.case_rooms;
exception when duplicate_object then null;
end $$;
do $$
begin
  alter publication supabase_realtime add table public.case_players;
exception when duplicate_object then null;
end $$;
