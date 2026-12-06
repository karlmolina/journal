-- Your rating of an exercise (1 to 5 stars) and why. Keyed by the
-- exercise's name (trimmed, lowercased) so it works for built-in exercises,
-- your own, and ones you've only typed into a workout. Recommended exercises
-- favor the ones you rate highly and leave out the ones you rate 1 or 2.

create table public.exercise_ratings (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name_key text not null check (length(name_key) between 1 and 200),
  rating smallint not null check (rating between 1 and 5),
  reason text check (reason is null or length(reason) <= 2000),
  updated_at timestamptz not null default now(),
  primary key (user_id, name_key)
);

alter table public.exercise_ratings enable row level security;

create policy "Users can read their own exercise ratings"
  on public.exercise_ratings for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can add their own exercise ratings"
  on public.exercise_ratings for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can update their own exercise ratings"
  on public.exercise_ratings for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()))
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can delete their own exercise ratings"
  on public.exercise_ratings for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
