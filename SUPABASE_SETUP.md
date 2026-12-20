# Supabase setup

The frontend uses Supabase Auth and the Postgres Data API. Lists and tasks are stored in Supabase; Row Level Security policies in the migration restrict rows to the authenticated owner.

## Connect a project

1. Create a Supabase project.
2. In the SQL Editor, run `supabase/migrations/202612200001_my_tasks.sql`.
3. Copy `fontend/supabase-config.example.js` to `fontend/supabase-config.js` and set the project URL and **publishable** key from the Supabase project Connect dialog. The real config file is ignored by Git.
4. In Authentication URL Configuration, set the local Site URL to `http://localhost:8000/index.html` and add that exact URL to the redirect URL allow list.
5. Start the static app from the `fontend` directory with `python -m http.server 8000`, then open `http://localhost:8000/index.html`.

## Enable social sign-in

For Google and GitHub, create an OAuth application with the provider. Set its callback/authorization URL to the Supabase project's Auth callback URL shown in the provider setup instructions. Add each provider's client ID and client secret in Supabase under Authentication provider settings. Add the app's local URL and eventual production URL to Supabase's redirect allow list. Do not put provider secrets in this repository or in `supabase-config.js`.

## Deploy

Host the frontend on HTTPS and add its exact URL to the Supabase redirect allow list. Set the production site URL in Supabase Auth URL Configuration. The project URL and publishable key are intended for the frontend; never place a Supabase secret/service-role key in frontend code.

Existing browser-only `myTasks` and `myTasksLists` data is imported into the first signed-in account only when that account has no lists or tasks yet. The old browser copies are left intact.
