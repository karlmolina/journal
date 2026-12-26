import React, {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  useCallback,
} from "react";
import { supabase } from "../supabase";
import TopBar from "../components/TopBar";
import JournalEntry from "../components/JournalEntry";
import JournalSearchBar from "../components/JournalSearchBar";
import { useAuth } from "../context/AuthContext";
import useVisualViewport from "../hooks/useVisualViewport";
import useBottomDock from "../hooks/useBottomDock";
import signOut from "../functions/signOut";
import { reportError } from "../functions/reportError";
import {
  readCache,
  readDraft,
  readPending,
  toEntry,
  writeCache,
  writeDraft,
  writePending,
  type Entry,
} from "../functions/journalEntries";
import useEntrySearch from "../hooks/useEntrySearch";
import useJournalLabels from "../hooks/useJournalLabels";
import {
  LabelFilter,
  LabelManager,
  LabelPicker,
  WordToLabel,
} from "../components/JournalLabels";
import {
  addWord,
  highlightMatches,
  labelsFor,
} from "../functions/journalLabels";
import type { SearchResult } from "../functions/journalEntries";

const ENTRY_LIMIT = 10;
const PLACEHOLDERS = [
  "What happened today?",
  "How's it going today?",
  "How are you feeling today?",
];

function EmptyState({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="h-full flex flex-col items-center justify-center text-center px-6 gap-1">
      <p className="text-lg font-bold">{title}</p>
      <p className="text-sm font-medium text-base-content/55">{hint}</p>
    </div>
  );
}

export default function Journal() {
  const { user } = useAuth();
  const userId = user?.id;
  useVisualViewport();
  // Seeded synchronously so cached entries are in the very first paint.
  const [entries, setEntries] = useState<Entry[]>(() =>
    userId ? readCache(userId) : [],
  );
  // Newest first, like `entries`; shown above them until the insert succeeds.
  const [pending, setPending] = useState<Entry[]>(() =>
    userId ? readPending(userId) : [],
  );
  // Ids whose save failed this session, shown with a retry button.
  const [failed, setFailed] = useState<Set<string>>(new Set());
  const [text, setText] = useState(() => (userId ? readDraft(userId) : ""));
  // A fresh load refreshes cached entries quietly; only older pages (or an
  // empty cache) show the spinner.
  const [loading, setLoading] = useState<false | "refresh" | "older">(false);
  const [hasMore, setHasMore] = useState(true);
  const observer = useRef<IntersectionObserver | null>(null);
  const latestRequest = useRef(0);
  // Scroll bookkeeping: the newest entry is at the bottom, so we jump there on
  // first render / new entry, and keep position steady when older ones load
  // above (the list's height and scroll from just before they went in).
  const scrollToBottom = useRef(true);
  const keepPlace = useRef<{ height: number; top: number } | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const dockRef = useRef<HTMLDivElement>(null);
  useBottomDock(dockRef);
  const [showJumpDown, setShowJumpDown] = useState(false);
  const {
    searchText,
    setSearchText,
    results,
    setResults,
    searching,
    handleSearch,
    clearSearchText,
  } = useEntrySearch();
  const [searchOpen, setSearchOpen] = useState(false);
  const {
    labels,
    manual,
    error: labelError,
    addLabel,
    updateLabel,
    deleteLabel,
    setManual,
    entriesWith,
  } = useJournalLabels(userId);
  // The label being searched for, and every entry with it.
  const [labelFilter, setLabelFilter] = useState<string | null>(null);
  const [labelResults, setLabelResults] = useState<SearchResult[] | null>(null);
  // The entry whose labels are being picked, and the labels editor.
  const [pickerFor, setPickerFor] = useState<Entry | null>(null);
  const [managing, setManaging] = useState(false);
  // A word held down in an entry, to add to a label.
  const [pickedWord, setPickedWord] = useState<string | null>(null);
  const shownResults = labelFilter ? labelResults : results;
  // The entry box is a compact one-row pill until focused or non-empty.
  const [focused, setFocused] = useState(false);
  // Picked once per page load so the prompt stays steady while typing.
  const [placeholder] = useState(
    () => PLACEHOLDERS[Math.floor(Math.random() * PLACEHOLDERS.length)],
  );
  const expanded = focused || text !== "";

  const loadEntries = useCallback(
    async (cursor?: string) => {
      if (!userId) return;
      // Only a fresh (cursorless) load invalidates in-flight requests.
      const requestId = cursor
        ? latestRequest.current
        : ++latestRequest.current;
      setLoading(cursor ? "older" : "refresh");

      let q = supabase
        .from("entries")
        .select("id, text, created_at")
        .order("created_at", { ascending: false })
        .limit(ENTRY_LIMIT);
      if (cursor) q = q.lt("created_at", cursor);

      const { data, error } = await q;
      setLoading(false);
      if (error) {
        reportError(error, "Journal");
        return;
      }

      // A fresh load started after this one; its result supersedes ours.
      if (requestId !== latestRequest.current) return;

      const newEntries = data.map(toEntry);
      const el = scrollRef.current;
      if (cursor && el)
        keepPlace.current = {
          height: el.scrollHeight,
          top: el.scrollTop,
        };
      setEntries((prev) => {
        let updated: Entry[];
        if (cursor) {
          const seen = new Set(prev.map((e) => e.id));
          updated = [...prev, ...newEntries.filter((e) => !seen.has(e.id))];
        } else {
          // The newest page, fresh, then the older cached entries past it,
          // so a refresh never shrinks the list you may be scrolling through.
          const oldest = newEntries[newEntries.length - 1]?.createdAt;
          const fresh = new Set(newEntries.map((e) => e.id));
          updated =
            newEntries.length < ENTRY_LIMIT || !oldest
              ? newEntries
              : [
                  ...newEntries,
                  ...prev.filter(
                    (e) => !fresh.has(e.id) && e.createdAt < oldest,
                  ),
                ];
        }
        writeCache(userId, updated);
        return updated;
      });
      if (cursor || newEntries.length < ENTRY_LIMIT)
        setHasMore(newEntries.length === ENTRY_LIMIT);
    },
    [userId],
  );

  const updatePending = useCallback(
    (update: (prev: Entry[]) => Entry[]) => {
      if (!userId) return;
      setPending((prev) => {
        const updated = update(prev);
        writePending(userId, updated);
        return updated;
      });
    },
    [userId],
  );

  // Inserts with the entry's client-generated id, so retrying one that already
  // reached the database (e.g. the page reloaded before the reply) is a no-op.
  const saving = useRef(new Set<string>());
  const saveEntry = useCallback(
    async (entry: Entry) => {
      if (!userId || saving.current.has(entry.id)) return;
      saving.current.add(entry.id);
      setFailed((prev) => {
        const next = new Set(prev);
        next.delete(entry.id);
        return next;
      });
      const { data, error } = await supabase
        .from("entries")
        .upsert(
          { id: entry.id, text: entry.text },
          { onConflict: "id", ignoreDuplicates: true },
        )
        .select("id, text, created_at");
      saving.current.delete(entry.id);
      if (error) {
        reportError(error, "Journal");
        setFailed((prev) => new Set(prev).add(entry.id));
        return;
      }
      // An already-saved duplicate returns no row; the next refresh has it.
      const saved = data[0] ? toEntry(data[0]) : null;
      if (saved)
        setEntries((prev) => {
          if (prev.some((e) => e.id === saved.id)) return prev;
          const updated = [saved, ...prev];
          writeCache(userId, updated);
          return updated;
        });
      updatePending((prev) => prev.filter((e) => e.id !== entry.id));
    },
    [userId, updatePending],
  );

  // Show cached entries and draft instantly, retry unsaved entries, then
  // refresh from Supabase.
  const loadedFor = useRef(userId);
  useEffect(() => {
    if (!userId) return;
    scrollToBottom.current = true;
    // State was seeded from this user's cache on mount; only re-read on change.
    if (loadedFor.current !== userId) {
      loadedFor.current = userId;
      setEntries(readCache(userId));
      setPending(readPending(userId));
      setText(readDraft(userId));
    }
    setHasMore(true);
    readPending(userId).forEach(saveEntry);
    loadEntries();
  }, [userId, loadEntries, saveEntry]);

  const toggleSearch = () => {
    if (searchOpen) {
      clearSearchText();
      setLabelFilter(null);
    }
    setSearchOpen(!searchOpen);
  };

  // Searching for a label opens search, with every entry that has it.
  const selectLabel = (id: string | null) => {
    setLabelFilter(id);
    setLabelResults(null);
    if (id) {
      clearSearchText();
      setSearchOpen(true);
    }
  };

  // Looked up again when labels change, e.g. one put on an entry by hand.
  useEffect(() => {
    if (!labelFilter) return;
    let cancelled = false;
    const label = labels.find((l) => l.id === labelFilter);
    if (!label) {
      setLabelFilter(null);
      return;
    }
    entriesWith(label).then((found) => {
      if (cancelled || !found) return;
      setLabelResults(
        found.map((e) => ({
          ...e,
          highlighted: highlightMatches(e.text, label.pattern),
        })),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [labelFilter, labels, manual, entriesWith]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const place = keepPlace.current;
    keepPlace.current = null;
    if (scrollToBottom.current && entries.length + pending.length > 0) {
      scrollToBottom.current = false;
      el.scrollTop = el.scrollHeight;
    } else if (place) {
      // Only set it when the browser didn't already keep the place itself:
      // setting the scroll stops a fling mid-swipe, which feels like a jump.
      const want = place.top + el.scrollHeight - place.height;
      if (Math.abs(el.scrollTop - want) > 1) el.scrollTop = want;
    }
  }, [entries, pending]);

  // Grow the entry box with its content (up to its max-height). Browsers with
  // `field-sizing: content` do this in CSS; others measure the textarea here.
  const resizeTextarea = useCallback(() => {
    const el = textareaRef.current;
    if (!el || CSS.supports("field-sizing", "content")) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, []);

  useLayoutEffect(resizeTextarea, [text, searchOpen, resizeTextarea]);

  // Search results are bottom-anchored like the journal: newest nearest the input.
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && shownResults) el.scrollTop = el.scrollHeight;
  }, [shownResults]);

  // Whether the list is scrolled to the newest entry, so it can stay there
  // when the list gets shorter (keyboard opening, entry box expanding).
  const atBottom = useRef(true);
  // While the keyboard opens the list shrinks over several frames, and the
  // scroll events from our own re-pinning can land after a further shrink and
  // read as "not at the bottom". Focusing the entry box from the bottom holds
  // the newest entry in view until things settle, unless the user scrolls.
  const pinUntil = useRef(0);

  const pinToBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el && (atBottom.current || performance.now() < pinUntil.current))
      el.scrollTop = el.scrollHeight;
  }, []);

  const handleListScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    atBottom.current = distance < 8 || performance.now() < pinUntil.current;
    setShowJumpDown(distance > 200);
  };

  // A drag or wheel on the list means the user wants to move, so let go.
  const releasePin = () => {
    pinUntil.current = 0;
  };

  const holdBottomOnFocus = () => {
    const el = scrollRef.current;
    if (!el || shownResults) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (!atBottom.current && distance >= 8) return;
    atBottom.current = true;
    pinUntil.current = performance.now() + 1000;
    el.scrollTop = el.scrollHeight;
  };

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(pinToBottom);
    ro.observe(el);
    // iOS moves and resizes the visual viewport as the keyboard animates in.
    const vv = window.visualViewport;
    vv?.addEventListener("resize", pinToBottom);
    vv?.addEventListener("scroll", pinToBottom);
    return () => {
      ro.disconnect();
      vv?.removeEventListener("resize", pinToBottom);
      vv?.removeEventListener("scroll", pinToBottom);
    };
  }, [pinToBottom]);

  const jumpToBottom = () => {
    scrollRef.current?.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: "smooth",
    });
  };

  // --- Infinite scroll observer (fires at the top: older entries load upward) ---
  const lastEntryRef = useCallback(
    (node: HTMLDivElement | null) => {
      if (loading) return;
      if (observer.current) observer.current.disconnect();
      // Starts loading well before the top, so a swipe up doesn't run
      // into the end of the list and wait there.
      observer.current = new IntersectionObserver(
        (observed) => {
          if (observed[0].isIntersecting && hasMore && entries.length > 0) {
            loadEntries(entries[entries.length - 1].createdAt);
          }
        },
        { root: scrollRef.current, rootMargin: "1000px 0px 0px 0px" },
      );
      if (node) observer.current.observe(node);
    },
    [loading, hasMore, entries, loadEntries],
  );

  const updateText = (value: string) => {
    setText(value);
    if (userId) writeDraft(userId, value);
  };

  // Add new entry: show it right away and save in the background. It stays in
  // the pending list (and localStorage) until the insert succeeds.
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || !userId) return;

    const entry: Entry = {
      id: crypto.randomUUID(),
      text: trimmed,
      createdAt: new Date().toISOString(),
    };
    updatePending((prev) => [entry, ...prev]);
    updateText("");
    // Clearing the text disables the send button, which drops focus without a
    // blur event, so the box would otherwise stay expanded.
    if (document.activeElement !== textareaRef.current) setFocused(false);
    scrollToBottom.current = true;
    saveEntry(entry);
  };

  // A pending entry the refresh already returned was saved by an earlier visit.
  const savedIds = new Set(entries.map((e) => e.id));
  const unsaved = pending.filter((e) => !savedIds.has(e.id));

  return (
    // Fixed to the visible area so the page itself never scrolls: the entry
    // list is the only scroller and the top bar stays put when the keyboard opens.
    <div className="fixed inset-x-0 top-(--vv-top,0px) h-(--vv-height,100dvh) max-w-xl mx-auto px-2 sm:px-6 flex flex-col">
      <TopBar
        userPhoto={
          user?.user_metadata?.avatar_url ?? user?.user_metadata?.picture
        }
        onSignOut={() => signOut(userId)}
      />

      <div className="relative flex-1 min-h-0 animate-fade-in">
        <div
          ref={scrollRef}
          onScroll={handleListScroll}
          onTouchMove={releasePin}
          onWheel={releasePin}
          className="h-full overflow-y-auto overscroll-contain scrollbar-none"
        >
          {loading && entries.length === 0 && !shownResults && (
            <div className="flex justify-center py-4 text-base-content/40">
              <span className="loading loading-spinner loading-md"></span>
            </div>
          )}

          {labelFilter && !labelResults ? (
            <div className="flex justify-center py-4 text-base-content/40">
              <span className="loading loading-spinner loading-md"></span>
            </div>
          ) : shownResults ? (
            <div className="flex flex-col pb-1">
              {shownResults.length === 0 && (labelFilter || !searching) ? (
                <EmptyState
                  title="No matching entries"
                  hint={
                    labelFilter
                      ? "No entries have this label yet."
                      : "Try a different word or phrase."
                  }
                />
              ) : (
                [...shownResults]
                  .reverse()
                  .map((entry) => (
                    <JournalEntry
                      key={entry.id}
                      text={entry.text}
                      highlighted={entry.highlighted}
                      createdAt={new Date(entry.createdAt)}
                      labels={labelsFor(entry, labels, manual)}
                      onLabel={selectLabel}
                      onEditLabels={() => setPickerFor(entry)}
                      onPickWord={setPickedWord}
                    />
                  ))
              )}
            </div>
          ) : entries.length === 0 && unsaved.length === 0 && !loading ? (
            <EmptyState
              title="Nothing here yet"
              hint="Write your first entry below. Only you can see it."
            />
          ) : (
            <div className="flex flex-col pb-1">
              {[...entries].reverse().map((entry, i) => (
                <JournalEntry
                  key={entry.id}
                  text={entry.text}
                  createdAt={new Date(entry.createdAt)}
                  refProp={i === 0 ? lastEntryRef : undefined}
                  labels={labelsFor(entry, labels, manual)}
                  onLabel={selectLabel}
                  onEditLabels={() => setPickerFor(entry)}
                  onPickWord={setPickedWord}
                />
              ))}
              {[...unsaved].reverse().map((entry) => (
                <JournalEntry
                  key={entry.id}
                  text={entry.text}
                  createdAt={new Date(entry.createdAt)}
                  status={failed.has(entry.id) ? "failed" : "saving"}
                  onRetry={() => saveEntry(entry)}
                />
              ))}
            </div>
          )}
        </div>
        {/* Over the list, not in it, so it doesn't push the entries down. */}
        {loading === "older" && !shownResults && (
          <div className="pointer-events-none absolute inset-x-0 top-2 flex justify-center text-base-content/40">
            <span className="loading loading-spinner loading-md"></span>
          </div>
        )}
        {showJumpDown && !shownResults && (
          <button
            type="button"
            onClick={jumpToBottom}
            aria-label="Scroll to latest entry"
            className="btn btn-circle btn-primary absolute bottom-3 left-1/2 -translate-x-1/2 shadow-lg active:scale-95 transition animate-fade-in"
          >
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 5v14" />
              <path d="m19 12-7 7-7-7" />
            </svg>
          </button>
        )}
      </div>

      <div ref={dockRef} className="shrink-0">
        {searchOpen ? (
          <>
            <LabelFilter
              labels={labels}
              selected={labelFilter}
              onSelect={selectLabel}
              onManage={() => setManaging(true)}
            />
            <JournalSearchBar
              text={searchText}
              searching={searching}
              onChange={(value) => {
                setSearchText(value);
                if (!value) setResults(null);
                // Typing searches words instead of the label.
                if (value) setLabelFilter(null);
              }}
              onSubmit={handleSearch}
              onClear={clearSearchText}
              onClose={toggleSearch}
            />
          </>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="shrink-0 bg-base-100 pt-4 pb-[calc(var(--safe-bottom)+1rem)] sm:pt-10 sm:pb-[calc(var(--safe-bottom)+2.5rem)]"
          >
            <div
              className={`bg-base-content/8 rounded-3xl flex flex-wrap items-center transition-[padding] duration-150 focus-within:bg-base-content/10 ${
                expanded ? "px-3 pt-4 pb-3 sm:px-4 sm:pt-5 sm:pb-4" : "p-2"
              }`}
              onPointerDown={holdBottomOnFocus}
              onFocus={() => {
                holdBottomOnFocus();
                setFocused(true);
              }}
              onBlur={(e) => {
                if (e.currentTarget.contains(e.relatedTarget)) return;
                setFocused(false);
                // Drop stray blank lines so the box collapses to one row.
                if (!text.trim()) updateText("");
              }}
            >
              <button
                type="button"
                className={`btn btn-ghost btn-circle${expanded ? " mr-auto" : ""}`}
                onClick={toggleSearch}
                aria-label="Search entries"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="11" cy="11" r="7" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </button>
              <textarea
                id="journal-entry"
                ref={textareaRef}
                rows={1}
                className={`block max-h-64 resize-none [field-sizing:content] bg-transparent border-0 outline-none px-2 font-serif text-lg text-base-content/90 dark:text-[color-mix(in_oklab,var(--color-base-content),white_45%)] leading-snug placeholder:text-base-content/50 ${
                  expanded ? "order-first basis-full mb-3" : "flex-1 min-w-0"
                }`}
                placeholder={placeholder}
                value={text}
                onChange={(e) => updateText(e.target.value)}
                onFocus={resizeTextarea}
              />
              {/* Tapping it leaves the keyboard up: otherwise the tap takes
                  focus from the box, the keyboard drops and the bar comes
                  back, the button moves out from under the finger, and the
                  first tap only closed the keyboard. */}
              <button
                type="submit"
                className="btn btn-primary btn-circle transition active:scale-95"
                onMouseDown={(e) => e.preventDefault()}
                disabled={!text.trim()}
                aria-label="Add entry"
              >
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M12 19V5" />
                  <path d="m5 12 7-7 7 7" />
                </svg>
              </button>
            </div>
          </form>
        )}
      </div>
      {pickerFor && (
        <LabelPicker
          text={pickerFor.text}
          labels={labels}
          shown={labelsFor(pickerFor, labels, manual)}
          onToggle={(labelId, on) => setManual(pickerFor.id, labelId, on)}
          onManage={() => setManaging(true)}
          onClose={() => setPickerFor(null)}
        />
      )}
      {pickedWord && (
        <WordToLabel
          key={pickedWord}
          word={pickedWord}
          labels={labels}
          onAddTo={(label, word) =>
            updateLabel(label, {
              name: label.name,
              pattern: addWord(label.pattern, word),
            })
          }
          onNew={(name, word) => addLabel({ name, pattern: word })}
          onClose={() => setPickedWord(null)}
        />
      )}
      {managing && (
        <LabelManager
          labels={labels}
          sample={entries.map((e) => e.text)}
          error={labelError}
          onAdd={addLabel}
          onUpdate={updateLabel}
          onDelete={deleteLabel}
          onClose={() => setManaging(false)}
        />
      )}
    </div>
  );
}
