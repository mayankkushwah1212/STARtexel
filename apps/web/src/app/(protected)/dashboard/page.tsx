import Link from "next/link";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import {
  ArrowRight, Building2, Rocket, Users,
  ShieldCheck, ClipboardCheck, FileText,
  Landmark, BrainCircuit, CheckCircle2,
  LayoutDashboard, AlertCircle
} from "lucide-react";

const roleConfig = {
  ADMIN: {
    title: "Administration Dashboard",
    description: "Manage platform governance, user access and innovation workflows.",
    icon: Users,
    tasks: ["Review startup registrations", "Manage platform users", "Monitor audit integrity"],
  },
  DEPT: {
    title: "Department Dashboard",
    description: "Manage public sector challenges and collaborate with innovative startups.",
    icon: Building2,
    tasks: ["Publish new challenges", "Review startup proposals", "Monitor pilot projects"],
  },
  STARTUP: {
    title: "Startup Dashboard",
    description: "Discover government opportunities and turn innovative ideas into public impact.",
    icon: Rocket,
    tasks: ["Explore published challenges", "Submit innovative proposals", "Track pilot milestones"],
  },
  EVALUATOR: {
    title: "Evaluation Dashboard",
    description: "Assess startup solutions through structured and accountable evaluations.",
    icon: ClipboardCheck,
    tasks: ["Review assigned proposals", "Assess technical feasibility", "Submit evaluation scores"],
  },
  AUDITOR: {
    title: "Audit Dashboard",
    description: "Review platform activity and inspect cryptographically linked audit records.",
    icon: ShieldCheck,
    tasks: ["Review activity records", "Verify audit chain integrity", "Inspect anchoring status"],
  },
};

async function getChallengeCount(): Promise<number | null> {
  const base = process.env.API_URL || "http://localhost:4000";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      base + "/problems?status=PUBLISHED&limit=1",
      { cache: "no-store", signal: controller.signal }
    );

    if (!response.ok) return null;

    const data = await response.json();

    return typeof data.total === "number" &&
      Number.isFinite(data.total) &&
      data.total >= 0
      ? data.total
      : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

export default async function DashboardPage() {
  const session = await getSession();

  if (!session) redirect("/login");

  const config =
    roleConfig[session.role as keyof typeof roleConfig];

  if (!config) redirect("/login");

  const count = await getChallengeCount();
  const RoleIcon = config.icon;

  const canAudit =
    session.role === "ADMIN" || session.role === "AUDITOR";

  const modules = [
    {
      title: "Challenge Marketplace",
      description: "Discover published public sector challenges.",
      icon: Building2,
      href: "/problems",
      ready: true,
    },
    ...(["ADMIN", "DEPT"].includes(session.role) ? [{
      title: "Challenge Management",
      description: "Create, publish and manage government challenges.",
      icon: Building2,
      href: "/challenges/manage",
      ready: true,
    }] : []),
    ...(canAudit ? [{
      title: "Audit Console",
      description: "Inspect activity records and audit integrity.",
      icon: ShieldCheck,
      href: "/audit",
      ready: true,
    }] : []),
    ...(session.role === "ADMIN" ? [{
      title: "User Management",
      description: "Review startup accounts and approvals.",
      icon: Users,
      href: "/admin/users",
      ready: true,
    }] : []),
    ...(["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"].includes(session.role) ? [{
      title: "Proposal Workspace",
      description: "Manage startup solution submissions.",
      icon: FileText,
      href: "/proposals",
      ready: true,
    }] : []),
    ...(["ADMIN", "DEPT", "EVALUATOR", "AUDITOR"].includes(session.role) ? [{
      title: "Evaluations",
      description: "Assess proposals using structured criteria.",
      icon: ClipboardCheck,
      href: "/evaluations",
      ready: true,
    }] : []),
    ...(["ADMIN", "DEPT", "STARTUP"].includes(session.role) ? [
      {
        title: "Pilot Projects",
        description: "Track implementation and milestones.",
        icon: Rocket,
        href: "/pilots",
        ready: true,
      },
      {
        title: "Procurement",
        description: "Manage innovation procurement workflows.",
        icon: Landmark,
        href: "/procurements",
        ready: true,
      },
      {
        title: "AI Matching",
        description: "Discover relevant opportunities using semantic matching.",
        icon: BrainCircuit,
        href: "/matching",
        ready: false,
      },
    ] : []),
  ];

  const cardClass =
    "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900";

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-teal-600">
            STARtexel Workspace
          </p>
          <h1 className="text-3xl font-bold tracking-tight">
            {config.title}
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            {config.description}
          </p>
        </div>

        <span className="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2 text-sm font-semibold text-teal-700 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-300">
          <CheckCircle2 size={17} />
          Active session
        </span>
      </div>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-7 text-white sm:p-10">
        <RoleIcon size={160} className="absolute -bottom-6 right-5 text-white/5" />
        <div className="relative">
          <p className="text-sm font-medium text-teal-400">
            Your innovation workspace
          </p>
          <h2 className="mt-4 text-3xl font-bold">
            Welcome back
          </h2>
          <p className="mt-3 break-all text-slate-300">
            {session.email}
          </p>
          <Link
            href={canAudit ? "/audit" : "/problems"}
            className="mt-7 inline-flex items-center gap-3 rounded-xl bg-teal-400 px-5 py-3 text-sm font-bold text-slate-950"
          >
            {canAudit ? "Open Audit Console" : "Explore Challenges"}
            <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
        <div className={cardClass}>
          <Building2 size={25} className="mb-5 text-teal-600" />
          <p className="text-sm text-slate-500">Published challenges</p>
          <p className="mt-2 text-3xl font-bold">
            {count === null ? "Unavailable" : count}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            {count === null ? "Unable to load live count" : "Live platform data"}
          </p>
        </div>

        <div className={cardClass}>
          <RoleIcon size={25} className="mb-5 text-teal-600" />
          <p className="text-sm text-slate-500">Authenticated role</p>
          <p className="mt-2 text-3xl font-bold">{session.role}</p>
          <p className="mt-3 text-xs text-slate-500">
            Role-based workspace access
          </p>
        </div>

        <div className={cardClass}>
          <LayoutDashboard size={25} className="mb-5 text-teal-600" />
          <p className="text-sm text-slate-500">Available workspace modules</p>
          <p className="mt-2 text-3xl font-bold">
            {modules.filter((module) => module.ready).length}
          </p>
          <p className="mt-3 text-xs text-slate-500">
            Dashboard shortcuts currently enabled
          </p>
        </div>
      </div>

      {count === null && (
        <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
          <AlertCircle size={20} className="shrink-0" />
          Live challenge statistics could not be loaded.
        </div>
      )}

      <section>
        <h2 className="mb-5 text-xl font-bold">
          Workspace modules
        </h2>

        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {modules.map((module) => (
            <article key={module.href} className={cardClass}>
              <div className="mb-5 inline-flex rounded-xl bg-teal-50 p-3 text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                <module.icon size={25} />
              </div>

              <h3 className="font-bold">{module.title}</h3>
              <p className="mt-2 min-h-[40px] text-sm text-slate-500">
                {module.description}
              </p>

              {module.ready ? (
                <Link
                  href={module.href}
                  className="mt-5 inline-flex items-center gap-2 text-sm font-semibold text-teal-600"
                >
                  Open module <ArrowRight size={16} />
                </Link>
              ) : (
                <span className="mt-5 inline-block text-xs font-medium text-slate-500">
                  Coming soon
                </span>
              )}
            </article>
          ))}
        </div>
      </section>

      <section className={cardClass}>
        <h2 className="text-lg font-bold">
          Your role responsibilities
        </h2>

        <div className="mt-5 space-y-4">
          {config.tasks.map((task) => (
            <div key={task} className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-300">
              <div className="h-2 w-2 rounded-full bg-teal-500" />
              {task}
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
