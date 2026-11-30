import { NextResponse } from "next/server";
import { getStore } from "@/services/store";
import { mailConfigured } from "@/services/mail";
import { aiConfigured } from "@/services/interpret";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const store = getStore();
  const db = await store.ping();
  return NextResponse.json({
    ok: db,
    service: "basil-brass",
    commit: process.env.VERCEL_GIT_COMMIT_SHA ?? "local",
    environment: process.env.VERCEL_ENV ?? "development",
    store: store.kind,
    database: db ? "ok" : "unreachable",
    email: mailConfigured() ? "gmail" : "record-only",
    ai: aiConfigured() ? `gateway:${process.env.AI_MODEL || "openai/gpt-4o-mini"}` : "rules-only",
    time: new Date().toISOString(),
  });
}
