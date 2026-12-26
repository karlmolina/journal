import {
  useRef,
  type MouseEvent as RMouseEvent,
  type PointerEvent as RPointerEvent,
} from "react";
import formatDate from "../functions/formatDate";
import type { ShownLabel } from "../functions/journalLabels";
import { LabelTag } from "./JournalLabels";
import { claimHold } from "../functions/holdNote";

// The database wraps search matches in these private-use characters.
const MATCH_START = "\ue000";
const MATCH_END = "\ue001";

function renderHighlighted(highlighted: string) {
  // Splitting on a capture group puts the matched text at odd indexes.
  return highlighted
    .split(new RegExp(`${MATCH_START}(.*?)${MATCH_END}`, "gs"))
    .map((part, i) =>
      i % 2 === 1 ? (
        <mark
          key={i}
          className="bg-primary/30 text-inherit font-semibold rounded-sm px-0.5"
        >
          {part}
        </mark>
      ) : (
        part
      ),
    );
}

const WORD_CHAR = /[\p{L}\p{N}'’-]/u;

// The word under a point on the screen, or null when it's not on one.
function wordAt(x: number, y: number): string | null {
  let node: Node | null = null;
  let offset = 0;
  const doc = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number,
    ) => { offsetNode: Node; offset: number } | null;
  };
  if (doc.caretPositionFromPoint) {
    const at = doc.caretPositionFromPoint(x, y);
    if (at) {
      node = at.offsetNode;
      offset = at.offset;
    }
  } else if (document.caretRangeFromPoint) {
    const at = document.caretRangeFromPoint(x, y);
    if (at) {
      node = at.startContainer;
      offset = at.startOffset;
    }
  }
  if (!node || node.nodeType !== Node.TEXT_NODE) return null;
  const text = node.textContent ?? "";
  let start = offset;
  let end = offset;
  while (start > 0 && WORD_CHAR.test(text[start - 1])) start--;
  while (end < text.length && WORD_CHAR.test(text[end])) end++;
  const word = text.slice(start, end).replace(/^['’-]+|['’-]+$/g, "");
  return word || null;
}

const HOLD_MS = 450;

// A double-click waits this long after its first click.
const TAP_MS = 260;

// Holding a finger on a word (or double-clicking it with a mouse) hands it
// to `onWord`. Moving or scrolling lets go. A plain tap anywhere on the
// entry calls `onTap`, unless it was the end of a hold or half of a
// double-click, or it landed on a button.
function useHoldWord(onWord?: (word: string) => void, onTap?: () => void) {
  const hold = useRef<{ timer: number; x: number; y: number } | null>(null);
  const held = useRef(false);
  const tap = useRef<number | null>(null);
  const cancel = () => {
    if (hold.current) window.clearTimeout(hold.current.timer);
    hold.current = null;
  };
  const tapProps = onTap
    ? {
        onClick: (e: RMouseEvent) => {
          if (held.current) {
            held.current = false;
            return;
          }
          if ((e.target as HTMLElement).closest("button, a")) return;
          // Selecting text isn't a tap.
          if (String(window.getSelection() ?? "").trim()) return;
          if (tap.current) window.clearTimeout(tap.current);
          if (e.detail > 1) {
            tap.current = null;
            return;
          }
          tap.current = window.setTimeout(
            () => {
              tap.current = null;
              onTap();
            },
            onWord ? TAP_MS : 0,
          );
        },
      }
    : {};
  if (!onWord) return { tapProps, holdProps: {} };
  const pick = (x: number, y: number) => {
    const word = wordAt(x, y);
    if (!word) return;
    navigator.vibrate?.(10);
    onWord(word);
  };
  const holdProps = {
    onPointerDown: (e: RPointerEvent) => {
      held.current = false;
      if (e.pointerType === "mouse") return;
      // Holding a word picks it, rather than opening a note for Claude.
      claimHold(e.nativeEvent);
      cancel();
      const { clientX: x, clientY: y } = e;
      hold.current = {
        x,
        y,
        timer: window.setTimeout(() => {
          hold.current = null;
          held.current = true;
          pick(x, y);
        }, HOLD_MS),
      };
    },
    onPointerMove: (e: RPointerEvent) => {
      const h = hold.current;
      if (h && Math.hypot(e.clientX - h.x, e.clientY - h.y) > 10) cancel();
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
    onDoubleClick: (e: RMouseEvent) => {
      if (tap.current) window.clearTimeout(tap.current);
      tap.current = null;
      pick(e.clientX, e.clientY);
    },
    // The phone's own long-press menu would cover the sheet.
    onContextMenu: (e: RMouseEvent) => e.preventDefault(),
  };
  return { tapProps, holdProps };
}

interface JournalEntryProps {
  text: string;
  // Search result text with matches marked; shown instead of `text`.
  highlighted?: string;
  createdAt: Date;
  refProp?: (node: HTMLDivElement | null) => void;
  // Set while the entry hasn't been confirmed saved.
  status?: "saving" | "failed";
  onRetry?: () => void;
  // Its labels; tapping one finds every entry with it.
  labels?: ShownLabel[];
  onLabel?: (labelId: string) => void;
  // Opens the labels picker for this entry, on a tap anywhere on it.
  onEditLabels?: () => void;
  // A word held down in the text, to add to a label.
  onPickWord?: (word: string) => void;
}

export default function JournalEntry({
  text,
  highlighted,
  createdAt,
  refProp,
  status,
  onRetry,
  labels = [],
  onLabel,
  onEditLabels,
  onPickWord,
}: JournalEntryProps) {
  const { tapProps, holdProps } = useHoldWord(onPickWord, onEditLabels);
  return (
    <div
      ref={refProp}
      {...tapProps}
      className={`${onEditLabels ? "cursor-pointer " : ""}border-b border-base-content/12 px-2 pt-3 pb-4 sm:px-1 ${
        // Unsaved entries were just written, so they animate in.
        status ? "animate-entry-in" : ""
      }`}
    >
      <div className="font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-base-content/50 dark:text-base-content/60 flex items-center gap-2 min-h-5">
        <time dateTime={createdAt.toISOString()}>{formatDate(createdAt)}</time>
        {status === "saving" && (
          <span className="loading loading-spinner loading-xs opacity-70"></span>
        )}
        {status === "failed" && (
          <>
            <span className="text-error">Not saved</span>
            <button
              type="button"
              className="btn btn-link btn-xs p-0 min-h-0 h-auto font-semibold"
              onClick={onRetry}
            >
              Retry
            </button>
          </>
        )}
      </div>
      <p
        {...holdProps}
        className="mt-1 whitespace-pre-wrap font-serif text-lg leading-relaxed text-base-content/90 dark:text-[color-mix(in_oklab,var(--color-base-content),white_45%)]"
      >
        {highlighted ? renderHighlighted(highlighted) : text}
      </p>
      {labels.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {labels.map((l) => (
            <LabelTag
              key={l.id}
              label={l}
              onClick={onLabel && (() => onLabel(l.id))}
            />
          ))}
        </div>
      )}
    </div>
  );
}
