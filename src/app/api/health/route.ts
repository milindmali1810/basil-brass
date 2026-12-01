import { NextResponse } from "next/server";
import { getStore } from "@/services/store";
import { checkMailLogin, mailConfigured } from "@/services/mail";
import { aiConfigured } from "@/services/interpret";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const store = getStore();
  const db = await store.ping();
  // ?check=mail logs in to Gmail SMTP/IMAP (no email is sent) to prove the credentials work.
  const mailLogin = new URL(req.url).searchParams.get("check") === "mail" ? await checkMailLogin() : undefined;
  return NextResponse.json({
    ok: db,
    service: "basil-brass",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    environment: process.env.VERCEL_ENV ?? "development",
    store: store.kind,
    database: db ? "ok" : "unreachable",
    email: mailConfigured() ? "gmail" : "record-only",
    ...(mailLogin ? { mailLogin } : {}),
    ai: aiConfigured() ? `gateway:${process.env.AI_MODEL || "openai/gpt-4o-mini"}` : "rules-only",
    time: new Date().toISOString(),
  });
}
