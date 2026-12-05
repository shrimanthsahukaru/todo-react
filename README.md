# To-Do & Teams

A React + TypeScript + Vite to-do app with Supabase authentication, personal tasks, team tasks, deadlines, progress logs, filters, and realtime updates.

## Features

- Google sign-in and email/password sign up, sign in, and password reset
- Personal tasks private to each user
- Teams with email invites and shared team tasks
- Fixed color-coded categories (Work, Personal, Study, Health, Shopping, Others)
- Category filtering combined with status filters
- Deadlines, completion status, filters, and progress logs
- Reopen accidentally completed tasks with a dedicated Reopen action
- Realtime updates powered by Supabase
- Row Level Security (RLS) policies protecting user and team data
- Light/dark theme toggle with a saved preference and system default support

## Tech stack

- React 18 + TypeScript
- Vite
- Supabase Auth, Postgres, Realtime, and RLS

## Getting started

1. Install dependencies:

   ```bash
   npm install
   ```

2. Create a `.env` file from the template:

   ```bash
   cp .env.example .env
   ```

   Fill in your Supabase project URL and anon/publishable key:

   ```env
   VITE_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   VITE_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
   ```

   Use only the project root URL, for example `https://abcdefgh.supabase.co`, without `/rest/v1/`.

3. In your Supabase project, run `supabase/schema.sql` in the SQL Editor. This creates the profile, team, member, and task tables plus the RLS policies.

   If you already set up the app before categories were added, also run `supabase/task_categories.sql` once to add the fixed `category` column to existing tasks.

4. In Supabase Authentication settings:
   - Enable the **Google** provider and configure the Google OAuth callback.
   - Enable the **Email** provider.
   - Add your local app URL (for example `http://localhost:5173`) to the allowed redirect URLs.

5. Start the dev server:

   ```bash
   npm run dev
   ```

## Scripts

- `npm run dev` — start the local development server
- `npm run build` — type-check and build for production
- `npm run preview` — preview the production build locally

## Notes

- `.env` is ignored and should never be committed.
- `node_modules` and `dist` are generated and ignored.
- The browser uses Supabase's publishable anon key; data access is enforced by RLS policies in `supabase/schema.sql`.
