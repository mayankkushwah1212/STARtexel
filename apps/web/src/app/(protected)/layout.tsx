import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import WorkspaceShell from "@/components/WorkspaceShell";

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  return (
    <WorkspaceShell
      email={session.email}
      role={session.role}
    >
      {children}
    </WorkspaceShell>
  );
}
