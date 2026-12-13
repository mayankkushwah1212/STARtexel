import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import EvaluationWorkspace from "@/components/EvaluationWorkspace";

export default async function EvaluationsPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  if (!["ADMIN", "DEPT", "EVALUATOR", "AUDITOR"].includes(session.role))
    redirect("/dashboard");

  return <EvaluationWorkspace role={session.role} />;
}
