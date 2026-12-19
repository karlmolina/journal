-- Labels on journal entries. A label applies itself to every entry whose
-- text matches its pattern (a case-insensitive regex, like
-- "sleep|slept|tired"), and can be put on any entry by hand.

create table public.journal_labels (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  -- Empty for a label that's only put on by hand.
  pattern text not null default '' check (length(pattern) <= 500),
  created_at timestamptz not null default now()
);

create index journal_labels_user_id_idx on public.journal_labels (user_id, created_at);

alter table public.journal_labels enable row level security;

create policy "Users can read their own journal labels"
  on public.journal_labels for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can add their own journal labels"
  on public.journal_labels for insert to authenticated
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can update their own journal labels"
  on public.journal_labels for update to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()))
  with check ((select auth.uid()) = user_id and (select public.is_member()));
create policy "Users can delete their own journal labels"
  on public.journal_labels for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));

-- Labels put on entries by hand.
create table public.entry_labels (
  entry_id uuid not null references public.entries (id) on delete cascade,
  label_id uuid not null references public.journal_labels (id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (entry_id, label_id)
);

create index entry_labels_user_id_idx on public.entry_labels (user_id);
create index entry_labels_label_id_idx on public.entry_labels (label_id);

alter table public.entry_labels enable row level security;

create policy "Users can read their own entry labels"
  on public.entry_labels for select to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));
-- Only on your own entries, with your own labels.
create policy "Users can label their own entries"
  on public.entry_labels for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and (select public.is_member())
    and exists (
      select 1 from public.entries e
      where e.id = entry_id and e.user_id = (select auth.uid())
    )
    and exists (
      select 1 from public.journal_labels l
      where l.id = label_id and l.user_id = (select auth.uid())
    )
  );
create policy "Users can unlabel their own entries"
  on public.entry_labels for delete to authenticated
  using ((select auth.uid()) = user_id and (select public.is_member()));

-- Your entries with a label, newest first: those it matches and those it
-- was put on by hand. JavaScript's \b word boundary is Postgres's \y. A
-- pattern Postgres can't read matches nothing, leaving the hand-put ones.
create function public.entries_with_label(label uuid, match_count int default 500)
returns table (id uuid, text text, created_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  p text;
begin
  select replace(l.pattern, '\b', '\y') into p
  from public.journal_labels l
  where l.id = label;

  begin
    return query
      select e.id, e.text, e.created_at
      from public.entries e
      where (coalesce(p, '') <> '' and e.text ~* p)
        or exists (
          select 1 from public.entry_labels el
          where el.entry_id = e.id and el.label_id = label
        )
      order by e.created_at desc
      limit match_count;
  exception when invalid_regular_expression then
    return query
      select e.id, e.text, e.created_at
      from public.entries e
      join public.entry_labels el on el.entry_id = e.id and el.label_id = label
      order by e.created_at desc
      limit match_count;
  end;
end;
$$;
