import { NextRequest, NextResponse } from "next/server";
import { getSession, getSessionToken } from "@/lib/auth";
import { verifySameOriginCsrf } from "@/lib/security";

type Context = { params: { segments: string[] } };

export const dynamic = "force-dynamic";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function error(message: string, status: number) {
  return NextResponse.json(
    { message },
    { status, headers: { "Cache-Control": "no-store" } }
  );
}

async function handle(req: NextRequest, ctx: Context) {
  const session = await getSession();
  const token = getSessionToken();

  if (!session || !token || session.status !== "ACTIVE")
    return error("Authentication required.", 401);

  const parts = ctx.params.segments || [];
  const method = req.method;

  let roles: string[] = [];

  if (method === "GET" && parts.length === 1) {
    if (parts[0] === "health")
      roles = ["ADMIN", "DEPT", "STARTUP"];

    if (parts[0] === "challenges")
      roles = ["ADMIN", "DEPT"];

    if (parts[0] === "recommendations")
      roles = ["STARTUP"];
  }

  if (
    method === "GET" &&
    parts.length === 3 &&
    parts[0] === "challenges" &&
    uuid.test(parts[1]) &&
    parts[2] === "startups"
  ) {
    roles = ["ADMIN", "DEPT"];
  }

  if (
    method === "POST" &&
    parts.length === 1 &&
    parts[0] === "sync"
  ) {
    roles = ["ADMIN"];
  }

  if (!roles.length)
    return error("Unsupported operation.", 404);

  if (!roles.includes(session.role))
    return error("Access denied.", 403);

  if (method === "POST" && !verifySameOriginCsrf(req).ok)
    return error("Invalid request origin.", 403);

  try {
    const response = await fetch(
      (process.env.API_URL || "http://localhost:4000") +
      "/ai/" + parts.join("/"),
      {
        method,
        headers: {
          Authorization: "Bearer " + token,
        },
        cache: "no-store",
        signal: AbortSignal.timeout(
          method === "POST" ? 120000 : 15000
        ),
      }
    );

    if (response.status >= 500)
      return error("AI service temporarily unavailable.", 503);

    return NextResponse.json(await response.json(), {
      status: response.status,
      headers: { "Cache-Control": "no-store" },
    });
  } catch {
    return error("Unable to reach AI service.", 502);
  }
}

export const GET = handle;
export const POST = handle;
