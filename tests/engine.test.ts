// Engine acceptance tests. Expected outcomes were written independently (Phase 0 QA review)
// before the implementation; the interpreter is faked so these test business rules only.
import { describe, expect, it } from "vitest";
import { simulateEvent, type ScriptedReply } from "@/domain/simulate";
import { allocate, applyReply, createEvent, advance } from "@/domain/engine";
import type { EventInput, GuestInput, Interpretation } from "@/domain/types";

const ev = (o: Partial<EventInput> = {}): EventInput => ({
  eventId: "EV-01",
  eventName: "Annual Client Dinner",
  venueCapacity: 60,
  hostEmail: "host@agency.test",
  reminderGapMinutes: 15,
  rsvpWindowMinutes: 45,
  ...o,
});
const gs = (spec: string): GuestInput[] =>
  // "G001,G002v,G003" — trailing v = VIP
  spec.split(",").map((s, i) => {
    const id = s.replace(/v$/, "");
    return { guestId: id, name: `Name ${id}`, email: `${id.toLowerCase()}@guests.test`, vip: s.endsWith("v"), row: i + 2 };
  });

// Fake interpreter: "yes N [diet...]", "no", "stop", "maybe", "family"
const fake = async (text: string): Promise<Interpretation | null> => {
  const t = text.trim().toLowerCase();
  if (t === "auto") return null;
  if (t.startsWith("yes")) {
    const [, n, ...diet] = t.split(/\s+/);
    return {
      intent: "ATTENDING",
      partySize: Number(n ?? 1),
      dietary: diet.map((d) => ({ label: d.split(":")[0]!, count: Number(d.split(":")[1] ?? 1) })),
      evidence: text,
      engine: "rules",
    };
  }
  if (t === "no") return { intent: "DECLINED", partySize: null, dietary: [], evidence: text, engine: "rules" };
  if (t === "stop") return { intent: "OPT_OUT", partySize: null, dietary: [], evidence: text, engine: "rules" };
  if (t === "family") return { intent: "ATTENDING", partySize: null, dietary: [], evidence: text, engine: "rules" };
  return { intent: "UNCLEAR", partySize: null, dietary: [], evidence: text, engine: "rules" };
};

const run = (e: EventInput, g: GuestInput[], r: ScriptedReply[]) => simulateEvent(e, g, r, fake);
const R = (guestId: string, atMinute: number, text: string): ScriptedReply => ({ guestId, atMinute, text });
const kinds = (s: Awaited<ReturnType<typeof run>>, id: string) => s.outbox.filter((m) => m.guestId === id && m.to !== s.event.hostEmail).map((m) => m.kind);
const guestLines = (s: Awaited<ReturnType<typeof run>>) => s.report!.split("\n").filter((l) => / \| /.test(l));

describe("invitations and subjects", () => {
  it("V9/T22 one invitation per guest, every subject starts with the event ID", async () => {
    const s = await run(ev({ eventId: "EV-77" }), gs("G001,G002,G003"), []);
    expect(s.outbox.filter((m) => m.kind === "INVITATION").map((m) => m.to)).toEqual(["g001@guests.test", "g002@guests.test", "g003@guests.test"]);
    for (const m of s.outbox) expect(m.subject.startsWith("[EV-77] ")).toBe(true);
    const inv = s.outbox[0]!.body.toLowerCase();
    expect(inv).toContain("attending");
    expect(inv).toContain("bringing anyone");
    expect(inv).toContain("dietary");
  });
  it("T23/P5 only guests and host are ever emailed (no caterer)", async () => {
    const g = gs("G001,G002v,G003");
    const s = await run(ev({ venueCapacity: 1 }), g, [R("G001", 1, "yes 2"), R("G003", 2, "maybe")]);
    const allowed = new Set([...g.map((x) => x.email), "host@agency.test"]);
    for (const m of s.outbox) expect(allowed.has(m.to)).toBe(true);
  });
});

describe("reminders", () => {
  it("M1/T16 silent guest gets exactly two reminders, never a third", async () => {
    const s = await run(ev(), gs("G001"), []);
    expect(kinds(s, "G001")).toEqual(["INVITATION", "REMINDER", "REMINDER"]);
    expect(s.outbox.filter((m) => m.kind === "REMINDER").map((m) => m.createdAt)).toEqual(["2026-01-01T04:45:00.000Z", "2026-01-01T05:00:00.000Z"]);
  });
  it("M2 gap 30 / window 45 → one reminder only", async () => {
    expect(kinds(await run(ev({ reminderGapMinutes: 30 }), gs("G001"), []), "G001")).toEqual(["INVITATION", "REMINDER"]);
  });
  it("gap 15 / window 30 → reminder at 30 would be at close, so only one", async () => {
    expect(kinds(await run(ev({ rsvpWindowMinutes: 30 }), gs("G001"), []), "G001")).toEqual(["INVITATION", "REMINDER"]);
  });
  it("M3 reply before first gap → no reminders", async () => {
    expect(kinds(await run(ev(), gs("G001"), [R("G001", 10, "yes 1")]), "G001")).toEqual(["INVITATION"]);
  });
  it("M4 reply at 20 → exactly one reminder", async () => {
    expect(kinds(await run(ev(), gs("G001"), [R("G001", 20, "yes 1")]), "G001")).toEqual(["INVITATION", "REMINDER"]);
  });
  it("reply at the exact reminder minute beats the reminder", async () => {
    expect(kinds(await run(ev(), gs("G001"), [R("G001", 15, "yes 1")]), "G001")).toEqual(["INVITATION"]);
  });
  it("T15 declined guest is never emailed again", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 1, "no")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION"]);
    expect(guestLines(s)).toEqual(["G001 | DECLINED | 0"]);
  });
  it("T08 opt-out guest is never emailed again, even if waitlisting would apply", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 1, "stop")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION"]);
    expect(guestLines(s)).toEqual(["G001 | DECLINED | 0"]);
  });
  it("automatic replies do not count as a reply (reminders continue)", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 1, "auto")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION", "REMINDER", "REMINDER"]);
    expect(guestLines(s)).toEqual(["G001 | NO_REPLY | 0"]);
  });
});

describe("clarification", () => {
  it("I5 maybe → one clarification → yes +1 → attending 2", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 2, "maybe"), R("G001", 5, "yes 2")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION", "CLARIFICATION"]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 2"]);
  });
  it("T05/I6 unclear twice → not attending (DECLINED), no second clarification, no reminders", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 2, "maybe"), R("G001", 20, "not sure")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION", "CLARIFICATION"]);
    expect(guestLines(s)).toEqual(["G001 | DECLINED | 0"]);
  });
  it("I7 unclear and silent after clarification → DECLINED at close", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 2, "maybe")]);
    expect(guestLines(s)).toEqual(["G001 | DECLINED | 0"]);
  });
  it("'coming with my family' (party size unknown) is clarified, never guessed", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 2, "family"), R("G001", 4, "yes 4")]);
    expect(kinds(s, "G001")).toEqual(["INVITATION", "CLARIFICATION"]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 4"]);
  });
});

describe("changed RSVPs and timing", () => {
  it("T09/I8 yes then no frees the seat", async () => {
    const s = await run(ev({ venueCapacity: 2 }), gs("G001,G002"), [R("G001", 5, "yes 2"), R("G002", 6, "yes 2"), R("G001", 20, "no")]);
    expect(guestLines(s)).toEqual(["G001 | DECLINED | 0", "G002 | ATTENDING | 2"]);
  });
  it("husband can no longer come: party 2 → 1", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 5, "yes 2"), R("G001", 25, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 1"]);
  });
  it("T17 reply after the deadline is ignored", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 46, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | NO_REPLY | 0"]);
  });
  it("reply exactly at the deadline counts", async () => {
    const s = await run(ev(), gs("G001"), [R("G001", 45, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 1"]);
  });
  it("T14 duplicate message is processed once", () => {
    const s = createEvent(ev(), gs("G001"), { id: "x", now: new Date(0), newToken: () => "t", replyToFor: () => null });
    const i: Interpretation = { intent: "UNCLEAR", partySize: null, dietary: [], evidence: "", engine: "rules" };
    const meta = { messageId: "m1", source: "email" as const, text: "maybe" };
    applyReply(s, "G001", i, new Date(1000), new Date(1000), meta, () => null);
    expect(applyReply(s, "G001", i, new Date(2000), new Date(2000), meta, () => null)).toBe("duplicate message ignored");
    expect(s.outbox.filter((m) => m.kind === "CLARIFICATION")).toHaveLength(1);
    expect(s.guests[0]!.state).toBe("UNCLEAR");
  });
  it("closing twice produces one final report (idempotent)", () => {
    const s = createEvent(ev(), gs("G001"), { id: "x", now: new Date(0), newToken: () => "t", replyToFor: () => null });
    advance(s, new Date(46 * 60_000), () => null);
    advance(s, new Date(50 * 60_000), () => null);
    expect(s.outbox.filter((m) => m.kind === "FINAL_REPORT")).toHaveLength(1);
  });
  it("grace period: window waits for grace before closing", () => {
    const s = createEvent(ev(), gs("G001"), { id: "x", now: new Date(0), newToken: () => "t", replyToFor: () => null });
    advance(s, new Date(45 * 60_000 + 30_000), () => null, 60_000);
    expect(s.status).toBe("OPEN");
    advance(s, new Date(46 * 60_000), () => null, 60_000);
    expect(s.status).toBe("CLOSED");
  });
});

describe("capacity, VIP priority and waitlist", () => {
  it("K1/T10 VIP replying last still gets seats first", async () => {
    const s = await run(ev({ venueCapacity: 5 }), gs("G001,G002v,G003"), [R("G001", 1, "yes 2"), R("G003", 5, "yes 1"), R("G002", 10, "yes 3")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 2", "G002 | ATTENDING | 3", "G003 | WAITLISTED | 0"]);
    expect(s.report).toContain("Total headcount: 5");
    expect(kinds(s, "G003")).toContain("WAITLIST");
  });
  it("K2 greedy: a later smaller party fills leftover seats", async () => {
    const s = await run(ev({ venueCapacity: 4 }), gs("G001,G002,G003"), [R("G001", 1, "yes 2"), R("G002", 2, "yes 3"), R("G003", 3, "yes 2")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 2", "G002 | WAITLISTED | 0", "G003 | ATTENDING | 2"]);
    expect(s.report).toContain("Total headcount: 4");
  });
  it("K3 exact fit, nobody waitlisted", async () => {
    const s = await run(ev({ venueCapacity: 3 }), gs("G001,G002,G003"), [R("G001", 1, "yes"), R("G002", 2, "yes"), R("G003", 3, "yes")]);
    expect(s.report).toContain("Total headcount: 3");
    expect(s.outbox.some((m) => m.kind === "WAITLIST")).toBe(false);
  });
  it("K4/T12 plus-ones cause overflow: whole party waitlisted, never split", async () => {
    const s = await run(ev({ venueCapacity: 1 }), gs("G001"), [R("G001", 1, "yes 2")]);
    expect(guestLines(s)).toEqual(["G001 | WAITLISTED | 0"]);
    expect(s.report).toContain("Total headcount: 0");
  });
  it("K5/T11 more VIPs than seats: VIPs by reply order, leftover to non-VIP", async () => {
    const s = await run(ev({ venueCapacity: 2 }), gs("G001v,G002v,G003"), [R("G003", 1, "yes 1"), R("G002", 3, "yes 1"), R("G001", 5, "yes 2")]);
    expect(guestLines(s)).toEqual(["G001 | WAITLISTED | 0", "G002 | ATTENDING | 1", "G003 | ATTENDING | 1"]);
  });
  it("K6 late VIP bumps the last non-VIP", async () => {
    const s = await run(ev({ venueCapacity: 2 }), gs("G001,G002,G003v"), [R("G001", 1, "yes 1"), R("G002", 2, "yes 1"), R("G003", 40, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 1", "G002 | WAITLISTED | 0", "G003 | ATTENDING | 1"]);
  });
  it("T13 simultaneous confirmations tie-break by sheet order", async () => {
    const s = await run(ev({ venueCapacity: 1 }), gs("G001,G002"), [R("G002", 5, "yes 1"), R("G001", 5, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 1", "G002 | WAITLISTED | 0"]);
  });
  it("property: capacity is never exceeded for random demand", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let trial = 0; trial < 500; trial++) {
      const cap = 1 + Math.floor(rnd() * 20);
      const guests = Array.from({ length: 1 + Math.floor(rnd() * 15) }, (_, i) => ({
        guestId: `G${i}`,
        vip: rnd() < 0.3,
        state: "ATTENDING",
        partySize: 1 + Math.floor(rnd() * 5),
        confirmedAt: new Date(Math.floor(rnd() * 1e6)).toISOString(),
        row: i,
      }));
      const seats = allocate(guests as never, cap);
      const total = [...seats.values()].reduce((a, b) => a + b, 0);
      expect(total).toBeLessThanOrEqual(cap);
      // every seated party is whole
      for (const [id, n] of seats) expect(n).toBe(guests.find((g) => g.guestId === id)!.partySize);
      // no unseated VIP fits into the remaining seats (greedy is maximal in priority order)
      for (const g of guests) if (!seats.has(g.guestId)) expect(g.partySize).toBeGreaterThan(cap - total);
    }
  });
});

describe("escalation and final report", () => {
  it("E1/T18 silent VIP: NO_REPLY | 0, separate ESCALATION email to host only", async () => {
    const s = await run(ev(), gs("G001,G002,G003,G004v"), [R("G001", 1, "yes 2"), R("G002", 2, "no"), R("G003", 3, "yes 1")]);
    const esc = s.outbox.filter((m) => m.kind === "ESCALATION");
    expect(esc.map((m) => [m.to, m.subject])).toEqual([["host@agency.test", "[EV-01] ESCALATION [G004]"]]);
    expect(guestLines(s)).toContain("G004 | NO_REPLY | 0");
    expect(s.outbox.filter((m) => m.to === "g004@guests.test").map((m) => m.kind)).toEqual(["INVITATION", "REMINDER", "REMINDER"]);
  });
  it("E2/E3 silent non-VIP gets no escalation; two silent VIPs get two", async () => {
    const s = await run(ev(), gs("G001,G002v,G003v"), []);
    expect(s.outbox.filter((m) => m.kind === "ESCALATION").map((m) => m.subject)).toEqual(["[EV-01] ESCALATION [G002]", "[EV-01] ESCALATION [G003]"]);
  });
  it("E4 VIP who replied unclearly is not escalated", async () => {
    const s = await run(ev(), gs("G001v"), [R("G001", 3, "maybe")]);
    expect(s.outbox.some((m) => m.kind === "ESCALATION")).toBe(false);
  });
  it("P1–P3/T19–T21 exact report: one line per guest, total incl. plus-ones, dietary of seated guests only", async () => {
    const s = await run(ev({ venueCapacity: 10 }), gs("G001,G002,G003,G004"), [
      R("G001", 1, "yes 2 vegetarian:1 jain:1"),
      R("G002", 2, "no"),
      R("G003", 3, "yes 1 veg"),
      R("G004", 4, "maybe"),
    ]);
    expect(s.report).toBe(
      [
        "G001 | ATTENDING | 2",
        "G002 | DECLINED | 0",
        "G003 | ATTENDING | 1",
        "G004 | DECLINED | 0",
        "",
        "Total headcount: 3",
        "Dietary requirements:",
        "vegetarian: 2",
        "jain: 1",
      ].join("\n"),
    );
    const finals = s.outbox.filter((m) => m.kind === "FINAL_REPORT");
    expect(finals).toHaveLength(1);
    expect(finals[0]!.subject).toBe("[EV-01] Final headcount");
    expect(finals[0]!.to).toBe("host@agency.test");
    expect(finals[0]!.body).toBe(s.report);
    for (const l of guestLines(s)) expect(l).toMatch(/^\S+ \| (ATTENDING|DECLINED|WAITLISTED|NO_REPLY) \| \d+$/);
  });
  it("matches the PDF example shape exactly", async () => {
    const s = await run(ev({ venueCapacity: 2 }), gs("G001,G002,G003,G004v"), [R("G001", 1, "yes 2"), R("G002", 2, "no"), R("G003", 3, "yes 1")]);
    expect(guestLines(s)).toEqual(["G001 | ATTENDING | 2", "G002 | DECLINED | 0", "G003 | WAITLISTED | 0", "G004 | NO_REPLY | 0"]);
    expect(s.report).toContain("Dietary requirements: none");
    // escalation goes out before the final report
    const order = s.outbox.filter((m) => m.to === "host@agency.test").map((m) => m.kind);
    expect(order).toEqual(["ESCALATION", "FINAL_REPORT"]);
  });
  it("waitlisted guest's dietary needs are not counted", async () => {
    const s = await run(ev({ venueCapacity: 1 }), gs("G001,G002"), [R("G001", 1, "yes 1 vegan"), R("G002", 2, "yes 1 jain")]);
    expect(s.report).toContain("vegan: 1");
    expect(s.report).not.toContain("jain");
  });
});
