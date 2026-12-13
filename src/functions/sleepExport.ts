// The sleep log as compact text to paste into a chatbot: a short legend, then
// one terse line per night, so even a long log fits a phone's clipboard.
import type { SleepNight } from "../hooks/useSleep";
import { bedMinutes, sleepMinutes } from "./sleep";

// A finished workout's start and length, for the night after it.
export interface WorkoutTime {
  started_at: string;
  ended_at: string | null;
  paused_seconds: number;
  // Like "Yoga"; null for a workout of sets.
  activity: string | null;
}

const pad = (n: number) => n.toString().padStart(2, "0");

// 23:05, 24-hour so AM/PM doesn't take space.
const clock = (minutes: number) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
};

// 7:45 for 7 hr 45 min.
const hm = (minutes: number) => {
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)}:${pad(m % 60)}`;
};

const asleep = (n: SleepNight) =>
  sleepMinutes(n.bedtime, n.woke_at, n.fall_asleep_minutes + n.awake_minutes);
const inBed = (n: SleepNight) =>
  bedMinutes(n.bedtime, n.woke_at, n.out_of_bed_minutes);

const localDay = (d: Date) =>
  `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

// "w18:05/45" for a workout started at 18:05 that took 45 minutes, with
// "(yoga)" after one that wasn't sets. By the local day it started on.
export function workoutsByDay(workouts: WorkoutTime[]) {
  const days = new Map<string, string[]>();
  const sorted = [...workouts].sort((a, b) =>
    a.started_at.localeCompare(b.started_at),
  );
  for (const w of sorted) {
    if (!w.ended_at) continue;
    const start = new Date(w.started_at);
    const minutes = Math.max(
      0,
      Math.round(
        (Date.parse(w.ended_at) - start.getTime()) / 60_000 -
          w.paused_seconds / 60,
      ),
    );
    const kind = w.activity
      ? `(${w.activity.replace(/\s+/g, " ").trim().toLowerCase()})`
      : "";
    const day = localDay(start);
    days.set(day, [
      ...(days.get(day) ?? []),
      `w${clock(start.getHours() * 60 + start.getMinutes())}/${minutes}${kind}`,
    ]);
  }
  return days;
}

// 11-18 23:00-07:15 7 7:50/8:15 f10 a5 o15 g30 t60 w18:05/45 | notes
export function exportLine(n: SleepNight, workouts: string[] = []) {
  const parts = [
    n.night.slice(5),
    `${clock(n.bedtime)}-${clock(n.woke_at + n.out_of_bed_minutes)}`,
    String(n.quality),
    `${hm(asleep(n))}/${hm(inBed(n))}`,
  ];
  if (n.fall_asleep_minutes > 0) parts.push(`f${n.fall_asleep_minutes}`);
  if (n.awake_minutes > 0) parts.push(`a${n.awake_minutes}`);
  if (n.out_of_bed_minutes > 0) parts.push(`o${n.out_of_bed_minutes}`);
  if (n.get_ready_minutes !== null) parts.push(`g${n.get_ready_minutes}`);
  if (n.tech_free_minutes !== null) parts.push(`t${n.tech_free_minutes}`);
  parts.push(...workouts);
  const notes = n.notes.replace(/\s+/g, " ").trim();
  return parts.join(" ") + (notes ? ` | ${notes}` : "");
}

// Nights come newest first, as useSleep keeps them. Hypotheses are your
// guesses at why sleep is bad, for the chatbot to test against the nights.
export function sleepExport(
  nights: SleepNight[],
  {
    hypotheses = [],
    workouts = [],
  }: { hypotheses?: string[]; workouts?: WorkoutTime[] } = {},
) {
  if (nights.length === 0) return "";
  const byDay = workoutsByDay(workouts);
  const sorted = [...nights].sort((a, b) => b.night.localeCompare(a.night));
  const avg = (f: (n: SleepNight) => number) =>
    sorted.reduce((sum, n) => sum + f(n), 0) / sorted.length;
  const lines = [
    `My sleep log: ${sorted.length} night${sorted.length === 1 ? "" : "s"}, ${sorted[sorted.length - 1].night} to ${sorted[0].night}, newest first.`,
    "Each line: date bed-up rested asleep/inbed [f a o g t] | notes",
    "date: MM-DD of the evening the night began (a year line starts each year). bed: bedtime, up: got out of bed (24h).",
    "rested: how rested I felt on waking, 0 exhausted to 10 fully restored. asleep, inbed: h:mm.",
    "Minutes: f to fall asleep, a awake in the night, o awake in bed before getting up (all 0 if missing); g started getting ready, t screens off, before bedtime (not logged if missing).",
    ...(workouts.length > 0
      ? [
          "w: a workout that day, start time/minutes, (kind) if not weights. No w: no workout that day.",
        ]
      : []),
    `Average: rested ${avg((n) => n.quality).toFixed(1)}, asleep ${hm(avg(asleep))}, in bed ${hm(avg(inBed))}`,
  ];
  const ideas = hypotheses.map((h) => h.replace(/\s+/g, " ").trim());
  if (ideas.length > 0)
    lines.push(
      "My hypotheses on why my sleep is bad. Test each one against the nights below: say whether the data supports it, goes against it, or can't tell, with the numbers, and what I could log or try to test it better.",
      ...ideas.map((h, i) => `H${i + 1}. ${h}`),
      "Nights:",
    );
  let year = "";
  for (const n of sorted) {
    if (n.night.slice(0, 4) !== year) {
      year = n.night.slice(0, 4);
      lines.push(year);
    }
    lines.push(exportLine(n, byDay.get(n.night)));
  }
  return lines.join("\n");
}
