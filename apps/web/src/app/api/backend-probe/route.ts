import { NextResponse } from "next/server";

const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/$/, "");

export async function GET() {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 900);

  try {
    const target = API_BASE_URL.replace("://localhost:", "://127.0.0.1:");
    const res = await fetch(`${target}/health`, {
      signal: controller.signal,
      cache: "no-store",
    });
    return NextResponse.json({ online: res.ok });
  } catch {
    return NextResponse.json({ online: false });
  } finally {
    clearTimeout(timer);
  }
}
