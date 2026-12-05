-- Run this in Supabase SQL Editor after the main schema.
-- Adds a fixed category to existing tasks. No new tables and no RLS changes.

alter table public.tasks
  add column if not exists category text default 'others';

-- Handle any existing values that are missing or no longer allowed.
update public.tasks
set category = 'others'
where category is null or category not in ('work', 'personal', 'study', 'health', 'shopping', 'others');

alter table public.tasks alter column category set not null;

alter table public.tasks drop constraint if exists tasks_category_check;
alter table public.tasks add constraint tasks_category_check
  check (category in ('work', 'personal', 'study', 'health', 'shopping', 'others'));

notify pgrst, 'reload schema';
