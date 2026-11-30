// Broad phrase corpus for the deterministic reply reader (the production fallback when the LLM is
// unavailable). Written before the rules were extended. Expected values follow the business rules:
// party = total seats incl. the guest; null when the size can't be known; never guess.
import { describe, expect, it } from "vitest";
import { rulesInterpret } from "@/services/interpret";

type Ctx = { state: string; partySize: number | null };
type C = [text: string, intent: string, party: number | null, diet?: Record<string, number>, ctx?: Ctx];
const ATT2: Ctx = { state: "ATTENDING", partySize: 2 };

const CORPUS: Record<string, C[]> = {
  "attending alone": [
    ["Yes", "ATTENDING", 1],
    ["Yes please!", "ATTENDING", 1],
    ["Absolutely, I'll be there!", "ATTENDING", 1],
    ["Count me in", "ATTENDING", 1],
    ["I'd love to come", "ATTENDING", 1],
    ["Sure, see you there", "ATTENDING", 1],
    ["Will attend", "ATTENDING", 1],
    ["Looking forward to it!", "ATTENDING", 1],
    ["I'm in", "ATTENDING", 1],
    ["Definitely coming", "ATTENDING", 1],
    ["yep", "ATTENDING", 1],
    ["Happy to join", "ATTENDING", 1],
    ["I will be attending", "ATTENDING", 1],
    ["Confirmed, just me", "ATTENDING", 1],
    ["I accept the invitation with pleasure", "ATTENDING", 1],
  ],
  "attending with others": [
    ["Me and my wife will come", "ATTENDING", 2],
    ["My partner and I will attend", "ATTENDING", 2],
    ["Both of us will be there", "ATTENDING", 2],
    ["We'll be 3", "ATTENDING", 3],
    ["Coming +2", "ATTENDING", 3],
    ["Yes, with 2 kids", "ATTENDING", 3],
    ["Yes, bringing my two children and my husband", "ATTENDING", 4],
    ["Yes. Party of four.", "ATTENDING", 4],
    ["I'll come with a friend", "ATTENDING", 2],
    ["Coming with my parents", "ATTENDING", 3],
    ["Yes, I'll bring a guest", "ATTENDING", 2],
    ["Yes, me and 3 colleagues", "ATTENDING", 4],
    ["Attending along with my spouse", "ATTENDING", 2],
    ["yes 2 people", "ATTENDING", 2],
    ["We will be there, total 5", "ATTENDING", 5],
    ["Yes with wife", "ATTENDING", 2],
  ],
  declined: [
    ["Sorry, I can't attend", "DECLINED", null],
    ["Unfortunately I won't be able to make it", "DECLINED", null],
    ["I'm out of town that day, sorry", "DECLINED", null],
    ["Not this time, thanks", "DECLINED", null],
    ["Count me out", "DECLINED", null],
    ["I have to decline", "DECLINED", null],
    ["No, sorry", "DECLINED", null],
    ["I'm busy that evening, sorry", "DECLINED", null],
    ["Regretfully I must decline", "DECLINED", null],
    ["Will not be attending", "DECLINED", null],
    ["Can't come", "DECLINED", null],
    ["I'm afraid I can't make it", "DECLINED", null],
    ["Actually I can't come anymore", "DECLINED", null],
    ["No, sorry. See you next time!", "DECLINED", null],
  ],
  "opt-out": [
    ["Remove me from this list", "OPT_OUT", null],
    ["Don't contact me again", "OPT_OUT", null],
    ["Stop", "OPT_OUT", null],
    ["Please leave me alone", "OPT_OUT", null],
    ["unsubscribe me", "OPT_OUT", null],
  ],
  unclear: [
    ["Maybe", "UNCLEAR", null],
    ["Not sure yet", "UNCLEAR", null],
    ["I'll let you know", "UNCLEAR", null],
    ["Possibly, depends on work", "UNCLEAR", null],
    ["Tentatively yes", "UNCLEAR", null],
    ["Who is this?", "UNCLEAR", null],
    ["What's the dress code?", "UNCLEAR", null],
    ["Coming with my family", "ATTENDING", null],
    ["We'll be there", "ATTENDING", null],
    ["I might bring someone", "UNCLEAR", null],
    ["I can't come but my wife will attend instead", "UNCLEAR", null],
  ],
  dietary: [
    ["Yes, vegan", "ATTENDING", 1, { vegan: 1 }],
    ["Coming alone, gluten free please", "ATTENDING", 1, { "gluten-free": 1 }],
    ["Yes with wife, both vegetarian", "ATTENDING", 2, { vegetarian: 2 }],
    ["Yes +1, I'm allergic to nuts", "ATTENDING", 2, { "nut allergy": 1 }],
    ["yes, halal food please", "ATTENDING", 1, { halal: 1 }],
    ["Yes, 3 of us: 2 veg, 1 non-veg", "ATTENDING", 3, { vegetarian: 2, "non-vegetarian": 1 }],
    ["I'll come, no dietary requirements", "ATTENDING", 1, {}],
    ["Yes, coming with my wife. I'm vegetarian and she's Jain", "ATTENDING", 2, { vegetarian: 1, jain: 1 }],
    ["Yes, we are all vegan, party of 3", "ATTENDING", 3, { vegan: 3 }],
  ],
  "hinglish / Indian English": [
    ["Haan, main aaunga", "ATTENDING", 1],
    ["Ji haan, main aaunga, saath mein meri patni bhi. Hum dono veg.", "ATTENDING", 2, { vegetarian: 2 }],
    ["Maaf kijiye, nahi aa paunga", "DECLINED", null],
    ["Will surely come with my mother-in-law. Jain food for both", "ATTENDING", 2, { jain: 2 }],
  ],
  "changes to an earlier RSVP": [
    ["Actually, my husband cannot come anymore", "ATTENDING", 1, {}, ATT2],
    ["Actually, my husband cannot come anymore", "UNCLEAR", null],
    ["Yes, but my wife can't come", "ATTENDING", 1],
    ["Change of plans: we'll be 4 now", "ATTENDING", 4, {}, ATT2],
  ],
};

describe("rules reply reader — corpus", () => {
  for (const [group, cases] of Object.entries(CORPUS))
    describe(group, () => {
      it.each(cases)("%s", (text, intent, party, diet = {}, ctx) => {
        const r = rulesInterpret(text, ctx);
        expect([r.intent, r.partySize, Object.fromEntries(r.dietary.map((d) => [d.label, d.count]))]).toEqual([intent, party, diet]);
      });
    });
});
