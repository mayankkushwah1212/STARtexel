import { NextRequest, NextResponse } from "next/server";
import { evaluationRequest } from "@/lib/evaluation-api";
import { verifySameOriginCsrf } from "@/lib/security";

export async function GET(req: NextRequest) {
  const page = Number(req.nextUrl.searchParams.get("page") || "1");

  if (!Number.isSafeInteger(page) || page < 1)
    return NextResponse.json({ message: "Invalid page." }, { status: 400 });

  return evaluationRequest("/evaluations?limit=20&page=" + page);
}

export async function POST(req: NextRequest) {
  const csrf = verifySameOriginCsrf(req);
  if (!csrf.ok)
    return NextResponse.json({ message: csrf.reason }, { status: 403 });

  try {
    const b = await req.json();
    return evaluationRequest("/evaluations", "POST", {
      proposalId: b.proposalId,
      technicalScore: b.technicalScore,
      feasibilityScore: b.feasibilityScore,
      costScore: b.costScore,
      impactScore: b.impactScore,
      recommendation: b.recommendation,
      comments: b.comments,
      status: "DRAFT"
    });
  } catch {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }
}
