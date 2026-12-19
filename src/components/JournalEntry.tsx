import formatDate from "../functions/formatDate";
import type { ShownLabel } from "../functions/journalLabels";
import { LabelTag } from "./JournalLabels";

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
  // Opens the labels picker for this entry.
  onEditLabels?: () => void;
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
}: JournalEntryProps) {
  return (
    <div
      ref={refProp}
      className={`border-b border-base-content/12 px-2 pt-3 pb-4 sm:px-1 ${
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
        {onEditLabels && (
          <button
            type="button"
            className="ml-auto px-1 cursor-pointer text-base-content/45 dark:text-base-content/55 hover:text-primary"
            onClick={onEditLabels}
            aria-label="Labels"
          >
            + Label
          </button>
        )}
      </div>
      <p className="mt-1 whitespace-pre-wrap font-serif text-lg leading-relaxed text-base-content/90 dark:text-[color-mix(in_oklab,var(--color-base-content),white_45%)]">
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
