# AuratTech Alumni Portal

The frontend uses Supabase Auth, `public.profiles` for community-visible profile details, `public.profile_private` for contact/file metadata, and private Supabase Storage buckets. It does not require the local Express/SQLite API.

## Setup

1. In the Supabase SQL Editor, run [`supabase/setup.sql`](./supabase/setup.sql). It creates the profile and community-content tables, row-level policies, and private `resumes` and `avatars` buckets.
2. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in the project-root `.env` file. Never put a Supabase secret/service-role key in the frontend.
3. Assign Organization Admin access through Supabase Auth `app_metadata` (`role: "admin"`), using a trusted administrative path. Do not use user-editable `user_metadata` for roles.
4. Install dependencies and start the frontend:

   ```powershell
   npm install
   npm run dev
   ```

New accounts are created with Supabase Auth and receive a pending profile once they have an authenticated session. If email confirmation is required, the profile is initialized on the first sign-in. After approval, users complete the five-step profile setup. Resume PDFs are stored in the private `resumes` bucket under the user's ID and are accessed with short-lived signed URLs.

The dashboard, opportunities, events, community feed, study circles, projects, feature board, discussions, and workplace safety reviews use Supabase-backed tables protected by row-level security. Re-run the setup script on existing projects to add these tables and policies.