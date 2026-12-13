import { NextRequest, NextResponse } from "next/server";
import { adminRequest } from "@/lib/admin-api";
import { verifySameOriginCsrf } from "@/lib/security";

export async function PATCH(
  request: NextRequest,
  { params }: { params: { id: string; action: string } }
) {
  const csrf = verifySameOriginCsrf(request);

  if (!csrf.ok) {
    return NextResponse.json(
      { message: csrf.reason },
      { status: 403 }
    );
  }

  const { id, action } = params;

  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json(
      { message: "Invalid user ID." },
      { status: 400 }
    );
  }

  if (action === "approve") {
    return adminRequest(
      "/admin/users/" + id + "/approve",
      "PATCH"
    );
  }

  if (action !== "status") {
    return NextResponse.json(
      { message: "Unsupported action." },
      { status: 404 }
    );
  }

  let status: unknown;

  try {
    const body = await request.json();
    status = body.status;
  } catch {
    return NextResponse.json(
      { message: "Invalid request body." },
      { status: 400 }
    );
  }

  if (
    typeof status !== "string" ||
    !["ACTIVE", "INACTIVE", "SUSPENDED"].includes(status)
  ) {
    return NextResponse.json(
      { message: "Invalid account status." },
      { status: 400 }
    );
  }

  return adminRequest(
    "/admin/users/" + id + "/status",
    "PATCH",
    { status }
  );
}
