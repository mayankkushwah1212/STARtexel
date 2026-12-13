import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import PilotWorkspace from "@/components/PilotWorkspace";

export default async function PilotsPage() {
  const session = await getSession();
  if (!session) redirect("/login");

  if (!["ADMIN", "DEPT", "STARTUP", "AUDITOR"].includes(session.role))
    redirect("/dashboard");

  return <PilotWorkspace role={session.role} />;
}
