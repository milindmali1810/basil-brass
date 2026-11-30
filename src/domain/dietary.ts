import type { DietaryCount } from "./types";

// Canonical labels so "veg", "Vegetarian" and "veggie" count as one requirement.
const SYNONYMS: [RegExp, string][] = [
  [/^(pure\s*)?(veg|veggie|vegetarian|vegetarian food|veg food|lacto[-\s]?vegetarian)$/, "vegetarian"],
  [/^(non[-\s]?veg|non[-\s]?vegetarian)( food)?$/, "non-vegetarian"],
  [/^vegan( food)?$/, "vegan"],
  [/^jain( food)?$/, "jain"],
  [/^(gluten[-\s]?free|no gluten|coeliac|celiac)$/, "gluten-free"],
  [/^(lactose[-\s]?free|lactose intolerant|dairy[-\s]?free|no dairy)$/, "dairy-free"],
  [/^(nut[-\s]?free|nut allergy|no nuts|peanut allergy|tree nut allergy)$/, "nut allergy"],
  [/^halal( food)?$/, "halal"],
  [/^kosher( food)?$/, "kosher"],
  [/^(eggetarian|egg[-\s]?etarian)$/, "eggetarian"],
  [/^(diabetic|sugar[-\s]?free|no sugar)$/, "diabetic"],
  [/^(pescatarian|pescetarian)$/, "pescatarian"],
  [/^(no onion,? no garlic|no onion[-\s]?garlic|satvik|sattvic)$/, "no onion-garlic"],
];

const NONE = /^(none|no|nil|nothing|n\/a|na|no restrictions?|no requirements?|anything|no preference|regular)$/;

export function canonicalDietLabel(raw: string): string | null {
  const s = raw.toLowerCase().replace(/[^\p{L}\p{N}\s\-\/,]/gu, " ").replace(/\s+/g, " ").trim();
  if (!s || NONE.test(s)) return null;
  for (const [re, label] of SYNONYMS) if (re.test(s)) return label;
  return s.slice(0, 40);
}

/** Merge duplicates, drop "none", and never count more requirements than people in the party. */
export function normaliseDietary(items: DietaryCount[], partySize: number | null): DietaryCount[] {
  const merged = new Map<string, number>();
  for (const it of items) {
    const label = canonicalDietLabel(it.label);
    const count = Math.max(1, Math.floor(Number(it.count) || 1));
    if (label) merged.set(label, (merged.get(label) ?? 0) + count);
  }
  const out: DietaryCount[] = [];
  let budget = partySize ?? Infinity;
  for (const [label, count] of merged) {
    const c = Math.min(count, budget);
    if (c <= 0) break;
    out.push({ label, count: c });
    budget -= c;
  }
  return out;
}
