import { NextRequest, NextResponse } from "next/server";
import { proposalRequest } from "@/lib/proposal-api";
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
      { message: "Invalid proposal ID." },
      { status: 400 }
    );
  }

  const body = await request.json().catch(() => null);

  const statuses = [
    "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED",
    "ACCEPTED", "REJECTED", "WITHDRAWN"
  ];

  if (!body || !statuses.includes(body.status)) {
    return NextResponse.json(
      { message: "Invalid proposal status." },
      { status: 400 }
    );
  }

  return proposalRequest(
    "/proposals/" + params.id + "/status",
    "PATCH",
    {
      status: body.status,
      reason: typeof body.reason === "string"
        ? body.reason.trim().slice(0, 2000)
        : undefined,
    }
  );
}
