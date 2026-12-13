import { NextResponse } from "next/server";
import { proposalRequest } from "@/lib/proposal-api";

export async function GET(
  request: Request,
  { params }: { params: { id: string } }
) {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) {
    return NextResponse.json(
      { message: "Invalid proposal ID." },
      { status: 400 }
    );
  }

  return proposalRequest("/proposals/" + params.id);
}
