import { NextResponse } from "next/server";
import { getSession, getSessionToken } from "@/lib/auth";

export async function challengeRequest(
  path: string,
  method: "GET" | "POST" | "PATCH" = "GET",
  body?: Record<string, unknown>
) {
  const session = await getSession();
  const token = getSessionToken();

  if (!session || !token) {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 }
    );
  }

  if (!["ADMIN", "DEPT"].includes(session.role)) {
    return NextResponse.json(
      { message: "Access denied." },
      { status: 403 }
    );
  }

  try {
    const response = await fetch(
      (process.env.API_URL || "http://localhost:4000") + path,
      {
        method,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );

    if (response.status >= 500) {
      throw new Error("Backend unavailable");
    }

    return NextResponse.json(await response.json(), {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return NextResponse.json(
      { message: "Challenge service unavailable." },
      { status: 502 }
    );
  }
}
