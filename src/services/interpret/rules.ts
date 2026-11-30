// Deterministic reply reader. Production fallback when the LLM is unavailable or fails validation.
// Conservative by design: anything it cannot read with confidence is UNCLEAR (→ one clarification
// email), never a guessed "attending" or a guessed party size.
import type { DietaryCount, Interpretation } from "@/domain/types";

const NUM: Record<string, number> = {
  a: 1, an: 1, one: 1, single: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  couple: 2, both: 2, pair: 2, dono: 2, teen: 3, char: 4, chaar: 4,
};
const N = "(\\d{1,2}|a|an|one|two|three|four|five|six|seven|eight|nine|ten|dono|teen|chaar)";
const num = (w: string | undefined): number | null => (w === undefined ? null : /^\d+$/.test(w) ? Number(w) : (NUM[w] ?? null));

// ---------- intent signals ----------
const OPT_OUT =
  /\b(stop( emailing| sending| contacting| messaging)?|unsubscribe|leave me alone|(do not|don'?t|never) (email|contact|mail|message|write to) me|no more (emails?|mails?|messages?)|remove me|take me off)\b/;
const DECLINE = new RegExp(
  [
    "\\b(can'?t|cannot|can not|won'?t|will not|unable to|not able to|couldn'?t|wont|will be unable to)\\s+(be able to\\s+)?(make|come|attend|join|be there|do it|go)\\b",
    "\\b(won'?t|will not|not)\\s+be\\s+(attending|coming|joining|there|able)\\b",
    "\\bnot (coming|attending|going|joining|able to (come|make|attend))\\b",
    "\\b(declin\\w*|regrets?|regretfully|sadly no|unfortunately no|will miss|count me out|not this time|i'?ll pass|pass this time|skip this one)\\b",
    "\\b(out of (town|station|the country)|travell?ing (that|on|then)|prior (commitment|engagement)|other plans|(busy|tied up|occupied) (that|on|then)|not available|unavailable)\\b",
    "\\bnahi\\s+(aa|aaunga|aaungi|aayenge|aa\\s+(paunga|paungi|payenge|sakta|sakti|sakenge|raha|rahi|rahe))\\b",
    "^\\s*(no|nope|nah|na)\\b",
  ].join("|"),
);
const MAYBE =
  /\b(maybe|may be|not sure|unsure|might|let you know|let me (check|see|confirm|know)|tentative(ly)?|possibly|perhaps|will (confirm|revert|get back)|get back to you|tbc|tbd|depends|probably|hopefully|i'?ll try|trying to|shayad)\b/;
const ATTEND =
  /\b(yes|yeah|yep|yup|yess+|sure|surely|definitely|absolutely|of course|count (me|us) in|(i|we)('?ll| will| am| are|'m|'re)? (be )?(coming|attending|joining|there)|will be there|see you (there|then)|happy to (come|join|attend)|(love|glad|delighted|pleased) to (come|join|attend|be there)|looking forward|accept(ed)?|confirm(ed|ing)?|i'?m in|we'?re in|(i|we)'?ll come|(i|we) will come|will attend|will come|will join|coming|attending|haan|ha+n ji|ji haan|aaunga|aaungi|aayenge|aaenge|aa raha|aa rahi|aa rahe|zaroor|pakka)\b/;
const SUBSTITUTE = /\b(instead( of me)?|on my behalf|in my place|represent me)\b/;

// Someone else withdrawing: "my husband can't come anymore" — an update, not the guest declining.
const WITHDRAW = /\b(my|our|meri|mere|mera)\s+([a-z]+(?:[- ]in[- ]law)?)\s+(can'?t|cannot|can not|won'?t|will not|is not|isn'?t|is unable to|no longer|won'?t be able to)\b[^.,;!]*/g;

// ---------- party size ----------
const REL_ONE =
  "wife|husband|spouse|partner|fianc[eé]e?|girlfriend|boyfriend|friend|colleague|coworker|co-worker|mom|mum|mother|dad|father|son|daughter|brother|sister|boss|assistant|guest|companion|plus[- ]?one|patni|pati|biwi|beta|beti|mother[- ]in[- ]law|father[- ]in[- ]law|sister[- ]in[- ]law|brother[- ]in[- ]law";
const REL_ONE_RE = new RegExp(`\\b(my|our|meri|mere|mera|with|and|a|one)\\s+(${REL_ONE})\\b`, "g");
const PARENTS = /\b(my|our|with)\s+(parents|in[- ]laws)\b/;
const GROUP_WORDS = "guests?|others?|people|persons|friends|colleagues|coworkers|kids|children|child|sons|daughters|family members|members|adults";
const VAGUE = /\b(family|kids|children|folks|the gang|my people|others|some friends|few friends|a few|someone|somebody|parivar)\b/;

function totalStated(t: string): number | null {
  const pats = [
    new RegExp(`\\b(?:party of|total(?: of)?|table for|in all|altogether)\\s+${N}\\b`),
    new RegExp(`\\b(?:we(?:'ll| will)? be|we are|we're|there will be|there'll be)\\s+${N}\\b(?!\\s*(?:more|extra))`),
    new RegExp(`\\b${N}\\s+(?:of us|people|persons|pax|in total|attendees|seats|adults)\\b(?!\\s*(?:more|extra))`),
    /\b(both of us|the two of us|hum dono|us two|we two)\b/,
  ];
  for (const re of pats) {
    const m = t.match(re);
    if (m) return m[1] && num(m[1]) ? num(m[1]) : 2;
  }
  return null;
}

/** Total seats including the guest, or null if it can't be known for sure. */
function partySize(t: string): number | null {
  const total = totalStated(t);
  if (total !== null) return total;
  if (/\b(alone|just me|only me|myself|by myself|solo|on my own|no one else|nobody else|not bringing anyone|no plus[- ]?one|just one|akela|akeli)\b/.test(t)) return 1;
  let extra = 0;
  let counted = false;
  // "+2", "bringing 3 guests", "me and 3 colleagues", "with 2 kids"
  const plus = t.match(/\+\s?(\d{1,2})\b/);
  if (plus) (extra += Number(plus[1])), (counted = true);
  for (const m of t.matchAll(new RegExp(`\\b(?:bring(?:ing)?|with|plus|and|along with|my|our)\\s+${N}\\s+(?:more\\s+)?(?:${GROUP_WORDS})\\b`, "g"))) {
    extra += num(m[1]) ?? 0;
    counted = true;
  }
  const rest = t.replace(new RegExp(`\\b${N}\\s+(?:more\\s+)?(?:${GROUP_WORDS})\\b`, "g"), " ");
  // Named single companions: "my wife", "with a friend", "meri patni"
  const seen = new Set<number>();
  for (const m of rest.matchAll(REL_ONE_RE)) {
    const at = (m.index ?? 0) + m[0].length; // de-duplicate "with my wife"
    if (seen.has(at)) continue;
    seen.add(at);
    extra += 1;
    counted = true;
  }
  if (PARENTS.test(rest)) (extra += 2), (counted = true);
  if (/\bmy partner and i\b|\bme and my\b/.test(t) && !counted) (extra += 1), (counted = true);
  if (!counted && VAGUE.test(rest)) return null; // "coming with my family" — size unknown
  if (!counted && /\b(we|us|our|hum)\b/.test(t)) return null; // "we'll be there" — how many?
  return 1 + extra;
}

// ---------- dietary ----------
const DIET: [string, string][] = [
  ["jain", "jain"],
  ["vegan", "vegan"],
  ["non[- ]?veg(?:etarian)?", "non-vegetarian"],
  ["veg|veggie|vegetarian|shakahari", "vegetarian"],
  ["gluten[- ]?free|coeliac|celiac|no gluten", "gluten-free"],
  ["halal", "halal"],
  ["kosher", "kosher"],
  ["nut[- ]?free|nut allergy|allergic to (?:pea)?nuts|no nuts|peanut allergy", "nut allergy"],
  ["lactose(?:[- ]intolerant|[- ]free)?|dairy[- ]?free|no dairy", "dairy-free"],
  ["eggetarian", "eggetarian"],
  ["diabetic|sugar[- ]?free", "diabetic"],
  ["pescatarian|pescetarian", "pescatarian"],
  ["no onion(?:,? (?:and |no )?garlic| garlic)|satvik|sattvic", "no onion-garlic"],
  ["shellfish allergy|allergic to shellfish|seafood allergy", "shellfish allergy"],
];

function dietary(t: string, party: number | null): DietaryCount[] {
  const found: DietaryCount[] = [];
  let rest = t.replace(/\bno (dietary|food|special) (requirements?|restrictions?|preferences?|needs?)\b/g, " ");
  for (const [src, label] of DIET) {
    const re = new RegExp(`\\b(?:${src})\\b`);
    if (!re.test(rest)) continue;
    const all = new RegExp(`\\b(all|both|everyone|everybody|dono|sab|sabhi)\\b[^.;]{0,25}\\b(?:${src})\\b|\\b(?:${src})\\b[^.;]{0,25}\\b(for (all|both|everyone|the whole (family|group))|for us all|for both of us)\\b`).test(rest);
    const counted = rest.match(new RegExp(`\\b${N}\\s+(?:${src})\\b`));
    const n = counted ? (num(counted[1]) ?? 1) : all && party ? party : 1;
    found.push({ label, count: n });
    rest = rest.replace(new RegExp(`\\b(?:${N}\\s+)?(?:${src})\\b`, "g"), " "); // don't let "veg" match inside the removed "non-veg"
  }
  return found;
}

export interface RulesContext {
  state: string;
  partySize: number | null;
}

export function rulesInterpret(raw: string, ctx?: RulesContext): Interpretation {
  const t = raw.toLowerCase().replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/\s+/g, " ").trim();
  const base = { evidence: raw.slice(0, 200), engine: "rules" as const };
  const out = (intent: Interpretation["intent"], party: number | null, text = t): Interpretation => ({
    intent,
    partySize: intent === "ATTENDING" ? party : null,
    dietary: dietary(text, party),
    ...base,
  });
  if (!t) return out("UNCLEAR", null);
  if (OPT_OUT.test(t)) return { intent: "OPT_OUT", partySize: null, dietary: [], ...base };
  if (SUBSTITUTE.test(t)) return out("UNCLEAR", null);

  // Strip "my X can't come…" clauses; they reduce the party but are not the guest declining.
  let withdrawn = 0;
  const body = t.replace(WITHDRAW, () => (withdrawn++, " ")).replace(/\s+/g, " ").trim();

  if (DECLINE.test(body)) {
    const remainder = body.replace(new RegExp(DECLINE.source, "g"), " ");
    // "No, sorry. See you next time" stays a decline; "can't stay long but yes, coming" doesn't.
    if (!ATTEND.test(remainder)) return { intent: "DECLINED", partySize: null, dietary: [], ...base };
  }
  if (MAYBE.test(body)) return out("UNCLEAR", null, body);

  const total = totalStated(body);
  const attendSignal = ATTEND.test(body) || total !== null || REL_ONE_RE.test(body) || /\b(alone|just me)\b/.test(body);
  REL_ONE_RE.lastIndex = 0;

  if (withdrawn > 0 && !attendSignal) {
    // Pure update ("my husband can't come anymore"): computable only if we know the current party.
    if (ctx?.state === "ATTENDING" && ctx.partySize && ctx.partySize > withdrawn)
      return out("ATTENDING", ctx.partySize - withdrawn, body);
    return out("UNCLEAR", null, body);
  }
  if (attendSignal) return out("ATTENDING", partySize(body), body);
  return out("UNCLEAR", null, body);
}
