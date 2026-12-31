-- Assisted exercises (dips, pull-ups on a machine) log weight below 0.
alter table public.workout_sets drop constraint if exists workout_sets_weight_check;
