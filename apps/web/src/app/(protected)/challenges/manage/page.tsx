import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import ChallengeManager from "@/components/ChallengeManager";

export default async function ManageChallengesPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  if (!["ADMIN", "DEPT"].includes(session.role)) {
    redirect("/dashboard");
  }

  return <ChallengeManager role={session.role} />;
}
