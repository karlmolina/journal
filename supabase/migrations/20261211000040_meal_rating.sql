-- Your 1 to 5 star rating of a recipe.

alter table public.meals
  add column rating smallint check (rating between 1 and 5);
