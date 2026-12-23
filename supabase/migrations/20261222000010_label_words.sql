-- Label words are a comma list now ("sleep, tired, work out"), and the app
-- turns them into a regex that also matches each word's other forms. Old
-- "a|b|c" lists of plain words become "a, b, c"; real regexes stay as they are.
update public.journal_labels
set pattern = regexp_replace(trim(pattern), '\s*\|\s*', ', ', 'g')
where pattern ~ '\|'
  and pattern !~ '[\\()\[\]^$*+?{}.]';

-- The app passes the regex it built from the label's words; without one the
-- stored pattern is used as before. JavaScript's \b word boundary is
-- Postgres's \y. A regex Postgres can't read matches nothing, leaving the
-- entries the label was put on by hand.
drop function if exists public.entries_with_label(uuid, int);
create function public.entries_with_label(
  label uuid,
  match_count int default 500,
  regex text default null
)
returns table (id uuid, text text, created_at timestamptz)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  p text;
begin
  if regex is not null then
    p := replace(regex, '\b', '\y');
  else
    select replace(l.pattern, '\b', '\y') into p
    from public.journal_labels l
    where l.id = label;
  end if;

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
