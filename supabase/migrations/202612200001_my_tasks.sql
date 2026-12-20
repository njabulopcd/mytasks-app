create table if not exists public.lists (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    name text not null check (char_length(trim(name)) between 1 and 32),
    created_at timestamptz not null default now(),
    unique (id, user_id)
);

create table if not exists public.tasks (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
    list_id uuid not null,
    title text not null check (char_length(trim(title)) between 1 and 80),
    due_date date,
    note text not null default '' check (char_length(note) <= 500),
    priority text not null default 'Medium' check (priority in ('Low', 'Medium', 'High')),
    status text not null default 'todo' check (status in ('todo', 'progress', 'done')),
    created_at timestamptz not null default now(),
    constraint tasks_owned_list_fk foreign key (list_id, user_id)
        references public.lists (id, user_id) on delete cascade
);

create index if not exists lists_user_id_idx on public.lists (user_id);
create index if not exists tasks_user_id_list_id_idx on public.tasks (user_id, list_id);

alter table public.lists enable row level security;
alter table public.tasks enable row level security;

revoke all on table public.lists, public.tasks from anon, authenticated;
grant select, insert, update, delete on table public.lists, public.tasks to authenticated;

drop policy if exists "Users read own lists" on public.lists;
create policy "Users read own lists" on public.lists for select to authenticated
    using ((select auth.uid()) = user_id);
drop policy if exists "Users create own lists" on public.lists;
create policy "Users create own lists" on public.lists for insert to authenticated
    with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own lists" on public.lists;
create policy "Users update own lists" on public.lists for update to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own lists" on public.lists;
create policy "Users delete own lists" on public.lists for delete to authenticated
    using ((select auth.uid()) = user_id);

drop policy if exists "Users read own tasks" on public.tasks;
create policy "Users read own tasks" on public.tasks for select to authenticated
    using ((select auth.uid()) = user_id);
drop policy if exists "Users create own tasks" on public.tasks;
create policy "Users create own tasks" on public.tasks for insert to authenticated
    with check ((select auth.uid()) = user_id);
drop policy if exists "Users update own tasks" on public.tasks;
create policy "Users update own tasks" on public.tasks for update to authenticated
    using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users delete own tasks" on public.tasks;
create policy "Users delete own tasks" on public.tasks for delete to authenticated
    using ((select auth.uid()) = user_id);
