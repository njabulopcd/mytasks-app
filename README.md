# MyTasks

MyTasks is a responsive to-do app built with HTML, CSS, and JavaScript. Supabase Auth handles accounts and OAuth sign-in; Supabase Postgres stores lists and tasks.

## Features

- Email and password registration, sign-in, and sign-out
- Google and GitHub sign-in through Supabase Auth
- Create, rename, and delete lists
- Add, edit, complete, reopen, and delete tasks
- Open-task counts beside each list and task status filters
- Task and list rows are scoped to the signed-in owner by Postgres Row Level Security (RLS)
- Existing browser-only tasks are imported on the first sign-in only when the account has no cloud data

## Stack

- Frontend: static HTML, CSS, and JavaScript
- Auth and database: Supabase Auth and Postgres
- Database schema and RLS: `supabase/migrations/202612200001_my_tasks.sql`

## Local setup

1. Create a Supabase project.
2. Run `supabase/migrations/202612200001_my_tasks.sql` in the Supabase SQL Editor.
3. Copy `fontend/supabase-config.example.js` to `fontend/supabase-config.js`. Set `url` to the Supabase Project URL and `publishableKey` to its Publishable key. The local config file is ignored by Git.
4. In Supabase Authentication URL Configuration, use `http://localhost:8000/index.html` as the Site URL and add it to the redirect allow list.
5. Configure Google and GitHub providers under Authentication → Sign In / Providers. Provider client secrets belong in the Supabase dashboard, not in this repository.
6. From the `fontend` directory, start a local static server:

   ```powershell
   py -m http.server 8000
   ```

7. Open `http://localhost:8000/index.html`.

More detailed provider setup is in [SUPABASE_SETUP.md](SUPABASE_SETUP.md).

## Deploy to Vercel

The repository is private, so Vercel is used to publish the app without making the source public. Vercel builds the static files and creates `supabase-config.js` from deployment environment variables. That browser config contains only the public Supabase URL and publishable key; never use a service-role key.

- Live app: [https://mytasks-app-seven.vercel.app/](https://mytasks-app-seven.vercel.app/)
- Source repository: [https://github.com/njabulopcd/mytasks-app](https://github.com/njabulopcd/mytasks-app) (private)
- Test Account: 
  Email: testaccount@mytasks.com
  Password: 12345678
  

1. Import `njabulopcd/mytasks-app` in Vercel and keep the project on the Hobby team owned by the same GitHub account that owns the repository.
2. Add these Production environment variables in Vercel **Project Settings → Environment Variables**:
   - `MYTASKS_SUPABASE_URL`: the Supabase project URL.
   - `MYTASKS_SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable key.
3. Deploy the `main` branch. Later pushes to `main` deploy automatically.
4. In Supabase **Authentication → URL Configuration**, set `https://mytasks-app-seven.vercel.app/` as the Site URL and add the exact production app URL to the redirect allow list.
5. Set the Google and GitHub OAuth application homepage URLs to the production app URL. Keep the provider callback set to the Supabase Auth callback URL shown in Supabase's provider settings.

Vercel stores environment variables outside the repository and encrypts them at rest. The build script writes the public Supabase settings only into the generated deployment output.

## Security

- Supabase Auth manages passwords; this app does not store plaintext passwords.
- The browser uses only the Supabase publishable key. Never expose a Supabase secret/service-role key or OAuth client secret in frontend code or source control.
- RLS policies restrict list and task access to `auth.uid()`. Tasks have a composite foreign key to their owner's list.
- Supabase APIs use HTTPS. Production hosting must also serve the app over HTTPS and be added to Supabase's redirect allow list.

## Verification checklist

- Run the migration and confirm `public.lists` and `public.tasks` exist with RLS enabled.
- Sign in, create a list, add a task, mark it done, refresh, and confirm the change remains.
- Sign in from a second browser or device and confirm the same account sees the same data.
- Sign in as a second account and confirm it cannot see, edit, or delete the first account's lists/tasks.

## Known deployment notes

The source repository is private. The live app is public on Vercel. A judge account with a sample list and a mix of open and completed tasks still needs to be prepared. Account deletion remains an administrator action in Supabase Authentication → Users. Password reset is available from the Account screen. Browser reminders run while the app is open; push delivery while it is closed and email address changes are not handled in-app.
