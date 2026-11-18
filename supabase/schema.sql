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
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name', new.email))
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

alter table public.profiles enable row level security;
alter table public.teams enable row level security;
alter table public.team_members enable row level security;
alter table public.tasks enable row level security;

-- Profiles: users can read profiles of themselves and teammates; update own
create policy "profiles_select" on public.profiles for select using (
  id = auth.uid()
  or id in (
    select tm2.user_id from public.team_members tm1
    join public.team_members tm2 on tm1.team_id = tm2.team_id
    where tm1.user_id = auth.uid() and tm1.status = 'active' and tm2.status = 'active'
  )
);
create policy "profiles_update_own" on public.profiles for update using (id = auth.uid());

-- Teams: members/hosts can read; host creates
create policy "teams_select" on public.teams for select using (
  host_id = auth.uid() or exists (
    select 1 from public.team_members tm
    where tm.team_id = teams.id and tm.user_id = auth.uid() and tm.status = 'active'
  )
);
create policy "teams_insert" on public.teams for insert with check (host_id = auth.uid());
create policy "teams_update_host" on public.teams for update using (host_id = auth.uid());
create policy "teams_delete_host" on public.teams for delete using (host_id = auth.uid());

-- Team members: members can read their team's rows; host can manage/invite
create policy "team_members_select" on public.team_members for select using (
  user_id = auth.uid() or exists (
    select 1 from public.team_members tm
    where tm.team_id = team_members.team_id and tm.user_id = auth.uid() and tm.status = 'active'
  ) or exists (
    select 1 from public.teams t where t.id = team_members.team_id and t.host_id = auth.uid()
  )
);
create policy "team_members_insert_host" on public.team_members for insert with check (
  exists (select 1 from public.teams t where t.id = team_id and t.host_id = auth.uid())
);
create policy "team_members_update" on public.team_members for update using (
  exists (select 1 from public.teams t where t.id = team_id and t.host_id = auth.uid())
  or (lower(email) = lower(auth.jwt() ->> 'email'))
);
create policy "team_members_delete_host" on public.team_members for delete using (
  exists (select 1 from public.teams t where t.id = team_id and t.host_id = auth.uid())
);

-- Tasks: owner can do everything on personal tasks; team members can read team tasks; owners/hosts rules for edits
create policy "tasks_select" on public.tasks for select using (
  user_id = auth.uid()
  or (
    team_id is not null and exists (
      select 1 from public.team_members tm
      where tm.team_id = tasks.team_id and tm.user_id = auth.uid() and tm.status = 'active'
    )
  )
);
create policy "tasks_insert" on public.tasks for insert with check (
  user_id = auth.uid() and (
    team_id is null or exists (
      select 1 from public.team_members tm
      where tm.team_id = tasks.team_id and tm.user_id = auth.uid() and tm.status = 'active'
    )
  )
);
create policy "tasks_update" on public.tasks for update using (
  user_id = auth.uid()
  or (
    team_id is not null and exists (
      select 1 from public.teams t where t.id = tasks.team_id and t.host_id = auth.uid()
    )
  )
);
create policy "tasks_delete" on public.tasks for delete using (
  user_id = auth.uid()
  or (
    team_id is not null and exists (
      select 1 from public.teams t where t.id = tasks.team_id and t.host_id = auth.uid()
    )
  )
);
