import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import MatchingWorkspace from "@/components/MatchingWorkspace";

export default async function MatchingPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  if (
    session.status !== "ACTIVE" ||
    !["ADMIN", "DEPT", "STARTUP"].includes(session.role)
  ) {
    redirect("/dashboard");
  }

  return <MatchingWorkspace role={session.role} />;
}
