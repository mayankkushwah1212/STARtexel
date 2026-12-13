import { NextRequest, NextResponse } from "next/server";
import { adminRequest } from "@/lib/admin-api";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = new URLSearchParams();
  const status = request.nextUrl.searchParams.get("status");
  const role = request.nextUrl.searchParams.get("role");

  if (status) {
    if (!["PENDING", "ACTIVE", "INACTIVE", "SUSPENDED"].includes(status)) {
      return NextResponse.json(
        { message: "Invalid status." },
        { status: 400 }
      );
    }

    query.set("status", status);
  }

  if (role) {
    if (!["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"].includes(role)) {
      return NextResponse.json(
        { message: "Invalid role." },
        { status: 400 }
      );
    }

    query.set("role", role);
  }

  return adminRequest("/admin/users?" + query.toString());
}
