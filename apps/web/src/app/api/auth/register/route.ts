import { NextRequest, NextResponse } from "next/server";
import { verifySameOriginCsrf } from "@/lib/security";

export async function POST(request: NextRequest) {
  const csrf = verifySameOriginCsrf(request);

  if (!csrf.ok) {
    return NextResponse.json(
      { message: csrf.reason },
      { status: 403 }
    );
  }

  if (!request.headers.get("content-type")?.includes("application/json")) {
    return NextResponse.json(
      { message: "JSON request required." },
      { status: 415 }
    );
  }

  let body: unknown;

  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { message: "Invalid JSON request." },
      { status: 400 }
    );
  }

  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json(
      { message: "Invalid registration details." },
      { status: 400 }
    );
  }

  const apiUrl = process.env.API_URL || "http://localhost:4000";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${apiUrl}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: controller.signal,
    });

    if (response.status >= 500) {
      return NextResponse.json(
        { message: "Registration service temporarily unavailable." },
        { status: 502 }
      );
    }

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json(
        { message: data.message || "Registration failed." },
        { status: response.status }
      );
    }

    return NextResponse.json(
      { message: "Registration submitted. Awaiting approval." },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { message: "Unable to reach registration service." },
      { status: 503 }
    );
  } finally {
    clearTimeout(timeout);
  }
}
