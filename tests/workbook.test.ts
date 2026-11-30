import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { parseWorkbook } from "@/domain/workbook";
import { makeWorkbook, guests } from "./helpers";

const codes = (r: Awaited<ReturnType<typeof parseWorkbook>>) => (r.ok ? [] : r.errors.map((e) => e.code));

describe("workbook parsing — the official template", () => {
  it("parses the provided template exactly", async () => {
    const r = await parseWorkbook(readFileSync(path.join(__dirname, "fixtures/template.xlsx")));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event).toEqual({
      eventId: "EV-01",
      eventName: "Annual Client Dinner",
      venueCapacity: 60,
      hostEmail: "host@example.com",
      reminderGapMinutes: 15,
      rsvpWindowMinutes: 45,
    });
    expect(r.guests).toEqual([{ guestId: "G001", name: "Neha Joshi", email: "neha.joshi@example.com", vip: true, row: 2 }]);
  });
});

describe("workbook parsing — unseen valid shapes", () => {
  it("accepts many guests with mixed VIP formats, whitespace, unicode and numbers stored as text", async () => {
    const r = await parseWorkbook(
      await makeWorkbook({
        guests: [
          [" G1 ", "  Zoë  Ål ", " ZOE@Mail.Test ", "y"],
          ["G2", "राहुल शर्मा", "mailto:rahul@mail.test", false],
          ["G3", "Priya", { text: "priya@mail.test", hyperlink: "mailto:priya@mail.test" }, ""],
          ["G4", "Sam", "sam@mail.test", "TRUE"],
        ],
        event: [["EV-77", "Offsite", "4", "Host@Agency.test", "10", 30]],
      }),
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.event.venueCapacity).toBe(4);
    expect(r.event.hostEmail).toBe("host@agency.test");
    expect(r.guests.map((g) => [g.guestId, g.email, g.vip])).toEqual([
      ["G1", "zoe@mail.test", true],
      ["G2", "rahul@mail.test", false],
      ["G3", "priya@mail.test", false],
      ["G4", "sam@mail.test", true],
    ]);
    expect(r.guests[0]!.name).toBe("Zoë Ål");
  });

  it("finds sheets by name case-insensitively and by header signature", async () => {
    const r = await parseWorkbook(await makeWorkbook({ guestSheetName: "Sheet1", eventSheetName: "EVENT" }));
    expect(r.ok).toBe(true);
  });

  it("matches headers regardless of case, spacing and column order", async () => {
    const r = await parseWorkbook(
      await makeWorkbook({
        guestHeaders: ["Email", "VIP", "Guest ID", "Name"],
        guests: [["a@b.test", "No", "G9", "A"]],
        eventHeaders: ["RSVP Window Minutes", "Reminder Gap Minutes", "Host Email", "Venue Capacity", "Event Name", "Event ID"],
        event: [[45, 15, "h@b.test", 10, "Dinner", "EV-09"]],
      }),
    );
    expect(r.ok && r.guests[0]!.guestId).toBe("G9");
    expect(r.ok && r.event.eventId).toBe("EV-09");
  });

  it("ignores fully blank rows and reads cached formula results", async () => {
    const r = await parseWorkbook(
      await makeWorkbook({
        guests: [["G1", "A", "a@b.test", "No"], [null, null, null, null], ["G2", "B", "b@b.test", "No"]],
        event: [["EV-1", "X", { formula: "30*2", result: 60 }, "h@b.test", 15, 45]],
      }),
    );
    expect(r.ok && r.guests.length).toBe(2);
    expect(r.ok && r.event.venueCapacity).toBe(60);
  });

  it("warns (not fails) when the window exceeds two hours or gap ≥ window", async () => {
    const r = await parseWorkbook(await makeWorkbook({ event: [["EV-1", "X", 10, "h@b.test", 200, 150]] }));
    expect(r.ok).toBe(true);
    expect(r.warnings.join(" ")).toMatch(/120 minutes/);
    expect(r.warnings.join(" ")).toMatch(/no reminders/);
  });
});

describe("workbook parsing — exceptions (nothing may be sent)", () => {
  it("T01 missing Guests sheet", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: null })))).toContain("MISSING_SHEET");
  });
  it("T01 missing Event sheet still reports host-less error", async () => {
    const r = await parseWorkbook(await makeWorkbook({ event: null }));
    expect(codes(r)).toEqual(["MISSING_SHEET"]);
  });
  it("T02 empty guest list", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: [] })))).toEqual(["EMPTY_GUEST_LIST"]);
  });
  it("T03 guest with no email names the guest and row; host is still known", async () => {
    const r = await parseWorkbook(await makeWorkbook({ guests: [["G001", "A", "a@b.test", "No"], ["G002", "B", "", "No"]] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors).toEqual([expect.objectContaining({ code: "MISSING_GUEST_EMAIL", row: 3 })]);
    expect(r.errors[0]!.message).toContain("G002");
    expect(r.partialEvent).toEqual({ eventId: "EV-01", hostEmail: "host@agency.test" });
  });
  it("T03b invalid guest email", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: [["G1", "A", "not-an-email", "No"]] })))).toEqual(["INVALID_GUEST_EMAIL"]);
  });
  it("T04 duplicate guest IDs", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: [["G1", "A", "a@b.test", "No"], ["g1", "B", "b@b.test", "No"]] })))).toEqual([
      "DUPLICATE_GUEST_ID",
    ]);
  });
  it("missing host email: error and no host to notify", async () => {
    const r = await parseWorkbook(await makeWorkbook({ event: [["EV-1", "X", 10, "", 15, 45]] }));
    expect(codes(r)).toEqual(["MISSING_HOST_EMAIL"]);
    expect(!r.ok && r.partialEvent.hostEmail).toBeNull();
  });
  it("missing event id, bad capacity, bad gap, bad window — all reported together", async () => {
    const r = await parseWorkbook(await makeWorkbook({ event: [["", "X", "abc", "h@b.test", 0, -5]] }));
    expect(codes(r).sort()).toEqual(["INVALID_CAPACITY", "INVALID_REMINDER_GAP", "INVALID_RSVP_WINDOW", "MISSING_EVENT_ID"]);
  });
  it("fractional capacity is rejected", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ event: [["EV-1", "X", 2.5, "h@b.test", 15, 45]] })))).toEqual(["INVALID_CAPACITY"]);
  });
  it("empty event sheet", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ event: [] })))).toEqual(["EMPTY_EVENT"]);
  });
  it("missing required columns", async () => {
    const r = await parseWorkbook(await makeWorkbook({ guestHeaders: ["guest_id", "name", "vip"], guests: [["G1", "A", "No"]] }));
    expect(codes(r)).toEqual(["MISSING_COLUMN"]);
  });
  it("invalid VIP flag", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: [["G1", "A", "a@b.test", "maybe"]] })))).toEqual(["INVALID_VIP"]);
  });
  it("garbage bytes are a handled error, not a crash", async () => {
    expect(codes(await parseWorkbook(new TextEncoder().encode("hello, this is a csv\n1,2,3")))).toEqual(["FILE_UNREADABLE"]);
    expect(codes(await parseWorkbook(new Uint8Array()))).toEqual(["FILE_UNREADABLE"]);
  });
  it("too many guests", async () => {
    expect(codes(await parseWorkbook(await makeWorkbook({ guests: guests(501) })))).toEqual(["TOO_MANY_GUESTS"]);
  });
});
