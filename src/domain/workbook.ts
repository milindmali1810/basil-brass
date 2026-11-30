// Workbook ingestion: reads the uploaded .xlsx, finds the Guests and Event sheets,
// and validates the WHOLE file before anything is sent. Workbook content is untrusted:
// formulas are never evaluated (only cached results are read), macros/links are ignored.
import ExcelJS from "exceljs";
import type { EventInput, GuestInput } from "./types";

export interface ValidationIssue {
  code: string;
  message: string;
  sheet?: string;
  row?: number;
  field?: string;
}

export type ParseResult =
  | { ok: true; event: EventInput; guests: GuestInput[]; warnings: string[] }
  | {
      ok: false;
      errors: ValidationIssue[];
      warnings: string[];
      // Whatever could be read, so the host can still be told by email.
      partialEvent: { eventId: string | null; hostEmail: string | null };
    };

export const MAX_GUESTS = 500;
const EMAIL_RE = /^[^\s@<>(),;:"\[\]]+@[^\s@<>(),;:"\[\]]+\.[^\s@<>(),;:"\[\]]{2,}$/;

export function isValidEmail(v: string): boolean {
  return v.length <= 254 && EMAIL_RE.test(v);
}

const GUEST_FIELDS = {
  guest_id: ["guest_id", "guestid", "id", "guest"],
  name: ["name", "guest_name", "full_name"],
  email: ["email", "email_address", "e_mail", "mail"],
  vip: ["vip", "is_vip", "vip_status"],
} as const;

const EVENT_FIELDS = {
  event_id: ["event_id", "eventid", "id"],
  event_name: ["event_name", "eventname", "name"],
  venue_capacity: ["venue_capacity", "capacity", "venuecapacity"],
  host_email: ["host_email", "hostemail", "host"],
  reminder_gap_minutes: ["reminder_gap_minutes", "reminder_gap", "reminder_minutes", "reminder_gap_mins"],
  rsvp_window_minutes: ["rsvp_window_minutes", "rsvp_window", "window_minutes", "rsvp_window_mins"],
} as const;

type Cell = string | number | boolean | null;

function normHeader(v: unknown): string {
  return String(cellValue(v) ?? "")
    .trim()
    .toLowerCase()
    .replace(/[\s\-.]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/** Convert any ExcelJS cell value to a plain primitive. Formulas yield their cached result only. */
export function cellValue(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return v;
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return v.toISOString();
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) return o.richText.map((r: { text?: string }) => r.text ?? "").join("");
    if ("hyperlink" in o && "text" in o) return cellValue(o.text);
    if ("formula" in o || "sharedFormula" in o) return cellValue(o.result);
    if ("error" in o) return null;
    if ("text" in o) return cellValue(o.text);
  }
  return null;
}

function asText(v: Cell): string {
  if (v === null) return "";
  return String(v).replace(/\s+/g, " ").trim();
}

function asEmail(v: Cell): string {
  return asText(v).replace(/^mailto:/i, "").trim().toLowerCase();
}

function asNumber(v: Cell): number | null {
  if (v === null || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = String(v).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

const VIP_TRUE = new Set(["yes", "y", "true", "1", "vip", "x"]);
const VIP_FALSE = new Set(["no", "n", "false", "0", "", "-"]);

function asVip(v: Cell): boolean | null {
  if (typeof v === "boolean") return v;
  const s = asText(v).toLowerCase();
  if (VIP_TRUE.has(s)) return true;
  if (VIP_FALSE.has(s)) return false;
  return null;
}

interface Table {
  sheetName: string;
  headerRow: number;
  columns: Record<string, number>; // canonical field -> column index (1-based)
  rows: { row: number; values: Cell[] }[];
}

function readTable(ws: ExcelJS.Worksheet, fields: Record<string, readonly string[]>): Table | null {
  // Header = first non-empty row within the first 5 rows.
  for (let r = 1; r <= Math.min(5, ws.rowCount); r++) {
    const row = ws.getRow(r);
    const headers: string[] = [];
    row.eachCell({ includeEmpty: true }, (cell, col) => (headers[col] = normHeader(cell.value)));
    if (!headers.some(Boolean)) continue;
    const columns: Record<string, number> = {};
    for (const [field, aliases] of Object.entries(fields)) {
      const idx = headers.findIndex((h) => h && aliases.includes(h));
      if (idx > 0) columns[field] = idx;
    }
    const rows: Table["rows"] = [];
    for (let rr = r + 1; rr <= ws.rowCount; rr++) {
      const values: Cell[] = [];
      ws.getRow(rr).eachCell({ includeEmpty: true }, (cell, col) => (values[col] = cellValue(cell.value)));
      if (values.some((x) => asText(x ?? null) !== "")) rows.push({ row: rr, values });
    }
    return { sheetName: ws.name, headerRow: r, columns, rows };
  }
  return { sheetName: ws.name, headerRow: 1, columns: {}, rows: [] };
}

function findSheet(wb: ExcelJS.Workbook, names: string[], signature: string[]): ExcelJS.Worksheet | undefined {
  const byName = wb.worksheets.find((ws) => names.includes(ws.name.trim().toLowerCase()));
  if (byName) return byName;
  // Fallback: a sheet whose header row contains the signature columns.
  return wb.worksheets.find((ws) => {
    const hdr: string[] = [];
    ws.getRow(1).eachCell((c) => hdr.push(normHeader(c.value)));
    return signature.every((s) => hdr.includes(s));
  });
}

export async function parseWorkbook(data: ArrayBuffer | Uint8Array): Promise<ParseResult> {
  const errors: ValidationIssue[] = [];
  const warnings: string[] = [];
  const partialEvent = { eventId: null as string | null, hostEmail: null as string | null };
  const fail = () => ({ ok: false as const, errors, warnings, partialEvent });

  const wb = new ExcelJS.Workbook();
  try {
    const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
    // ExcelJS typings want a Node Buffer.
    await wb.xlsx.load(Buffer.from(bytes) as unknown as ExcelJS.Buffer);
  } catch {
    errors.push({
      code: "FILE_UNREADABLE",
      message: "The file could not be read as an Excel workbook (.xlsx). Please upload the guest list using the provided template.",
    });
    return fail();
  }

  const guestSheet = findSheet(wb, ["guests", "guest", "guest list", "guest_list", "roster"], ["guest_id", "email"]);
  const eventSheet = findSheet(wb, ["event", "events", "event details", "event_details"], ["event_id", "host_email"]);
  if (!guestSheet)
    errors.push({ code: "MISSING_SHEET", sheet: "Guests", message: 'The workbook has no "Guests" sheet (guest_id, name, email, vip).' });
  if (!eventSheet)
    errors.push({
      code: "MISSING_SHEET",
      sheet: "Event",
      message: 'The workbook has no "Event" sheet (event_id, event_name, venue_capacity, host_email, reminder_gap_minutes, rsvp_window_minutes).',
    });

  // ---------- Event sheet ----------
  let event: EventInput | null = null;
  if (eventSheet) {
    const t = readTable(eventSheet, EVENT_FIELDS)!;
    for (const f of Object.keys(EVENT_FIELDS))
      if (!(f in t.columns))
        errors.push({ code: "MISSING_COLUMN", sheet: t.sheetName, field: f, message: `The Event sheet is missing the "${f}" column.` });
    const first = t.rows[0];
    if (!first) {
      errors.push({ code: "EMPTY_EVENT", sheet: t.sheetName, message: "The Event sheet has no event row." });
    } else {
      if (t.rows.length > 1) warnings.push(`The Event sheet has ${t.rows.length} rows; only the first (row ${first.row}) is used.`);
      const get = (f: string): Cell => (t.columns[f] ? (first.values[t.columns[f]!] ?? null) : null);
      const row = first.row;
      const sheet = t.sheetName;
      const eventId = asText(get("event_id"));
      const eventName = asText(get("event_name"));
      const hostEmail = asEmail(get("host_email"));
      const cap = asNumber(get("venue_capacity"));
      const gap = asNumber(get("reminder_gap_minutes"));
      const win = asNumber(get("rsvp_window_minutes"));
      partialEvent.eventId = eventId && !/[\r\n]/.test(eventId) ? eventId : null;

      if ("event_id" in t.columns && !eventId)
        errors.push({ code: "MISSING_EVENT_ID", sheet, row, field: "event_id", message: "The event has no event_id." });
      else if (eventId.length > 40)
        errors.push({ code: "INVALID_EVENT_ID", sheet, row, field: "event_id", message: "The event_id is longer than 40 characters." });
      if ("event_name" in t.columns && !eventName) warnings.push("The event has no event_name; the event_id will be used instead.");
      if ("host_email" in t.columns && !hostEmail)
        errors.push({ code: "MISSING_HOST_EMAIL", sheet, row, field: "host_email", message: "The event has no host_email, so there is nobody to report to." });
      else if (hostEmail && !isValidEmail(hostEmail))
        errors.push({ code: "INVALID_HOST_EMAIL", sheet, row, field: "host_email", message: `The host_email "${hostEmail}" is not a valid email address.` });
      else if (hostEmail) partialEvent.hostEmail = hostEmail;
      if ("venue_capacity" in t.columns && (cap === null || !Number.isInteger(cap) || cap < 1))
        errors.push({ code: "INVALID_CAPACITY", sheet, row, field: "venue_capacity", message: "venue_capacity must be a whole number of at least 1." });
      if ("reminder_gap_minutes" in t.columns && (gap === null || gap <= 0))
        errors.push({ code: "INVALID_REMINDER_GAP", sheet, row, field: "reminder_gap_minutes", message: "reminder_gap_minutes must be a number greater than 0." });
      if ("rsvp_window_minutes" in t.columns && (win === null || win <= 0))
        errors.push({ code: "INVALID_RSVP_WINDOW", sheet, row, field: "rsvp_window_minutes", message: "rsvp_window_minutes must be a number greater than 0." });
      if (win !== null && win > 7 * 24 * 60)
        errors.push({ code: "INVALID_RSVP_WINDOW", sheet, row, field: "rsvp_window_minutes", message: "rsvp_window_minutes cannot be more than 7 days." });
      if (win !== null && win > 120) warnings.push(`The RSVP window is ${win} minutes; the owner expects results within 120 minutes.`);
      if (gap !== null && win !== null && gap > 0 && gap >= win) warnings.push("reminder_gap_minutes is not shorter than the RSVP window, so no reminders will be sent.");

      if (eventId && hostEmail && cap !== null && gap !== null && win !== null)
        event = {
          eventId,
          eventName: eventName || eventId,
          venueCapacity: cap,
          hostEmail,
          reminderGapMinutes: gap,
          rsvpWindowMinutes: win,
        };
    }
  }

  // ---------- Guests sheet ----------
  const guests: GuestInput[] = [];
  if (guestSheet) {
    const t = readTable(guestSheet, GUEST_FIELDS)!;
    const sheet = t.sheetName;
    for (const f of ["guest_id", "email"] as const)
      if (!(f in t.columns)) errors.push({ code: "MISSING_COLUMN", sheet, field: f, message: `The Guests sheet is missing the "${f}" column.` });
    if (!("name" in t.columns)) warnings.push('The Guests sheet has no "name" column; guest IDs will be used as names.');
    if (!("vip" in t.columns)) warnings.push('The Guests sheet has no "vip" column; nobody is treated as a VIP.');

    if (t.rows.length === 0) errors.push({ code: "EMPTY_GUEST_LIST", sheet, message: "The guest list is empty." });
    if (t.rows.length > MAX_GUESTS)
      errors.push({ code: "TOO_MANY_GUESTS", sheet, message: `The guest list has ${t.rows.length} guests; the maximum is ${MAX_GUESTS}.` });

    if ("guest_id" in t.columns && "email" in t.columns) {
      const seenIds = new Map<string, number>();
      const seenEmails = new Map<string, string>();
      for (const { row, values } of t.rows) {
        const get = (f: string): Cell => (t.columns[f] ? (values[t.columns[f]!] ?? null) : null);
        const guestId = asText(get("guest_id"));
        const email = asEmail(get("email"));
        const name = asText(get("name"));
        const vip = "vip" in t.columns ? asVip(get("vip")) : false;
        const label = guestId || `row ${row}`;
        if (!guestId) errors.push({ code: "MISSING_GUEST_ID", sheet, row, field: "guest_id", message: `Row ${row}: the guest has no guest_id.` });
        else if (/[|\r\n]/.test(guestId) || guestId.length > 40)
          errors.push({ code: "INVALID_GUEST_ID", sheet, row, field: "guest_id", message: `Row ${row}: guest_id "${guestId}" is too long or contains "|".` });
        else if (seenIds.has(guestId.toLowerCase()))
          errors.push({
            code: "DUPLICATE_GUEST_ID",
            sheet,
            row,
            field: "guest_id",
            message: `Row ${row}: guest_id ${guestId} is already used on row ${seenIds.get(guestId.toLowerCase())}.`,
          });
        else seenIds.set(guestId.toLowerCase(), row);
        if (!email) errors.push({ code: "MISSING_GUEST_EMAIL", sheet, row, field: "email", message: `Guest ${label} (row ${row}) has no email address.` });
        else if (!isValidEmail(email))
          errors.push({ code: "INVALID_GUEST_EMAIL", sheet, row, field: "email", message: `Guest ${label} (row ${row}) has an invalid email "${email}".` });
        else if (seenEmails.has(email)) warnings.push(`Guests ${seenEmails.get(email)} and ${label} share the email ${email}.`);
        else seenEmails.set(email, label);
        if (vip === null)
          errors.push({ code: "INVALID_VIP", sheet, row, field: "vip", message: `Guest ${label} (row ${row}): vip must be Yes or No.` });
        guests.push({ guestId, name: name || guestId, email, vip: vip ?? false, row });
      }
    }
  }

  if (errors.length > 0 || !event) {
    if (errors.length === 0) errors.push({ code: "INVALID_EVENT", message: "The event details could not be read." });
    return fail();
  }
  return { ok: true, event, guests, warnings };
}
