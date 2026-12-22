import { useCallback, useEffect, useState } from "react";
import { supabase } from "../supabase";
import { readUserCache, writeUserCache } from "../functions/userCache";
import { notDeleted, queueDelete } from "../functions/undoDelete";
import { reportError } from "../functions/reportError";
import {
  normalizePattern,
  patternSource,
  type EntryLabel,
  type JournalLabel,
} from "../functions/journalLabels";
import {
  toEntry,
  type EntryRow,
  type Entry,
} from "../functions/journalEntries";

const CACHE_KEY = "journal_labels";
const TABLE = "journal_labels";

interface Cached {
  labels: JournalLabel[];
  manual: EntryLabel[];
}

const byName = (labels: JournalLabel[]) =>
  [...labels].sort((a, b) => a.name.localeCompare(b.name));

export type LabelInput = Pick<JournalLabel, "name" | "pattern">;

// Your journal labels and the ones you put on entries by hand.
export default function useJournalLabels(userId?: string) {
  const [data, setData] = useState<Cached>(() =>
    userId
      ? readUserCache<Cached>(CACHE_KEY, userId, { labels: [], manual: [] })
      : { labels: [], manual: [] },
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (userId) writeUserCache(CACHE_KEY, userId, data);
  }, [userId, data]);

  const fail = useCallback((message: string, err: unknown) => {
    reportError(err, message);
    setError(message);
  }, []);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    Promise.all([
      supabase.from(TABLE).select("id, name, pattern, created_at"),
      supabase.from("entry_labels").select("entry_id, label_id"),
    ]).then(([labels, manual]) => {
      if (cancelled) return;
      const err = labels.error ?? manual.error;
      if (err) return fail("Couldn't load your labels.", err);
      setData({
        labels: byName(
          (labels.data as JournalLabel[]).filter(notDeleted(TABLE)),
        ),
        manual: manual.data as EntryLabel[],
      });
    });
    return () => {
      cancelled = true;
    };
  }, [userId, fail]);

  const addLabel = useCallback(
    async (input: LabelInput) => {
      const label: JournalLabel = {
        id: crypto.randomUUID(),
        name: input.name.trim(),
        pattern: normalizePattern(input.pattern),
        created_at: new Date().toISOString(),
      };
      setError(null);
      setData((d) => ({ ...d, labels: byName([...d.labels, label]) }));
      const { error } = await supabase
        .from(TABLE)
        .insert({ id: label.id, name: label.name, pattern: label.pattern });
      if (error) {
        setData((d) => ({
          ...d,
          labels: d.labels.filter((l) => l.id !== label.id),
        }));
        fail("Couldn't save that label.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const updateLabel = useCallback(
    async (before: JournalLabel, input: LabelInput) => {
      const after: JournalLabel = {
        ...before,
        name: input.name.trim(),
        pattern: normalizePattern(input.pattern),
      };
      const put = (l: JournalLabel) =>
        setData((d) => ({
          ...d,
          labels: byName(d.labels.map((x) => (x.id === l.id ? l : x))),
        }));
      setError(null);
      put(after);
      const { error } = await supabase
        .from(TABLE)
        .update({ name: after.name, pattern: after.pattern })
        .eq("id", before.id);
      if (error) {
        put(before);
        fail("Couldn't save that label.", error);
        return false;
      }
      return true;
    },
    [fail],
  );

  const deleteLabel = useCallback(
    (label: JournalLabel) => {
      let removed: EntryLabel[] = [];
      setData((d) => {
        removed = d.manual.filter((m) => m.label_id === label.id);
        return {
          labels: d.labels.filter((l) => l.id !== label.id),
          manual: d.manual.filter((m) => m.label_id !== label.id),
        };
      });
      queueDelete({
        message: `Label "${label.name}" deleted`,
        rows: [`${TABLE}:${label.id}`],
        commit: () => supabase.from(TABLE).delete().eq("id", label.id),
        undo: () =>
          setData((d) => ({
            labels: byName([
              ...d.labels.filter((l) => l.id !== label.id),
              label,
            ]),
            manual: [...d.manual, ...removed],
          })),
        onError: (err) => fail("Couldn't delete the label.", err),
      });
    },
    [fail],
  );

  // Puts a label on an entry by hand, or takes it off.
  const setManual = useCallback(
    async (entryId: string, labelId: string, on: boolean) => {
      const link = { entry_id: entryId, label_id: labelId };
      const without = (list: EntryLabel[]) =>
        list.filter((m) => m.entry_id !== entryId || m.label_id !== labelId);
      const apply = (add: boolean) =>
        setData((d) => ({
          ...d,
          manual: add ? [...without(d.manual), link] : without(d.manual),
        }));
      setError(null);
      apply(on);
      const { error } = on
        ? await supabase.from("entry_labels").insert(link)
        : await supabase
            .from("entry_labels")
            .delete()
            .eq("entry_id", entryId)
            .eq("label_id", labelId);
      if (error) {
        apply(!on);
        fail("Couldn't change that entry's labels.", error);
      }
    },
    [fail],
  );

  // Every entry with a label, newest first, from the database (not only the
  // entries loaded on the page).
  const entriesWith = useCallback(
    async (label: JournalLabel): Promise<Entry[] | null> => {
      const { data, error } = await supabase.rpc("entries_with_label", {
        label: label.id,
        regex: patternSource(label.pattern),
      });
      if (error) {
        fail("Couldn't find entries with that label.", error);
        return null;
      }
      return (data as EntryRow[]).map(toEntry);
    },
    [fail],
  );

  return {
    labels: data.labels,
    manual: data.manual,
    error,
    addLabel,
    updateLabel,
    deleteLabel,
    setManual,
    entriesWith,
  };
}
