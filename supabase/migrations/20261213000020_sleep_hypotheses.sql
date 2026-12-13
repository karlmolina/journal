-- Guesses at why sleep is bad (Sleep tab). The sleep data copied for a
-- chatbot lists them so it can test each one against the nights.

create table public.sleep_hypotheses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  body text not null check (length(trim(body)) between 1 and 2000),
  created_at timestamptz not null default now()
);

create index sleep_hypotheses_user_id_idx
  on public.sleep_hypotheses (user_id, created_at);

alter table public.sleep_hypotheses enable row level security;

create policy "Users can read their own sleep hypotheses"
  on public.sleep_hypotheses for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can add their own sleep hypotheses"
  on public.sleep_hypotheses for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can update their own sleep hypotheses"
  on public.sleep_hypotheses for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()))
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can delete their own sleep hypotheses"
  on public.sleep_hypotheses for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
