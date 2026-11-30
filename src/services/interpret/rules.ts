// Deterministic fallback interpreter. Used when the LLM is unavailable or fails validation.
// Deliberately conservative: anything it is not sure about is UNCLEAR (→ clarification),
// never a guessed "attending".
import type { DietaryCount, Interpretation } from "@/domain/types";

const NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  couple: 2, both: 2, pair: 2,
};
const num = (w: string): number | null => (/^\d+$/.test(w) ? Number(w) : (NUM[w] ?? null));

const OPT_OUT = /\b(stop( emailing| sending| contacting)?|unsubscribe|leave me alone|do not (email|contact|mail)|don'?t (email|contact|mail|message)|no more (emails?|mails?|messages?)|remove me|take me off)\b/;
const DECLINE =
  /\b(can'?t|cannot|can not|won'?t|will not|unable to|not able to|couldn'?t|wont)\s+(be able to\s+)?(make|come|attend|join|be there|do it|go)\b|\bnot (coming|attending|going|joining|able)\b|\b(declin\w*|regrets?|regretfully|sadly no|unfortunately no|will miss)\b|^\s*(no|nope|nah)\b/;
const MAYBE = /\b(maybe|may be|not sure|unsure|might|let me (check|see|confirm)|tentative(ly)?|possibly|perhaps|will (confirm|let you know)|tbc|tbd|depends|probably|hopefully|i'?ll try|trying to)\b/;
const ATTEND =
  /\b(yes|yeah|yep|yup|sure|definitely|absolutely|of course|count (me|us) in|(i|we)('?ll| will| am| are|'m|'re)? (be )?(coming|attending|joining|there)|will be there|see you|happy to (come|join|attend)|accept|confirm(ed)?|i'?m in|we'?re in|i'?ll come|we'?ll come|i will come|will attend|will come|coming)\b/;
const ALONE = /\b(alone|just me|only me|myself|by myself|solo|on my own|no one else|nobody else|not bringing anyone|no plus[- ]?one|just one)\b/;
const COMPANION =
  /\b(my|our)\s+(wife|husband|spouse|partner|fianc[eé]e?|girlfriend|boyfriend|friend|colleague|mom|mum|mother|dad|father|son|daughter|brother|sister|boss|assistant|guest|plus[- ]?one|mother[- ]in[- ]law|father[- ]in[- ]law)\b|\bplus[- ]?one\b|\+\s?1\b/g;
const FAMILY_VAGUE = /\b(family|kids|children|folks|the gang|my people|others|some friends|few friends)\b/;

const DIET: [RegExp, string][] = [
  [/\bjain\b/, "jain"],
  [/\bvegan\b/, "vegan"],
  [/\b(non[- ]?veg(etarian)?)\b/, "non-vegetarian"],
  [/\b(veg|veggie|vegetarian)\b/, "vegetarian"],
  [/\b(gluten[- ]?free|coeliac|celiac|no gluten)\b/, "gluten-free"],
  [/\b(halal)\b/, "halal"],
  [/\b(kosher)\b/, "kosher"],
  [/\b(nut[- ]?free|nut allergy|allergic to (pea)?nuts|no nuts|peanut allergy)\b/, "nut allergy"],
  [/\b(lactose|dairy[- ]?free|no dairy)\b/, "dairy-free"],
  [/\b(eggetarian)\b/, "eggetarian"],
  [/\b(diabetic|sugar[- ]?free)\b/, "diabetic"],
];

function dietary(t: string, party: number | null): DietaryCount[] {
  const found: DietaryCount[] = [];
  let rest = t;
  for (const [re, label] of DIET) {
    if (label === "vegetarian" && /non[- ]?veg/.test(rest)) rest = rest.replace(/non[- ]?veg(etarian)?/g, " ");
    if (!re.test(rest)) continue;
    const all = new RegExp(`\\b(all|both|everyone|everybody|all of us|we('re| are) all)\\b[^.]{0,30}${re.source}|${re.source}[^.]{0,20}\\b(for (all|both|everyone|the whole (family|group)))\\b`).test(rest);
    const counted = rest.match(new RegExp(`\\b(\\d+|one|two|three|four|five|six)\\s+${re.source}`));
    const n = all && party ? party : counted ? (num(counted[1]!) ?? 1) : 1;
    found.push({ label, count: n });
  }
  return found;
}

function partySize(t: string): number | null {
  // explicit totals: "party of 3", "3 of us", "we are 4", "total 3", "for 2 people"
  const total = t.match(/\b(?:party of|total(?: of)?|we(?:'re| are)|for|table for)\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\b(?!\s*(?:more|extra|others|guests|people more))/) ??
    t.match(/\b(\d+|two|three|four|five|six|seven|eight|nine|ten)\s+(?:of us|people(?! more)|persons|pax|in total|attendees|seats)\b/);
  if (total) return num(total[1]!);
  if (ALONE.test(t)) return 1;
  let extra = 0;
  // "bringing 2 guests", "+2", "with three others"
  const more = t.match(/(?:\+\s?(\d+))|\b(?:bring(?:ing)?|with|plus)\s+(\d+|one|two|three|four|five|six)\s+(?:guests?|others?|people|friends|more|colleagues|kids|children|sons|daughters)\b/);
  if (more) extra += num(more[1] ?? more[2]!) ?? 0;
  else extra += (t.match(COMPANION) ?? []).length;
  // "two kids" alongside a named companion: "my husband and two kids"
  const kids = t.match(/\b(\d+|one|two|three|four|five)\s+(kids|children|sons|daughters)\b/);
  if (kids && !more) extra += num(kids[1]!) ?? 0;
  if (extra === 0 && FAMILY_VAGUE.test(t)) return null; // "coming with my family" — size unknown
  if (/\b(we|us|our)\b/.test(t) && extra === 0) return null; // "we'll be there" — how many?
  return 1 + extra;
}

export function rulesInterpret(raw: string): Interpretation {
  const t = raw.toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ").trim();
  const base = { evidence: raw.slice(0, 200), engine: "rules" as const };
  if (!t) return { intent: "UNCLEAR", partySize: null, dietary: [], ...base };
  if (OPT_OUT.test(t)) return { intent: "OPT_OUT", partySize: null, dietary: [], ...base };
  // A companion who can't come is an update, not the guest declining.
  const companionCant = /\b(my|our)\s+\w+(-in-law)?\s+(can'?t|cannot|won'?t|will not|is not|isn'?t)\b/.test(t);
  if (DECLINE.test(t) && !companionCant && !ATTEND.test(t.replace(DECLINE, ""))) return { intent: "DECLINED", partySize: null, dietary: [], ...base };
  if (companionCant || MAYBE.test(t)) return { intent: "UNCLEAR", partySize: null, dietary: dietary(t, null), ...base };
  if (ATTEND.test(t) || ALONE.test(t) || t.match(COMPANION)) {
    const p = partySize(t);
    return { intent: "ATTENDING", partySize: p, dietary: dietary(t, p), ...base };
  }
  return { intent: "UNCLEAR", partySize: null, dietary: dietary(t, null), ...base };
}
