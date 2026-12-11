// Changing the unit an ingredient shows in, like coconut milk in oz or cans
// instead of cups. Units convert within volume or weight; a can counts as
// about 400 ml (13.5 fl oz) or 400 g.
import { amountText } from "./meals";

const VOLUME: Record<string, number> = {
  tsp: 4.929,
  tbsp: 14.787,
  cup: 236.59,
  oz: 29.574,
  ml: 1,
  l: 1000,
  pint: 473.18,
  quart: 946.35,
  can: 400,
};
const WEIGHT: Record<string, number> = {
  oz: 28.35,
  lb: 453.59,
  g: 1,
  kg: 1000,
  can: 400,
};

// The units you can pick, in the order they're offered.
export const VOLUME_CHOICES = ["tsp", "tbsp", "cup", "oz", "ml", "l", "can"];
export const WEIGHT_CHOICES = ["oz", "lb", "g", "kg", "can"];

const tableFor = (from: string, to: string) =>
  from in VOLUME && to in VOLUME
    ? VOLUME
    : from in WEIGHT && to in WEIGHT
      ? WEIGHT
      : null;

// `qty` of `from` in `to`, or null when they don't convert (like cloves).
export function convertQty(qty: number, from: string, to: string) {
  if (from === to) return qty;
  const table = tableFor(from, to);
  return table ? (qty * table[from]) / table[to] : null;
}

// The units an amount in `unit` could be shown in; empty when none.
export function unitChoices(unit: string) {
  if (unit === "oz" || unit === "can")
    return [...new Set([...VOLUME_CHOICES, ...WEIGHT_CHOICES])];
  if (unit in VOLUME) return VOLUME_CHOICES;
  if (unit in WEIGHT) return WEIGHT_CHOICES;
  return [];
}

// Amounts per unit (qty null = "to taste"), shown in `to` where they
// convert, added together. Cans round up to the next half can and keep the
// amount they came from in brackets: "1 can (1 ½ cups)".
export function amountsIn(amounts: [string, number | null][], to?: string) {
  const written = amounts.map(([unit, qty]) => amountText(qty, unit));
  if (!to) return written;
  let total = 0;
  let converted = false;
  const rest: string[] = [];
  const from: string[] = [];
  for (const [unit, qty] of amounts) {
    const q = qty === null ? null : convertQty(qty, unit, to);
    if (q === null) {
      rest.push(amountText(qty, unit));
      continue;
    }
    total += q;
    converted = true;
    if (unit !== to) from.push(amountText(qty, unit));
  }
  if (!converted) return written;
  const shown =
    to === "can"
      ? `${amountText(Math.max(0.5, Math.ceil(total * 2 - 0.05) / 2), "can")}${
          from.length ? ` (${from.join(" + ")})` : ""
        }`
      : amountText(to === "ml" || to === "g" ? roundTo5(total) : total, to);
  return [shown, ...rest];
}

const roundTo5 = (n: number) => (n >= 20 ? Math.round(n / 5) * 5 : n);

// "1 can (1 ½ cups) coconut milk", scaled by `factor`, shown in `to`.
export function ingredientIn(
  i: { qty: number | null; unit: string; item: string; note: string },
  factor: number,
  to?: string,
) {
  const [amount] = amountsIn(
    [[i.unit, i.qty === null ? null : i.qty * factor]],
    to,
  );
  return `${amount ? `${amount} ` : ""}${i.item}${i.note ? `, ${i.note}` : ""}`;
}
