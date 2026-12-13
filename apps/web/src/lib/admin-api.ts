import { NextResponse } from "next/server";
import { getSession, getSessionToken } from "@/lib/auth";

export async function adminRequest(
  path: string,
  method: "GET" | "PATCH" = "GET",
  body?: Record<string, string>
) {
  const session = await getSession();

  if (!session) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 }
    );
  }

  if (session.role !== "ADMIN") {
    return NextResponse.json(
      { message: "Administrator access required." },
      { status: 403 }
    );
  }

  const token = getSessionToken();

  if (!token) {
    return NextResponse.json(
      { message: "Session token missing." },
      { status: 401 }
    );
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const base = process.env.API_URL || "http://localhost:4000";

    const response = await fetch(base + path, {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      cache: "no-store",
      signal: controller.signal,
    });

    if (response.status >= 500) {
      return NextResponse.json(
        { message: "Administration service unavailable." },
        { status: 502 }
      );
    }

    const data = await response.json();

    return NextResponse.json(data, {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { message: "Unable to reach administration service." },
      { status: 502 }
    );
  } finally {
    clearTimeout(timeout);
  }
}
