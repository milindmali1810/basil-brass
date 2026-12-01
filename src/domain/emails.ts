// Every email the system can send. Subjects ALWAYS start with "[<event_id>] ".
// Tone: warm, courteous, concise — written as the Basil & Brass team, not as a machine.
import type { EventInput, EventState, Guest } from "./types";

export const prefix = (e: EventInput) => `[${e.eventId}]`;

const SIGN = "Warm regards,\nThe Basil & Brass Events team";
const SYSTEM_SIGN = "Basil & Brass Events · Automated RSVP desk";

/** e.g. "9:56 am IST on Tuesday, 1 December" */
export function fmtTime(iso: string): string {
  const parts = new Intl.DateTimeFormat("en-IN", {
    timeZone: "Asia/Kolkata",
    weekday: "long",
    day: "numeric",
    month: "long",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  }).formatToParts(new Date(iso));
  const p = Object.fromEntries(parts.map((x) => [x.type, x.value]));
  return `${p.hour}:${p.minute} ${(p.dayPeriod ?? "").toLowerCase()} IST on ${p.weekday}, ${p.day} ${p.month}`;
}

const QUESTIONS = `  •  Will you be attending?
  •  Will you be bringing anyone? If so, how many of you in total, including yourself?
  •  Do you or your guests have any dietary requirements? (for example vegetarian, Jain, vegan or gluten-free)`;

const EXAMPLE = `A short reply in your own words is perfect, for example: "Yes, I'll come with my wife. I'm vegetarian."`;

const STOP_FOOTER = `—
Prefer not to receive further emails about this event? Simply reply "stop" and we won't contact you again.`;

export function invitation(s: EventState, g: Guest) {
  return {
    subject: `${prefix(s.event)} You're invited: ${s.event.eventName}`,
    body: `Dear ${g.name},

It would be our pleasure to welcome you to ${s.event.eventName}.

To help us plan the evening, could you simply reply to this email and let us know:

${QUESTIONS}

${EXAMPLE}

We would be grateful for your reply by ${fmtTime(s.closesAt)}.

We look forward to hosting you.

${SIGN}

${STOP_FOOTER}`,
  };
}

export function reminder(s: EventState, g: Guest, n: number) {
  const last = n >= 2;
  return {
    subject: `${prefix(s.event)} ${last ? "Final reminder" : "A gentle reminder"}: ${s.event.eventName}`,
    body: `Dear ${g.name},

${
  last
    ? `We're finalising numbers for ${s.event.eventName} shortly and would still love to hear from you.`
    : `Just a gentle reminder that we haven't yet received your reply for ${s.event.eventName}, and we would love to know whether you can join us.`
}

When you have a moment, please reply to this email and let us know:

${QUESTIONS}

RSVPs close at ${fmtTime(s.closesAt)}.${last ? " This is the last reminder we will send." : ""}

${SIGN}

${STOP_FOOTER}`,
  };
}

export function clarification(s: EventState, g: Guest, reason: string) {
  return {
    subject: `${prefix(s.event)} Just checking your RSVP`,
    body: `Dear ${g.name},

Thank you for getting back to us, we really appreciate it. We want to make sure we have your RSVP exactly right, but ${reason}

Could you reply with a quick confirmation?

  •  Will you be attending: yes or no?
  •  How many people in total, including yourself? (for example "2")
  •  Any dietary requirements?

If we don't hear back by ${fmtTime(s.closesAt)}, we will unfortunately have to mark you as not attending so that we can confirm final numbers with the venue.

${SIGN}`,
  };
}

export function waitlist(s: EventState, g: Guest) {
  const party = g.partySize === 1 ? "a seat" : `seats for your party of ${g.partySize}`;
  return {
    subject: `${prefix(s.event)} Your RSVP: you're on the waitlist`,
    body: `Dear ${g.name},

Thank you so much for letting us know you'd like to join us at ${s.event.eventName}.

We're sorry to say that the venue has now reached its full capacity of ${s.event.venueCapacity} guests, so we are unable to confirm ${party} at this time. You have been placed on our waitlist.

Please note that your place is not confirmed. If a seat becomes available, the host will contact you directly.

Thank you for your understanding. We very much hope to welcome you at a future event.

${SIGN}`,
  };
}

export function escalation(s: EventState, g: Guest) {
  return {
    subject: `${prefix(s.event)} ESCALATION [${g.guestId}]`,
    body: `Hello,

A VIP guest has not replied before the RSVP window for ${s.event.eventName} closed at ${fmtTime(s.closesAt)}.

  Guest:  ${g.guestId} · ${g.name}
  Email:  ${g.email}
  Contact so far:  invitation${g.remindersSent ? ` and ${g.remindersSent} reminder${g.remindersSent > 1 ? "s" : ""}` : ""}, no reply

As agreed, they have not been included in the final headcount. Whether to hold a seat for them is your call; you may wish to contact them personally.

${SYSTEM_SIGN}`,
  };
}

// The final report body is the exact machine-readable format required by the brief — no extra prose.
export function finalReport(s: EventState, report: string) {
  return { subject: `${prefix(s.event)} Final headcount`, body: report };
}

export function validationError(eventId: string, messages: string[]) {
  return {
    subject: `[${eventId}] Guest list needs attention: no emails sent`,
    body: `Hello,

We couldn't start the RSVP for event ${eventId} because the guest list you uploaded has ${messages.length === 1 ? "a problem" : "a few problems"}. To be safe, no emails have been sent to any guest.

Please correct the following and upload the file again:

${messages.map((m) => `  •  ${m}`).join("\n")}

${SYSTEM_SIGN}`,
  };
}
