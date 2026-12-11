-- The unit picked for a food on the Meals tab, like coconut milk in cans
-- instead of cups: { "<item key>": "<unit>" }.

alter table public.meal_settings
  add column units jsonb not null default '{}'::jsonb;
