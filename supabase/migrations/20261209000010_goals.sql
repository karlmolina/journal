-- Goals, each with the reasons for having it (Goals tab).

create table public.goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 500),
  -- Why this goal matters, one reason per entry.
  reasons text[] not null default '{}'
    check (coalesce(array_length(reasons, 1), 0) <= 50),
  created_at timestamptz not null default now()
);

create index goals_user_id_idx on public.goals (user_id, created_at);

alter table public.goals enable row level security;

create policy "Users can read their own goals"
  on public.goals for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can add their own goals"
  on public.goals for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can update their own goals"
  on public.goals for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()))
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can delete their own goals"
  on public.goals for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
