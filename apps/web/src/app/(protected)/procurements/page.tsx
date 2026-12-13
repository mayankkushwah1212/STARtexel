import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import ProcurementWorkspace from "@/components/ProcurementWorkspace";

export default async function ProcurementPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  if (!["ADMIN", "DEPT", "STARTUP", "AUDITOR"].includes(session.role))
    redirect("/dashboard");

  return <ProcurementWorkspace role={session.role} />;
}
