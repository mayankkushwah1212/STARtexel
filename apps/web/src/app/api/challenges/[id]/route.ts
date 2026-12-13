import { NextRequest, NextResponse } from "next/server";
import { challengeRequest } from "@/lib/challenge-api";
import { verifySameOriginCsrf } from "@/lib/security";

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string } }
) {
  const csrf = verifySameOriginCsrf(request);

  if (!csrf.ok) {
    return NextResponse.json(
      { message: csrf.reason },
      { status: 403 }
    );
  }

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json(
      { message: "Invalid challenge ID." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid body");
    }

    if (body.action === "status") {
      if (![
        "PUBLISHED", "IN_REVIEW", "PILOTING",
        "RESOLVED", "CLOSED"
      ].includes(body.status)) {
        throw new Error("Invalid status");
      }

      return challengeRequest(
        "/problems/" + params.id + "/status",
        "PATCH",
        { status: body.status, reason: body.reason }
      );
    }

    if (body.action !== "edit") {
      throw new Error("Unsupported action");
    }

    const payload: Record<string, unknown> = {};

    for (const key of [
      "title", "description", "category", "severity",
      "budget", "deadline", "eligibilityCriteria",
      "expectedOutcomes", "tags"
    ]) {
      if (body[key] !== undefined) payload[key] = body[key];
    }

    return challengeRequest(
      "/problems/" + params.id,
      "PATCH",
      payload
    );
  } catch {
    return NextResponse.json(
      { message: "Invalid challenge update." },
      { status: 400 }
    );
  }
}
