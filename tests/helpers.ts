import ExcelJS from "exceljs";

type Row = (string | number | boolean | null | object)[];

export const GUEST_HEADERS = ["guest_id", "name", "email", "vip"];
export const EVENT_HEADERS = ["event_id", "event_name", "venue_capacity", "host_email", "reminder_gap_minutes", "rsvp_window_minutes"];

export interface BookSpec {
  guests?: Row[] | null; // null = omit sheet
  event?: Row[] | null;
  guestHeaders?: string[];
  eventHeaders?: string[];
  guestSheetName?: string;
  eventSheetName?: string;
}

/** Build an in-memory workbook in the template's shape (unseen-case fixture generator). */
export async function makeWorkbook(spec: BookSpec = {}): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  if (spec.guests !== null) {
    const ws = wb.addWorksheet(spec.guestSheetName ?? "Guests");
    ws.addRow(spec.guestHeaders ?? GUEST_HEADERS);
    for (const r of spec.guests ?? [["G001", "Neha Joshi", "neha@guests.test", "Yes"]]) ws.addRow(r);
  }
  if (spec.event !== null) {
    const ws = wb.addWorksheet(spec.eventSheetName ?? "Event");
    ws.addRow(spec.eventHeaders ?? EVENT_HEADERS);
    for (const r of spec.event ?? [["EV-01", "Annual Client Dinner", 60, "host@agency.test", 15, 45]]) ws.addRow(r);
  }
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export function guests(n: number, opts: { vip?: number[]; domain?: string } = {}): Row[] {
  return Array.from({ length: n }, (_, i) => {
    const id = `G${String(i + 1).padStart(3, "0")}`;
    return [id, `Guest ${i + 1}`, `${id.toLowerCase()}@${opts.domain ?? "guests.test"}`, opts.vip?.includes(i + 1) ? "Yes" : "No"];
  });
}
