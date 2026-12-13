import { NextRequest, NextResponse } from "next/server";
import { getSession, getSessionToken } from "@/lib/auth";
import { verifySameOriginCsrf } from "@/lib/security";

type Context = { params: { segments?: string[] } };

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function error(message: string, status: number) {
  return NextResponse.json({ message }, { status });
}

async function handle(req: NextRequest, ctx: Context) {
  const session = await getSession();
  const token = getSessionToken();

  if (!session || !token || session.status !== "ACTIVE")
    return error("Authentication required.", 401);

  const parts = ctx.params.segments || [];
  const method = req.method;
  const managers = ["ADMIN", "DEPT"];

  let roles: string[] = [];
  let fields: string[] = [];

  const contractFields = [
    "title", "description", "type", "contractValue",
    "startDate", "endDate", "termsAndConditions"
  ];

  if (method === "GET" &&
      (parts.length === 0 ||
       (parts.length === 1 && uuid.test(parts[0])))) {
    roles = ["ADMIN", "DEPT", "STARTUP", "AUDITOR"];
  } else if (method === "POST" && parts.length === 0) {
    roles = managers;
    fields = [...contractFields, "pilotId"];
  } else if (method === "PATCH" &&
             parts.length === 1 && uuid.test(parts[0])) {
    roles = managers;
    fields = contractFields;
  } else if (method === "PATCH" &&
             parts.length === 2 &&
             uuid.test(parts[0]) && parts[1] === "status") {
    roles = ["ADMIN", "DEPT", "STARTUP"];
    fields = ["status", "reason"];
  }

  if (!roles.length) return error("Unsupported operation.", 404);
  if (!roles.includes(session.role)) return error("Access denied.", 403);

  let body: Record<string, unknown> | undefined;

  if (method !== "GET") {
    if (!verifySameOriginCsrf(req).ok)
      return error("Invalid request origin.", 403);

    try {
      const input = await req.json();

      if (!input || typeof input !== "object" || Array.isArray(input))
        return error("Invalid request body.", 400);

      body = Object.fromEntries(
        fields.filter(key => key in input)
          .map(key => [key, input[key]])
      );

      if (method === "POST") {
        if (!uuid.test(String(body.pilotId)))
          return error("Select a valid pilot.", 400);

        if (!(Date.parse(String(body.endDate)) >
              Date.parse(String(body.startDate))))
          return error("End date must follow start date.", 400);
      }

      if (session.role === "STARTUP" &&
          body.status !== "CONTRACT_SIGNED")
        return error("Access denied.", 403);

    } catch {
      return error("Invalid request body.", 400);
    }
  }

  const query = new URLSearchParams();

  if (method === "GET" && !parts.length) {
    for (const key of ["page", "limit", "status", "type", "search"]) {
      const value = req.nextUrl.searchParams.get(key);
      if (value) query.set(key, value);
    }
  }

  const path = "/procurements" +
    (parts.length ? "/" + parts.join("/") : "") +
    (query.size ? "?" + query.toString() : "");

  try {
    const response = await fetch(
      (process.env.API_URL || "http://localhost:4000") + path,
      {
        method,
        headers: {
          Authorization: "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(15000)
      }
    );

    if (response.status >= 500)
      return error("Procurement service unavailable. Refresh before retrying.", 502);

    return NextResponse.json(await response.json(), {
      status: response.status,
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return error("Procurement service unavailable.", 502);
  }
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
