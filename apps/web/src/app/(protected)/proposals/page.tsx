import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import ProposalWorkspace from "@/components/ProposalWorkspace";

export default async function ProposalsPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  if (!["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"].includes(session.role)) {
    redirect("/dashboard");
  }

  return <ProposalWorkspace role={session.role} />;
}
