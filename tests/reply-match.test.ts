import { describe, expect, it } from "vitest";
import { matchReply, type HeadInfo, type MatchContext } from "@/services/reply-match";

const ctx: MatchContext = {
  eventUuid: "48db4fb9-8c1e-4093-91d9-7d90d0f310c6",
  eventId: "EV-TEST2",
  self: "owner@gmail.com",
  guests: [
    { guestId: "G001", email: "owner+neha@gmail.com", token: "abc123def456" },
    { guestId: "G002", email: "rohan@guest.in", token: "zzz999yyy888" },
  ],
};
const h = (o: Partial<HeadInfo>): HeadInfo => ({ messageId: "<x@mail.gmail.com>", from: "", to: [], subject: "", inReplyTo: "", references: "", ...o });

describe("matching inbox messages to guests", () => {
  it("1. per-guest reply address", () => {
    expect(matchReply(h({ from: "someone@else.com", to: ["owner+bb-abc123def456@gmail.com"], subject: "Re: hello" }), ctx)).toEqual({ guestId: "G001", by: "reply-address" });
  });
  it("2. threading headers point at our invitation", () => {
    const r = matchReply(h({ from: "new@addr.com", to: ["owner@gmail.com"], subject: "re", inReplyTo: `<${ctx.eventUuid}.INVITATION-G002-1@basil-brass.app>` }), ctx);
    expect(r).toEqual({ guestId: "G002", by: "thread" });
  });
  it("3. a guest replying from their own address, Reply-To ignored by their mail app", () => {
    expect(matchReply(h({ from: "Rohan@Guest.in", to: ["owner@gmail.com"], subject: "Re: [EV-TEST2] You're invited" }), ctx)).toEqual({ guestId: "G002", by: "sender" });
  });
  it("4. organiser self-test: Gmail replies to the original alias, not the Reply-To", () => {
    const r = matchReply(h({ from: "owner@gmail.com", to: ["owner+neha@gmail.com"], subject: "Re: [EV-TEST2] You're invited: Basil & Brass Reply Test" }), ctx);
    expect(r).toEqual({ guestId: "G001", by: "self-test" });
  });
  it("ignores our own outgoing invitations that land in the inbox when sending to yourself", () => {
    expect(matchReply(h({ from: "owner@gmail.com", to: ["owner+neha@gmail.com"], subject: "[EV-TEST2] You're invited" }), ctx).guestId).toBeNull();
    expect(matchReply(h({ messageId: `<${ctx.eventUuid}.INVITATION-G001-1@basil-brass.app>`, from: "owner@gmail.com", to: ["owner+neha@gmail.com"], subject: "[EV-TEST2] You're invited" }), ctx)).toEqual({ guestId: null, reason: "our own outgoing email" });
  });
  it("ignores other events, strangers and unrelated mail", () => {
    expect(matchReply(h({ from: "rohan@guest.in", subject: "Re: [EV-OTHER] You're invited" }), ctx).guestId).toBeNull();
    expect(matchReply(h({ from: "stranger@x.com", subject: "Re: [EV-TEST2] You're invited" }), ctx)).toEqual({ guestId: null, reason: "sender is not a guest of this event" });
    expect(matchReply(h({ from: "news@shop.com", subject: "Big sale" }), ctx).guestId).toBeNull();
    expect(matchReply(h({ to: ["owner+bb-unknowntoken1@gmail.com"], subject: "hi" }), ctx).guestId).toBeNull();
  });
  it("threading headers for a different event are not trusted", () => {
    const r = matchReply(h({ from: "x@y.com", subject: "re", references: "<11111111-1111-1111-1111-111111111111.INVITATION-G001-1@basil-brass.app>" }), ctx);
    expect(r.guestId).toBeNull();
  });
});
