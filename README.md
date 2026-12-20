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

## Deploy to GitHub Pages

The workflow in `.github/workflows/deploy-pages.yml` publishes the `fontend` folder whenever changes are pushed to `main`.

1. Create a GitHub repository and push this project to its `main` branch.
2. In the repository, open **Settings → Secrets and variables → Actions** and add these repository secrets:
   - `MYTASKS_SUPABASE_URL`: the Supabase project URL.
   - `MYTASKS_SUPABASE_PUBLISHABLE_KEY`: the Supabase publishable key.
3. Open **Settings → Pages** and set **Build and deployment** to **GitHub Actions**.
4. Push to `main`, then wait for the **Deploy MyTasks to GitHub Pages** workflow to finish.
5. Copy the Pages URL from the workflow result. In Supabase **Authentication → URL Configuration**, set it as the Site URL and add it to the redirect URL allow list.
6. Update the Google and GitHub OAuth application homepage URLs to the Pages URL. Keep each provider's authorization callback pointed at the Supabase Auth callback URL shown in the Supabase provider settings.

GitHub Actions creates `fontend/supabase-config.js` from the repository secrets during deployment. The local config file stays ignored and out of the repository.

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

This workspace does not include a public hosting configuration or a prepared judge account. Deploy the `fontend` directory to an HTTPS static host, then create a test account and seed it with a list plus both open and completed tasks. Account deletion is an administrator action in Supabase Authentication → Users; password reset is not yet exposed in the app.
