import { useId } from "react";
import { painText } from "../../functions/bodyRegions";

const WORDS = [
  "No pain",
  "Barely there",
  "Mild",
  "Mild",
  "Moderate",
  "Moderate",
  "Distracting",
  "Strong",
  "Severe",
  "Severe",
  "Worst possible",
];

// What each level feels like day to day, so a rating means the same thing
// from one day to the next.
const DESCRIPTIONS = [
  "Nothing at all, even when you move it.",
  "Only there if you go looking for it. Doesn't change anything you do.",
  "A small ache you notice now and then. You move normally.",
  "Noticeable, but easy to ignore. You can still do everything.",
  "You feel it while you move. You can keep going, but you're aware of it.",
  "Hard to ignore for long. Some moves feel off and you hold back a little.",
  "Pulls your attention away. You avoid some moves because of it.",
  "Gets in the way of everyday things. Hard to focus on anything else.",
  "Most movement hurts. You're limiting what you do a lot.",
  "Hard to do anything at all. It's all you can think about.",
  "As bad as you can imagine. You'd need care right away.",
];

interface PainSliderProps {
  value: number;
  onChange: (pain: number) => void;
}

export default function PainSlider({ value, onChange }: PainSliderProps) {
  const descriptionId = useId();
  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between">
        <span className="text-xs font-semibold tracking-wide text-base-content/55 dark:text-base-content/75">
          Pain today
        </span>
        <span className={`font-bold tabular-nums ${painText(value)}`}>
          {value}/10 · {WORDS[value]}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={10}
        step={1}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range range-sm range-primary w-full"
        aria-label="Pain from 0 to 10"
        aria-describedby={descriptionId}
      />
      <p
        id={descriptionId}
        className="text-sm font-medium leading-snug text-base-content/65 dark:text-base-content/80"
      >
        {DESCRIPTIONS[value]}
      </p>
    </div>
  );
}
