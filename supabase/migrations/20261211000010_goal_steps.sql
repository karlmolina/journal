-- How each goal will be reached, one step per entry (Goals tab).

alter table public.goals
  add column steps text[] not null default '{}'
    check (coalesce(array_length(steps, 1), 0) <= 50);
