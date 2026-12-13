import { NextRequest, NextResponse } from "next/server";
import { challengeRequest } from "@/lib/challenge-api";
import { verifySameOriginCsrf } from "@/lib/security";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = new URLSearchParams();

  for (const key of ["search", "status", "page", "limit"]) {
    const value = request.nextUrl.searchParams.get(key);
    if (value) query.set(key, value);
  }

  return challengeRequest("/problems/manage?" + query.toString());
}

export async function POST(request: NextRequest) {
  const csrf = verifySameOriginCsrf(request);

  if (!csrf.ok) {
    return NextResponse.json(
      { message: csrf.reason },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid body");
    }

    if (!["DRAFT", "PUBLISHED"].includes(body.status)) {
      throw new Error("Invalid initial status");
    }

    const payload: Record<string, unknown> = {};

    for (const key of [
      "title", "description", "category", "severity",
      "status", "departmentId", "budget", "deadline",
      "eligibilityCriteria", "expectedOutcomes", "tags"
    ]) {
      if (body[key] !== undefined) payload[key] = body[key];
    }

    return challengeRequest("/problems", "POST", payload);
  } catch {
    return NextResponse.json(
      { message: "Invalid challenge data." },
      { status: 400 }
    );
  }
}
