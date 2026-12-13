-- Staples: groceries you always want to have. Used up, they go back on the
-- grocery list instead of off the At home list.

alter table public.kitchen_items
  add column staple boolean not null default false;
