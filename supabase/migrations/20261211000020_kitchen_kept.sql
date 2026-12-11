-- Where food at home is kept, so the At home list can be grouped by fridge,
-- freezer and cupboard. Null means the app guesses from the name and aisle.

alter table public.kitchen_items
  add column kept text check (kept in ('fridge', 'freezer', 'cupboard'));
