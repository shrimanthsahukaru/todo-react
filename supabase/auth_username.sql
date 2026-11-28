-- Run this in Supabase SQL Editor after the main schema.
-- It teaches the existing profile trigger to store the signup username in
-- public.profiles.display_name. No task/team table or RLS policy is changed.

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
  on conflict (id) do update set
    email = excluded.email,
    display_name = excluded.display_name;

  update public.team_members
    set user_id = new.id, status = 'active'
    where lower(email) = lower(new.email);

  return new;
end;
$$ language plpgsql security definer;

-- Backfill display_name for users who signed up with username metadata.
update public.profiles p
set display_name = coalesce(
  u.raw_user_meta_data->>'username',
  u.raw_user_meta_data->>'display_name',
  u.raw_user_meta_data->>'full_name',
  u.raw_user_meta_data->>'name',
  p.display_name
)
from auth.users u
where p.id = u.id;

notify pgrst, 'reload schema';
