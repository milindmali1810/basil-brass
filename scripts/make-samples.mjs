// Generates sample workbooks in ./samples (synthetic data only; .test addresses are never delivered).
// Usage: node scripts/make-samples.mjs
import ExcelJS from "exceljs";
import { mkdirSync } from "node:fs";

const G = ["guest_id", "name", "email", "vip"];
const E = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

async function book(name, { guests, event, omit } = {}) {
  const wb = new ExcelJS.Workbook();
  if (omit !== "Guests") {
    const ws = wb.addWorksheet("Guests");
    ws.addRow(G);
    (guests ?? []).forEach((r) => ws.addRow(r));
  }
  if (omit !== "Event") {
    const ws = wb.addWorksheet("Event");
    ws.addRow(E);
    if (event) ws.addRow(event);
  }
  await wb.xlsx.writeFile(`samples/${name}`);
  console.log("wrote samples/" + name);
}

mkdirSync("samples", { recursive: true });
const guests = [
  ["G001", "Neha Joshi", "neha.joshi@guests.test", "Yes"],
  ["G002", "Rohan Mehta", "rohan.mehta@guests.test", "No"],
  ["G003", "Ananya Iyer", "ananya.iyer@guests.test", "No"],
  ["G004", "Vikram Rao", "vikram.rao@guests.test", "Yes"],
  ["G005", "Sara Khan", "sara.khan@guests.test", "No"],
];
await book("valid-demo-6min.xlsx", { guests, event: ["EV-02", "Demo Client Dinner", 5, "host@agency.test", 2, 6] });
await book("valid-standard-45min.xlsx", { guests, event: ["EV-03", "Quarterly Offsite", 60, "host@agency.test", 15, 45] });
await book("invalid-missing-event-sheet.xlsx", { guests, omit: "Event" });
await book("invalid-empty-guest-list.xlsx", { guests: [], event: ["EV-04", "Empty", 10, "host@agency.test", 15, 45] });
await book("invalid-guest-missing-email.xlsx", {
  guests: [guests[0], ["G002", "Rohan Mehta", "", "No"]],
  event: ["EV-05", "Missing Email", 10, "host@agency.test", 15, 45],
});
await book("invalid-missing-host-email.xlsx", { guests, event: ["EV-06", "No Host", 10, "", 15, 45] });
