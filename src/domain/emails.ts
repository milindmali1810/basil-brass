// Every email the system can send. Subjects ALWAYS start with "[<event_id>] ".
import type { EventInput, EventState, Guest } from "./types";

export const prefix = (e: EventInput) => `[${e.eventId}]`;

const SIGN = "Warm regards,\nBasil & Brass Events";

export function fmtTime(iso: string): string {
  return (
    new Date(iso).toLocaleString("en-IN", {
      timeZone: "Asia/Kolkata",
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }) + " IST"
  );
}

const QUESTIONS = `Just reply to this email in your own words and let us know:
  1. Are you attending?
  2. Are you bringing anyone? If so, how many people in total, including you?
  3. Do you or your guests have any dietary requirements (for example vegetarian, Jain, vegan, gluten-free)?`;

const STOP = `If you would rather not receive any more emails about this event, simply reply "stop".`;

export function invitation(s: EventState, g: Guest) {
  return {
    subject: `${prefix(s.event)} You're invited: ${s.event.eventName}`,
    body: `Dear ${g.name},

You are warmly invited to ${s.event.eventName} (event ${s.event.eventId}).

${QUESTIONS}

Please reply by ${fmtTime(s.closesAt)}.

${STOP}

${SIGN}`,
  };
}

export function reminder(s: EventState, g: Guest, n: number) {
  return {
    subject: `${prefix(s.event)} Reminder ${n} of 2: ${s.event.eventName}`,
    body: `Dear ${g.name},

We haven't heard back from you about ${s.event.eventName} yet, and we'd love to know if you can join us.

${QUESTIONS}

RSVPs close at ${fmtTime(s.closesAt)}.

${STOP}

${SIGN}`,
  };
}

export function clarification(s: EventState, g: Guest, reason: string) {
  return {
    subject: `${prefix(s.event)} Quick question about your RSVP`,
    body: `Dear ${g.name},

Thank you for your reply. We want to get your seat right, but we weren't completely sure: ${reason}

Could you please reply with:
  - Yes or No: are you attending?
  - The total number of people in your party, including you (for example "2")
  - Any dietary requirements

If we can't confirm your RSVP by ${fmtTime(s.closesAt)}, we will have to count you as not attending.

${SIGN}`,
  };
}

export function waitlist(s: EventState, g: Guest) {
  return {
    subject: `${prefix(s.event)} You are on the waitlist`,
    body: `Dear ${g.name},

Thank you for confirming for ${s.event.eventName}. Unfortunately the venue has reached its capacity of ${s.event.venueCapacity}, so your party of ${g.partySize} could not be seated.

You are on the WAITLIST. Your seat is NOT confirmed. The host will contact you directly if a place becomes available.

We're sorry for the inconvenience.

${SIGN}`,
  };
}

export function escalation(s: EventState, g: Guest) {
  return {
    subject: `${prefix(s.event)} ESCALATION [${g.guestId}]`,
    body: `VIP guest ${g.guestId} (${g.name}, ${g.email}) did not reply before the RSVP window for ${s.event.eventName} closed at ${fmtTime(s.closesAt)}.

They have NOT been counted in the headcount. This is your call: please contact them directly if you want to hold a seat.

— Basil & Brass automated RSVP`,
  };
}

export function finalReport(s: EventState, report: string) {
  return { subject: `${prefix(s.event)} Final headcount`, body: report };
}

export function validationError(eventId: string, messages: string[]) {
  return {
    subject: `[${eventId}] Guest list problem: nothing was sent`,
    body: `Hello,

The guest list you uploaded for event ${eventId} could not be used, so NO emails have been sent to any guest.

Please fix the following and upload the file again:
${messages.map((m) => `  - ${m}`).join("\n")}

— Basil & Brass automated RSVP`,
  };
}
