import { NextResponse } from "next/server";
import { getSession, getSessionToken } from "@/lib/auth";

export async function proposalRequest(
  path: string,
  method: "GET" | "PATCH" = "GET",
  body?: Record<string, unknown>
) {
  const session = await getSession();
  const token = getSessionToken();

  if (!session || !token || session.status !== "ACTIVE") {
    return NextResponse.json(
      { message: "Authentication required." },
      { status: 401 }
    );
  }

  const roles = method === "GET"
    ? ["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"]
    : ["ADMIN", "DEPT", "STARTUP", "EVALUATOR"];

  if (!roles.includes(session.role)) {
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
      { message: "Proposal service unavailable. Refresh before retrying." },
      { status: 502 }
    );
  }
}
