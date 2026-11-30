import { describe, expect, it } from "vitest";
import { cleanReply, isAutomatic, rulesInterpret } from "@/services/interpret";

const r = (t: string) => {
  const i = rulesInterpret(t);
  return [i.intent, i.partySize, Object.fromEntries(i.dietary.map((d) => [d.label, d.count]))];
};

describe("rules interpreter — PDF phrases and common replies", () => {
  it.each([
    ["Yes, I am coming.", "ATTENDING", 1, {}],
    ["I'll bring my wife", "ATTENDING", 2, {}],
    ["will bring my wife", "ATTENDING", 2, {}],
    ["Coming with my husband and two kids", "ATTENDING", 4, {}],
    ["Maybe, let me check", "UNCLEAR", null, {}],
    ["Can't make it", "DECLINED", null, {}],
    ["Sorry, I won't be able to come", "DECLINED", null, {}],
    ["Please stop emailing me", "OPT_OUT", null, {}],
    ["No thanks, and please don't email me again", "OPT_OUT", null, {}],
    ["I'll come alone, Jain food please", "ATTENDING", 1, { jain: 1 }],
    ["Coming with my family", "ATTENDING", null, {}],
    ["Actually, my husband cannot come anymore", "UNCLEAR", null, {}],
    ["Yes! party of 3, all vegetarian", "ATTENDING", 3, { vegetarian: 3 }],
    ["Count me in +1. I'm vegan", "ATTENDING", 2, { vegan: 1 }],
    ["Yes, coming with my wife. I'm vegetarian and she's Jain", "ATTENDING", 2, { jain: 1, vegetarian: 1 }],
    ["no", "DECLINED", null, {}],
    ["Not attending, regrets", "DECLINED", null, {}],
    ["hmm what time does it start?", "UNCLEAR", null, {}],
    ["yes, 2 of us. non-veg is fine", "ATTENDING", 2, { "non-vegetarian": 1 }],
  ])("%s", (text, intent, party, diet) => {
    expect(r(text)).toEqual([intent, party, diet]);
  });
});

describe("reply cleaning", () => {
  it("drops quoted history so old invitation text is not re-read", () => {
    const raw = "Yes, coming with my wife.\n\nOn Mon, 30 Nov 2026 at 10:00, Basil & Brass <x@gmail.com>\nwrote:\n> Are you attending?\n> Please stop by";
    expect(cleanReply(raw)).toBe("Yes, coming with my wife.");
  });
  it("drops Outlook original-message blocks and > lines", () => {
    expect(cleanReply("No, sorry\n-----Original Message-----\nFrom: x\nAre you attending?")).toBe("No, sorry");
    expect(cleanReply("> quoted\nmaybe")).toBe("maybe");
  });
  it("detects auto replies and bounces", () => {
    expect(isAutomatic({ subject: "Automatic reply: [EV-01] You're invited" })).toBe(true);
    expect(isAutomatic({ headers: { "auto-submitted": "auto-replied" } })).toBe(true);
    expect(isAutomatic({ from: "mailer-daemon@googlemail.com" })).toBe(true);
    expect(isAutomatic({ text: "I am currently out of office until Monday" })).toBe(true);
    expect(isAutomatic({ subject: "Re: [EV-01] You're invited", text: "yes" })).toBe(false);
  });
});
