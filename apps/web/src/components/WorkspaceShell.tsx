"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import LogoutButton from "@/components/LogoutButton";
import {
  Layers, LayoutDashboard, Building2, FileText,
  ClipboardCheck, Rocket, Landmark, ShieldCheck,
  Users, Menu, X, PanelLeftClose, PanelLeftOpen,
  BrainCircuit, ChevronRight, CircleUserRound
} from "lucide-react";

const navigation = [
  {
    label: "Dashboard",
    href: "/dashboard",
    icon: LayoutDashboard,
    roles: ["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"],
    ready: true,
  },
  {
    label: "Challenges",
    href: "/problems",
    icon: Building2,
    roles: ["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"],
    ready: true,
  },
  {
    label: "Manage Challenges",
    href: "/challenges/manage",
    icon: Building2,
    roles: ["ADMIN", "DEPT"],
    ready: true,
  },
  {
    label: "User Management",
    href: "/admin/users",
    icon: Users,
    roles: ["ADMIN"],
    ready: true,
  },
  {
    label: "Proposals",
    href: "/proposals",
    icon: FileText,
    roles: ["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"],
    ready: true,
  },
  {
    label: "Evaluations",
    href: "/evaluations",
    icon: ClipboardCheck,
    roles: ["ADMIN", "DEPT", "EVALUATOR", "AUDITOR"],
    ready: true,
  },
  {
    label: "Pilot Projects",
    href: "/pilots",
    icon: Rocket,
    roles: ["ADMIN", "DEPT", "STARTUP", "AUDITOR"],
    ready: true,
  },
  {
    label: "Procurement",
    href: "/procurements",
    icon: Landmark,
    roles: ["ADMIN", "DEPT", "STARTUP", "AUDITOR"],
    ready: true,
  },
  {
    label: "AI Matching",
    href: "/matching",
    icon: BrainCircuit,
    roles: ["ADMIN", "DEPT", "STARTUP"],
    ready: false,
  },
  {
    label: "Audit Console",
    href: "/audit",
    icon: ShieldCheck,
    roles: ["ADMIN", "AUDITOR"],
    ready: true,
  },
];

const roleNames: Record<string, string> = {
  ADMIN: "Administrator",
  DEPT: "Government Department",
  STARTUP: "Startup",
  EVALUATOR: "Evaluator",
  AUDITOR: "Auditor",
};

export default function WorkspaceShell({
  children,
  email,
  role,
}: {
  children: ReactNode;
  email: string;
  role: string;
}) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  const items = navigation.filter(
    (item) => item.roles.includes(role)
  );

  const current = items.find(
    (item) =>
      item.ready &&
      (pathname === item.href ||
        pathname.startsWith(item.href + "/"))
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">

      {mobileOpen && (
        <button
          type="button"
          aria-label="Close navigation"
          onClick={() => setMobileOpen(false)}
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}

      <aside
        className={[
          "fixed inset-y-0 left-0 z-50 flex flex-col bg-slate-950 text-white transition-all duration-200",
          collapsed ? "lg:w-20" : "lg:w-64",
          "w-64",
          mobileOpen
            ? "translate-x-0"
            : "-translate-x-full lg:translate-x-0",
        ].join(" ")}
      >
        <div className="flex h-20 shrink-0 items-center justify-between border-b border-white/10 px-5">
          <Link href="/dashboard" className="flex items-center gap-3">
            <div className="rounded-xl bg-teal-400/10 p-2.5 text-teal-400">
              <Layers size={25} />
            </div>
            <span className={collapsed ? "text-xl font-bold lg:hidden" : "text-xl font-bold"}>
              STAR<span className="text-teal-400">texel</span>
            </span>
          </Link>

          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => setMobileOpen(false)}
            className="lg:hidden"
          >
            <X size={22} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-6">
          <p className={[
            "mb-4 px-3 text-xs font-semibold uppercase tracking-widest text-slate-500",
            collapsed ? "lg:hidden" : "",
          ].join(" ")}>
            Workspace
          </p>

          <nav className="space-y-2">
            {items.map((item) => {
              const active =
                pathname === item.href ||
                pathname.startsWith(item.href + "/");

              const content = (
                <>
                  <item.icon size={20} className="shrink-0" />
                  <span className={collapsed ? "flex-1 lg:hidden" : "flex-1"}>
                    {item.label}
                  </span>
                  {!item.ready && (
                    <span className={[
                      "text-[10px] text-slate-500",
                      collapsed ? "lg:hidden" : "",
                    ].join(" ")}>
                      Soon
                    </span>
                  )}
                </>
              );

              const base =
                "flex items-center gap-3 rounded-xl px-3 py-3 text-sm font-medium";

              return item.ready ? (
                <Link
                  key={item.href}
                  href={item.href}
                  title={item.label}
                  aria-current={active ? "page" : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={base + (
                    active
                      ? " bg-teal-400/15 text-teal-300"
                      : " text-slate-400 hover:bg-white/5 hover:text-white"
                  )}
                >
                  {content}
                </Link>
              ) : (
                <div
                  key={item.href}
                  aria-disabled="true"
                  title={item.label + " - Coming soon"}
                  className={base + " cursor-not-allowed text-slate-600"}
                >
                  {content}
                </div>
              );
            })}
          </nav>
        </div>

        <div className="border-t border-white/10 p-4">
          <div className="flex items-center gap-3">
            <CircleUserRound size={30} className="shrink-0 text-teal-400" />
            <div className={collapsed ? "min-w-0 lg:hidden" : "min-w-0"}>
              <p className="truncate text-sm font-semibold">
                {roleNames[role] || role}
              </p>
              <p className="truncate text-xs text-slate-400">
                {email}
              </p>
            </div>
          </div>
        </div>
      </aside>

      <div className={collapsed ? "lg:pl-20" : "lg:pl-64"}>
        <header className="sticky top-0 z-30 flex h-20 items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 dark:border-slate-800 dark:bg-slate-900 sm:px-7">
          <div className="flex min-w-0 items-center gap-4">
            <button
              type="button"
              aria-label="Open navigation"
              onClick={() => setMobileOpen(true)}
              className="lg:hidden"
            >
              <Menu size={24} />
            </button>

            <button
              type="button"
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              onClick={() => setCollapsed(!collapsed)}
              className="hidden rounded-lg p-2 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 lg:block"
            >
              {collapsed
                ? <PanelLeftOpen size={21} />
                : <PanelLeftClose size={21} />}
            </button>

            <div className="flex items-center gap-2 text-sm">
              <span className="hidden text-slate-500 sm:inline">
                Workspace
              </span>
              <ChevronRight size={15} className="hidden text-slate-400 sm:block" />
              <span className="truncate font-semibold">
                {current?.label || "Workspace"}
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <span className="hidden rounded-lg bg-teal-50 px-3 py-2 text-xs font-bold text-teal-700 dark:bg-teal-950 dark:text-teal-300 sm:inline">
              {role}
            </span>
            <LogoutButton />
          </div>
        </header>

        <main className="mx-auto max-w-[1600px] p-4 sm:p-7 lg:p-9">
          {children}
        </main>
      </div>
    </div>
  );
}
