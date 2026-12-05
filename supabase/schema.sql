-- Run this in the Supabase SQL editor.

create extension if not exists "pgcrypto";

-- Profiles (one per auth user)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text unique,
  display_name text,
  created_at timestamptz not null default now()
);

-- Teams
create table if not exists public.teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  host_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- Team members / invites by email
create table if not exists public.team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.teams(id) on delete cascade,
  user_id uuid references public.profiles(id) on delete cascade,
  email text not null,
  role text not null default 'member' check (role in ('host', 'member')),
  status text not null default 'invited' check (status in ('invited', 'active')),
  created_at timestamptz not null default now(),
  unique (team_id, email)
);

-- Tasks: personal (team_id null) or team tasks
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  team_id uuid references public.teams(id) on delete cascade,
  text text not null,
  category text not null default 'others' check (category in ('work', 'personal', 'study', 'health', 'shopping', 'others')),
  completed boolean not null default false,
  deadline timestamptz,
  progress_log jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger as $$
begin
  insert into public.profiles (id, email, display_name)
  values (
    new.id,
    new.email,
    coalesce(
      new.raw_user_meta_data->>'username',
      new.raw_user_meta_data->>'display_name',
      new.raw_user_meta_data->>'full_name',
      new.raw_user_meta_data->>'name',
      new.email
    )
  )
  on conflict (id) do update set email = excluded.email, display_name = excluded.display_name;

  -- activate any pending invites for this email
  update public.team_members
    set user_id = new.id, status = 'active'
    where lower(email) = lower(new.email);
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Also handle email/profile updates (optional)
create or replace function public.sync_profile_email()
returns trigger as $$
begin
  update public.profiles set email = new.email where id = new.id;
  update public.team_members
    set user_id = new.id, status = 'active'
    where lower(email) = lower(new.email) and (user_id is null or status = 'invited');
  return new;
end;
$$ language plpgsql security definer;

drop trigger if exists on_auth_user_updated on auth.users;
create trigger on_auth_user_updated
  after update of email on auth.users
  for each row execute procedure public.sync_profile_email();

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on public.profiles, public.teams, public.team_members, public.tasks to authenticated;

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.tasks enable row level security;

-- Helper functions (SECURITY DEFINER) to avoid RLS recursion
create or replace function public.is_team_host(p_team_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.teams t
    where t.id = p_team_id and t.host_id = auth.uid()
  );
$$;

create or replace function public.is_team_member(p_team_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and tm.user_id = auth.uid()
      and tm.status = 'active'
  );
$$;

create or replace function public.is_team_mate(p_user_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select p_user_id = auth.uid()
  or exists (
    select 1
    from public.team_members me
    join public.team_members other on me.team_id = other.team_id
    where me.user_id = auth.uid()
      and me.status = 'active'
      and other.user_id = p_user_id
      and other.status = 'active'
  );
$$;

create or replace function public.has_team_invite(p_team_id uuid)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1 from public.team_members tm
    where tm.team_id = p_team_id
      and lower(tm.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and tm.status in ('invited', 'active')
  );
$$;

-- Profiles
drop policy if exists "profiles_select" on public.profiles;
create policy "profiles_select" on public.profiles for select using (
  public.is_team_mate(id)
);
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update using (id = auth.uid());

-- Teams
drop policy if exists "teams_select" on public.teams;
create policy "teams_select" on public.teams for select using (
  host_id = auth.uid() or public.is_team_member(id) or public.has_team_invite(id)
);
drop policy if exists "teams_insert" on public.teams;
create policy "teams_insert" on public.teams for insert with check (host_id = auth.uid());
drop policy if exists "teams_update_host" on public.teams;
create policy "teams_update_host" on public.teams for update using (host_id = auth.uid());
drop policy if exists "teams_delete_host" on public.teams;
create policy "teams_delete_host" on public.teams for delete using (host_id = auth.uid());

-- Team members
drop policy if exists "team_members_select" on public.team_members;
create policy "team_members_select" on public.team_members for select using (
  user_id = auth.uid()
  or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  or public.is_team_member(team_id)
  or public.is_team_host(team_id)
);
drop policy if exists "team_members_insert_host" on public.team_members;
create policy "team_members_insert_host" on public.team_members for insert with check (
  public.is_team_host(team_id)
);
drop policy if exists "team_members_update" on public.team_members;
create policy "team_members_update" on public.team_members for update using (
  public.is_team_host(team_id)
  or (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')))
);
drop policy if exists "team_members_delete_host" on public.team_members;
create policy "team_members_delete_host" on public.team_members for delete using (
  public.is_team_host(team_id)
);

-- Tasks
drop policy if exists "tasks_select" on public.tasks;
create policy "tasks_select" on public.tasks for select using (
  user_id = auth.uid()
  or (team_id is not null and public.is_team_member(team_id))
);
drop policy if exists "tasks_insert" on public.tasks;
create policy "tasks_insert" on public.tasks for insert with check (
  user_id = auth.uid() and (
    team_id is null or public.is_team_member(team_id)
  )
);
drop policy if exists "tasks_update" on public.tasks;
create policy "tasks_update" on public.tasks for update using (
  user_id = auth.uid()
  or (team_id is not null and public.is_team_host(team_id))
);
drop policy if exists "tasks_delete" on public.tasks;
create policy "tasks_delete" on public.tasks for delete using (
  user_id = auth.uid()
  or (team_id is not null and public.is_team_host(team_id))
);
