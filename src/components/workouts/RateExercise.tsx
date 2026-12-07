import useDraft, { clearDraft } from "../../hooks/useDraft";
import type { ExerciseRating } from "../../hooks/useExerciseRatings";

// Your 1 to 5 star rating of an exercise and why. Recommended exercises lean
// on it: well-rated ones come up more, 1 or 2 stars never.
export default function RateExercise({
  name,
  rating,
  onRate,
  compact = false,
  flat = false,
}: {
  name: string;
  rating?: ExerciseRating;
  onRate: (rating: number, reason: string) => Promise<boolean>;
  // Mid-workout: the why field shows only once there's something to say.
  compact?: boolean;
  // Sits in a card of its own already: no background.
  flat?: boolean;
}) {
  const scope = `rate:${name.trim().toLowerCase()}`;
  const [stars, setStars] = useDraft(scope, "stars", rating?.rating ?? 0);
  const [reason, setReason] = useDraft(scope, "reason", rating?.reason ?? "");
  const changed =
    stars !== (rating?.rating ?? 0) || reason.trim() !== (rating?.reason ?? "");

  const save = async () => {
    if (stars < 1) return;
    if (await onRate(stars, reason)) clearDraft(scope);
  };

  return (
    <div
      className={`flex flex-col gap-2 ${
        flat
          ? "px-4 py-3"
          : "rounded-xl bg-base-content/5 dark:bg-base-content/8 p-3"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold">Your rating</p>
        <div className="flex" role="radiogroup" aria-label="Your rating">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={stars === n}
              aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
              onClick={() => setStars(n)}
              className={`px-1 text-2xl leading-none cursor-pointer transition active:scale-90 ${
                n <= stars
                  ? "text-warning"
                  : "text-base-content/25 dark:text-base-content/40"
              }`}
            >
              ★
            </button>
          ))}
        </div>
      </div>
      {(!compact || changed || reason.trim() !== "") && (
        <textarea
          className="w-full rounded-lg bg-base-100 px-3 py-2 text-sm font-medium outline-none placeholder:text-base-content/45 dark:placeholder:text-base-content/65"
          rows={2}
          placeholder="Why? Like “feels great on my back” or “too hard on my knee”"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          aria-label="Why you rated it that way"
        />
      )}
      {changed && (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            className="btn btn-sm btn-ghost rounded-full font-bold"
            onClick={() => {
              clearDraft(scope);
              setStars(rating?.rating ?? 0);
              setReason(rating?.reason ?? "");
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-sm btn-primary rounded-full font-bold"
            disabled={stars < 1}
            onClick={save}
          >
            {stars < 1 ? "Pick a rating" : "Save rating"}
          </button>
        </div>
      )}
    </div>
  );
}
