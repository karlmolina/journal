-- A to-do list (Todos tab): things to do, ticked off when done.

create table public.todos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 500),
  done_at timestamptz,
  created_at timestamptz not null default now()
);

create index todos_user_id_idx on public.todos (user_id, created_at);

alter table public.todos enable row level security;

create policy "Users can read their own todos"
  on public.todos for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can add their own todos"
  on public.todos for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can update their own todos"
  on public.todos for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()))
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can delete their own todos"
  on public.todos for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
