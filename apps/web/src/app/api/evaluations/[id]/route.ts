import { NextRequest, NextResponse } from "next/server";
import { evaluationRequest } from "@/lib/evaluation-api";
import { verifySameOriginCsrf } from "@/lib/security";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const csrf = verifySameOriginCsrf(req);
  if (!csrf.ok)
    return NextResponse.json({ message: csrf.reason }, { status: 403 });

  if (!uuid.test(params.id))
    return NextResponse.json({ message: "Invalid ID." }, { status: 400 });

  try {
    const b = await req.json();

    if (b.status !== undefined) {
      if (!["SUBMITTED", "FINALIZED"].includes(b.status))
        return NextResponse.json({ message: "Invalid status." }, { status: 400 });

      return evaluationRequest(
        "/evaluations/" + params.id + "/status",
        "PATCH",
        { status: b.status }
      );
    }

    return evaluationRequest("/evaluations/" + params.id, "PATCH", {
      technicalScore: b.technicalScore,
      feasibilityScore: b.feasibilityScore,
      costScore: b.costScore,
      impactScore: b.impactScore,
      recommendation: b.recommendation,
      comments: b.comments
    });
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }
}
