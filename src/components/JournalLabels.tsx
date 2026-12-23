import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import useDraft, { clearDraft } from "../hooks/useDraft";
import type { LabelInput } from "../hooks/useJournalLabels";
import {
  addWord,
  badPattern,
  labelRegex,
  normalizePattern,
  type JournalLabel,
  type ShownLabel,
} from "../functions/journalLabels";
import { fieldClass } from "./styles";

// A label's small tag under an entry; tapping it finds every entry with it.
export function LabelTag({
  label,
  onClick,
}: {
  label: ShownLabel;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={label.manual ? "Added by hand" : "Matched by its words"}
      className="rounded-sm border border-base-content/20 px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-base-content/65 dark:text-base-content/75 cursor-pointer hover:border-primary hover:text-primary"
    >
      {label.manual ? label.name : `#${label.name}`}
    </button>
  );
}

const CloseIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    width="18"
    height="18"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.5"
    strokeLinecap="round"
    strokeLinejoin="round"
  >
    <path d="M18 6 6 18" />
    <path d="m6 6 12 12" />
  </svg>
);

// A dialog over the page, from the bottom on phones.
function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  // On the body, above the journal's fixed frame and the notes button.
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/50 dark:bg-black/70 animate-fade-in p-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-md max-h-[85dvh] rounded-2xl bg-base-100 dark:bg-base-200 p-4 flex flex-col gap-3 shadow-xl ring-1 ring-base-content/10 animate-pop-in overflow-y-auto overscroll-contain"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="flex items-center gap-2">
          <h2 className="text-lg font-bold flex-1">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            className="btn btn-sm btn-ghost btn-circle"
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        {children}
      </section>
    </div>,
    document.body,
  );
}

// Which labels an entry has. Ones its words match are always on; the rest
// are put on or taken off by hand.
export function LabelPicker({
  text,
  labels,
  shown,
  onToggle,
  onManage,
  onClose,
}: {
  text: string;
  labels: JournalLabel[];
  shown: ShownLabel[];
  onToggle: (labelId: string, on: boolean) => void;
  onManage: () => void;
  onClose: () => void;
}) {
  return (
    <Sheet title="Labels" onClose={onClose}>
      <p className="font-serif text-base leading-snug line-clamp-3 text-base-content/75 dark:text-base-content/85">
        {text}
      </p>
      {labels.length === 0 ? (
        <p className="text-sm font-medium text-base-content/60 dark:text-base-content/75">
          No labels yet. Make one, like Sleep for entries that say sleep, slept
          or tired.
        </p>
      ) : (
        <ul className="flex flex-col">
          {labels.map((l) => {
            const on = shown.find((s) => s.id === l.id);
            const matched = !!on && !on.manual;
            return (
              <li key={l.id}>
                <label className="flex items-center gap-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    className="checkbox checkbox-sm checkbox-primary"
                    checked={!!on}
                    disabled={matched}
                    onChange={(e) => onToggle(l.id, e.target.checked)}
                  />
                  <span className="flex-1 font-semibold">{l.name}</span>
                  {matched && (
                    <span className="text-xs font-medium text-base-content/55 dark:text-base-content/70">
                      Matches its words
                    </span>
                  )}
                </label>
              </li>
            );
          })}
        </ul>
      )}
      <button
        type="button"
        className="btn btn-sm btn-ghost self-start font-bold text-primary px-1"
        onClick={onManage}
      >
        {labels.length === 0 ? "+ Make a label" : "Edit labels"}
      </button>
      <p className="text-xs font-medium text-base-content/55 dark:text-base-content/70">
        Tip: hold a word in any entry to add it to a label.
      </p>
    </Sheet>
  );
}

// A word held down in an entry: add it to one of your labels, or make a new
// label with it. The word can be changed first, like "walk" to "walk home".
export function WordToLabel({
  word,
  labels,
  onAddTo,
  onNew,
  onClose,
}: {
  word: string;
  labels: JournalLabel[];
  onAddTo: (label: JournalLabel, word: string) => Promise<boolean>;
  onNew: (name: string, word: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const [text, setText] = useState(word.toLowerCase());
  const [name, setName] = useDraft("label-word", "name", "");
  const [busy, setBusy] = useState(false);
  const w = text.trim();
  const has = (l: JournalLabel) =>
    addWord(l.pattern, w) === addWord(l.pattern, "");
  const run = async (save: () => Promise<boolean>) => {
    setBusy(true);
    const ok = await save();
    setBusy(false);
    if (ok) onClose();
  };

  return (
    <Sheet title="Add to a label" onClose={onClose}>
      <div className="flex flex-col gap-1">
        <input
          className={`${fieldClass} font-mono`}
          aria-label="Word"
          value={text}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
        />
        <p className="text-xs font-medium text-base-content/55 dark:text-base-content/70">
          Its other forms match too, like walked and walking for walk.
        </p>
      </div>
      {labels.length > 0 && (
        <ul className="flex flex-col gap-1.5">
          {labels.map((l) => (
            <li key={l.id}>
              <button
                type="button"
                disabled={busy || !w || has(l)}
                onClick={() => run(() => onAddTo(l, w))}
                className="w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left cursor-pointer bg-base-content/5 dark:bg-base-content/8 disabled:cursor-default disabled:opacity-60 transition active:scale-[0.99]"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="font-semibold">#{l.name}</span>
                  <span className="font-mono text-xs text-base-content/55 dark:text-base-content/70 truncate">
                    {l.pattern || "Put on by hand only"}
                  </span>
                </span>
                <span className="text-sm font-bold text-primary shrink-0">
                  {has(l) ? "Has it" : "+ Add"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex gap-2 border-t border-base-content/10 pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim() || !w) return;
          run(async () => {
            const ok = await onNew(name, w);
            if (ok) setName("");
            return ok;
          });
        }}
      >
        <input
          className={`${fieldClass} flex-1 min-w-0`}
          aria-label="New label name"
          placeholder="New label name"
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <button
          type="submit"
          className="btn btn-primary rounded-full font-bold px-4"
          disabled={busy || !name.trim() || !w}
        >
          Make label
        </button>
      </form>
    </Sheet>
  );
}

// Name and words of a label, for a new one or one being changed.
function LabelForm({
  scope,
  initial,
  sample,
  submitLabel,
  onSave,
  onCancel,
}: {
  scope: string;
  initial: LabelInput;
  // Loaded entries' text, to say how many the words match.
  sample: string[];
  submitLabel: string;
  onSave: (input: LabelInput) => Promise<boolean>;
  onCancel?: () => void;
}) {
  const [name, setName] = useDraft(scope, "name", initial.name);
  const [pattern, setPattern] = useDraft(scope, "pattern", initial.pattern);
  const [busy, setBusy] = useState(false);
  const bad = badPattern(normalizePattern(pattern));
  const re = bad ? null : labelRegex(normalizePattern(pattern));
  const matches = re ? sample.filter((t) => re.test(t)).length : 0;

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!name.trim() || bad) return;
        setBusy(true);
        const ok = await onSave({ name, pattern });
        setBusy(false);
        if (ok) {
          clearDraft(scope);
          setName(initial.name);
          setPattern(initial.pattern);
        }
      }}
    >
      <input
        className={fieldClass}
        aria-label="Label name"
        placeholder="Name, like Sleep"
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <input
        className={`${fieldClass} font-mono text-sm`}
        aria-label="Words that apply it"
        placeholder="Words: sleep, tired, work out"
        value={pattern}
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        onChange={(e) => setPattern(e.target.value)}
      />
      <p
        className={`text-xs font-medium ${bad ? "text-error" : "text-base-content/55 dark:text-base-content/70"}`}
      >
        {bad
          ? "Those words can't be read as a pattern. Check the brackets."
          : re
            ? `Matches ${matches} of the ${sample.length} entries loaded here. Each word matches its other forms too (work out: worked out, working out). End one with * for any ending, like bed*.`
            : "No words: you put this label on entries yourself."}
      </p>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <button
            type="button"
            className="btn btn-sm btn-ghost rounded-full font-bold"
            onClick={() => {
              clearDraft(scope);
              onCancel();
            }}
          >
            Cancel
          </button>
        )}
        <button
          type="submit"
          className="btn btn-sm btn-primary rounded-full font-bold px-4"
          disabled={busy || !name.trim() || bad}
        >
          {submitLabel}
        </button>
      </div>
    </form>
  );
}

// Make, change and delete labels.
export function LabelManager({
  labels,
  sample,
  error,
  onAdd,
  onUpdate,
  onDelete,
  onClose,
}: {
  labels: JournalLabel[];
  sample: string[];
  error: string | null;
  onAdd: (input: LabelInput) => Promise<boolean>;
  onUpdate: (label: JournalLabel, input: LabelInput) => Promise<boolean>;
  onDelete: (label: JournalLabel) => void;
  onClose: () => void;
}) {
  const [editing, setEditing] = useDraft<string | null>(
    "journal-labels",
    "editing",
    null,
  );
  return (
    <Sheet title="Labels" onClose={onClose}>
      <p className="text-sm font-medium text-base-content/60 dark:text-base-content/75">
        A label goes on every entry with one of its words. You can also put one
        on any entry yourself.
      </p>
      {labels.length > 0 && (
        <ul className="flex flex-col divide-y divide-base-content/10">
          {labels.map((l) => (
            <li key={l.id} className="py-2">
              {editing === l.id ? (
                <LabelForm
                  scope={`journal-labels:${l.id}`}
                  initial={{ name: l.name, pattern: l.pattern }}
                  sample={sample}
                  submitLabel="Save"
                  onSave={async (input) => {
                    const ok = await onUpdate(l, input);
                    if (ok) setEditing(null);
                    return ok;
                  }}
                  onCancel={() => setEditing(null)}
                />
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    className="flex-1 min-w-0 text-left cursor-pointer"
                    aria-label={`Edit ${l.name}`}
                    onClick={() => setEditing(l.id)}
                  >
                    <p className="font-semibold">{l.name}</p>
                    <p className="font-mono text-xs text-base-content/55 dark:text-base-content/70 truncate">
                      {l.pattern || "Put on by hand only"}
                    </p>
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost font-bold text-error"
                    onClick={() => onDelete(l)}
                  >
                    Delete
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-col gap-2 border-t border-base-content/10 pt-3">
        <h3 className="font-bold text-sm">New label</h3>
        <LabelForm
          scope="journal-labels:new"
          initial={{ name: "", pattern: "" }}
          sample={sample}
          submitLabel="Add label"
          onSave={onAdd}
        />
      </div>
      {error && <p className="text-sm text-error">{error}</p>}
    </Sheet>
  );
}

// Above the search field: tap a label to see every entry with it.
export function LabelFilter({
  labels,
  selected,
  onSelect,
  onManage,
}: {
  labels: JournalLabel[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onManage: () => void;
}) {
  return (
    <div
      className="flex gap-1.5 overflow-x-auto scrollbar-none pt-3 -mb-1 px-1"
      role="group"
      aria-label="Labels"
    >
      {labels.map((l) => (
        <button
          key={l.id}
          type="button"
          aria-pressed={selected === l.id}
          onClick={() => onSelect(selected === l.id ? null : l.id)}
          className={`shrink-0 rounded-sm border px-2 py-1 font-mono text-xs font-medium uppercase tracking-[0.06em] cursor-pointer ${
            selected === l.id
              ? "border-primary bg-primary text-primary-content"
              : "border-base-content/20 text-base-content/70 dark:text-base-content/80"
          }`}
        >
          #{l.name}
        </button>
      ))}
      <button
        type="button"
        onClick={onManage}
        className="shrink-0 px-2 py-1 text-xs font-bold text-primary cursor-pointer"
      >
        {labels.length === 0 ? "+ Labels" : "Edit labels"}
      </button>
    </div>
  );
}
