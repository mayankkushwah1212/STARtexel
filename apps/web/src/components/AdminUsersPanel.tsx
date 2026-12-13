"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Users, UserCheck, Clock, UserX, Search,
  RefreshCw, ShieldCheck, AlertCircle,
  CheckCircle2, Loader2, X, Building2
} from "lucide-react";

interface UserItem {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  phoneNumber?: string | null;
  role: string;
  status: string;
  createdAt: string;
  startup?: {
    name: string;
    registrationNumber: string;
    industry: string;
    description: string;
    stage: string;
    verified: boolean;
    website?: string | null;
    headquarters?: string | null;
  } | null;
  department?: {
    name: string;
  } | null;
}

const statuses = ["PENDING", "ACTIVE", "INACTIVE", "SUSPENDED"];
const roles = ["ADMIN", "DEPT", "STARTUP", "EVALUATOR", "AUDITOR"];

const badgeStyles: Record<string, string> = {
  ACTIVE: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  PENDING: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
  INACTIVE: "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300",
  SUSPENDED: "bg-red-100 text-red-700 dark:bg-red-950 dark:text-red-300",
};

const cardClass =
  "rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900";

const inputClass =
  "rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-teal-500 dark:border-slate-700 dark:bg-slate-950";

export default function AdminUsersPanel({
  currentUserId,
}: {
  currentUserId: string;
}) {
  const [users, setUsers] = useState<UserItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState("");
  const [selected, setSelected] = useState<UserItem | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/admin/users", {
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok || !Array.isArray(data.users)) {
        throw new Error(
          data.message || "Unable to load registered users."
        );
      }

      setUsers(data.users);
    } catch (err) {
      setUsers([]);
      setError(err instanceof Error ? err.message : "Unable to load users.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function updateUser(
    user: UserItem,
    action: "approve" | "status",
    nextStatus?: string
  ) {
    if (busy) return;

    const message = action === "approve"
      ? "Approve " + user.email + " and activate this account?"
      : "Change " + user.email + " to " + nextStatus + "?";

    if (!window.confirm(message)) return;

    setBusy(user.id);
    setError("");
    setSuccess("");

    try {
      const response = await fetch(
        "/api/admin/users/" + user.id + "/" + action,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(
            action === "status" ? { status: nextStatus } : {}
          ),
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(
          Array.isArray(data.message)
            ? data.message.join(". ")
            : data.message || "Unable to update account."
        );
      }

      setSuccess(data.message || "Account updated successfully.");
      setSelected(null);
      await loadUsers();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Account update failed.");
    } finally {
      setBusy("");
    }
  }

  const filtered = users.filter((user) => {
    const query = search.trim().toLowerCase();

    const text = [
      user.firstName,
      user.lastName,
      user.email,
      user.startup?.name,
      user.startup?.registrationNumber,
      user.department?.name,
    ].filter(Boolean).join(" ").toLowerCase();

    return (
      (!query || text.includes(query)) &&
      (!role || user.role === role) &&
      (!status || user.status === status)
    );
  });

  const stats = [
    { label: "Loaded users", value: users.length, icon: Users, color: "text-blue-500" },
    { label: "Pending approval", value: users.filter(u => u.status === "PENDING").length, icon: Clock, color: "text-amber-500" },
    { label: "Active accounts", value: users.filter(u => u.status === "ACTIVE").length, icon: UserCheck, color: "text-emerald-500" },
    { label: "Restricted accounts", value: users.filter(u => ["INACTIVE", "SUSPENDED"].includes(u.status)).length, icon: UserX, color: "text-red-500" },
  ];

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-teal-500">
            Platform administration
          </p>
          <h1 className="text-3xl font-bold">User Management</h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Review registrations and manage platform access.
          </p>
        </div>

        <button
          onClick={() => void loadUsers()}
          disabled={loading || !!busy}
          className="flex items-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
        >
          <RefreshCw size={17} className={loading ? "animate-spin" : ""} />
          Refresh users
        </button>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stats.map(item => (
          <div key={item.label} className={cardClass + " p-5"}>
            <item.icon size={25} className={item.color} />
            <p className="mt-4 text-sm text-slate-500 dark:text-slate-400">
              {item.label}
            </p>
            <p className="mt-2 text-3xl font-bold">
              {loading || error && users.length === 0 ? "—" : item.value}
            </p>
          </div>
        ))}
      </div>

      {error && (
        <div role="alert" className="flex gap-3 rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-700">
          <AlertCircle size={20} className="shrink-0" />
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="flex gap-3 rounded-xl border border-emerald-300 bg-emerald-50 p-4 text-sm text-emerald-700">
          <CheckCircle2 size={20} className="shrink-0" />
          {success}
        </div>
      )}

      <section className={cardClass}>
        <div className="border-b border-slate-200 p-5 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-bold">Registered users</h2>
            <button
              onClick={() => setStatus(status === "PENDING" ? "" : "PENDING")}
              className="rounded-lg bg-amber-100 px-4 py-2 text-sm font-semibold text-amber-800"
            >
              {status === "PENDING" ? "Show all accounts" : "Review pending requests"}
            </button>
          </div>

          <div className="mt-5 grid gap-3 md:grid-cols-[1fr_180px_180px]">
            <div className="relative">
              <Search size={18} className="absolute left-4 top-3.5 text-slate-500" />
              <input
                aria-label="Search users"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search name, email or startup..."
                className={inputClass + " w-full pl-11"}
              />
            </div>

            <select
              aria-label="Filter by role"
              value={role}
              onChange={e => setRole(e.target.value)}
              className={inputClass}
            >
              <option value="">All roles</option>
              {roles.map(item => <option key={item}>{item}</option>)}
            </select>

            <select
              aria-label="Filter by status"
              value={status}
              onChange={e => setStatus(e.target.value)}
              className={inputClass}
            >
              <option value="">All statuses</option>
              {statuses.map(item => <option key={item}>{item}</option>)}
            </select>
          </div>
        </div>

        {loading ? (
          <div className="flex items-center justify-center gap-3 p-14 text-slate-500">
            <Loader2 size={22} className="animate-spin" />
            Loading users...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-14 text-center text-slate-500">
            {error ? "User data unavailable." : "No matching users found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[850px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500 dark:bg-slate-950 dark:text-slate-400">
                <tr>
                  {["User", "Organization", "Role", "Status", "Actions"].map(label => (
                    <th key={label} className="px-5 py-4 font-semibold">{label}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {filtered.map(user => (
                  <tr key={user.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-4">
                      <p className="font-semibold">{user.firstName} {user.lastName}</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{user.email}</p>
                    </td>
                    <td className="px-5 py-4">
                      <p>{user.startup?.name || user.department?.name || "—"}</p>
                      {user.startup && (
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                          {user.startup.verified ? "Verified startup" : "Unverified startup"}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-4 text-xs font-semibold">{user.role}</td>
                    <td className="px-5 py-4">
                      <span className={"rounded-full px-3 py-1 text-xs font-semibold " + (badgeStyles[user.status] || "")}>
                        {user.status}
                      </span>
                    </td>
                    <td className="px-5 py-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => setSelected(user)}
                          className="rounded-lg border border-slate-300 px-3 py-2 text-xs dark:border-slate-700"
                        >
                          Details
                        </button>

                        {user.id === currentUserId ? (
                          <span className="text-xs text-slate-500">Your account</span>
                        ) : user.status === "PENDING" ? (
                          <button
                            onClick={() => void updateUser(user, "approve")}
                            disabled={!!busy}
                            className="rounded-lg bg-teal-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50"
                          >
                            {busy === user.id ? "Approving..." : "Approve"}
                          </button>
                        ) : (
                          <select
                            aria-label={"Change status for " + user.email}
                            value=""
                            disabled={!!busy}
                            onChange={e => {
                              if (e.target.value) {
                                void updateUser(user, "status", e.target.value);
                              }
                            }}
                            className="rounded-lg border border-slate-300 bg-transparent px-2 py-2 text-xs dark:border-slate-700 dark:bg-slate-900"
                          >
                            <option value="">Change status</option>
                            {["ACTIVE", "INACTIVE", "SUSPENDED"]
                              .filter(item => item !== user.status)
                              .map(item => <option key={item}>{item}</option>)}
                          </select>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="border-t border-slate-200 p-5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Showing {filtered.length} of {users.length} loaded users.
          The API returns up to 200 recent accounts.
        </div>
      </section>

      <div className="flex items-center gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-800 dark:border-teal-900 dark:bg-teal-950 dark:text-teal-300">
        <ShieldCheck size={22} className="shrink-0" />
        Account approvals and status transitions are recorded in the audit trail.
      </div>

      {selected && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <section
            role="dialog"
            aria-modal="true"
            aria-label="User details"
            className={cardClass + " max-h-[90vh] w-full max-w-xl overflow-y-auto p-7"}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-xl font-bold">Account details</h2>
              <button aria-label="Close details" onClick={() => setSelected(null)}>
                <X size={22} />
              </button>
            </div>

            <div className="mt-6 space-y-4 text-sm">
              {[
                ["Full name", selected.firstName + " " + selected.lastName],
                ["Email", selected.email],
                ["Phone", selected.phoneNumber || "Not provided"],
                ["Role", selected.role],
                ["Status", selected.status],
                ["Registered", new Date(selected.createdAt).toLocaleDateString()],
              ].map(([label, value]) => (
                <div key={label}>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                  <p className="mt-1 break-words font-medium">{value}</p>
                </div>
              ))}

              {selected.startup && (
                <div className="space-y-3 rounded-xl border border-slate-200 p-4 dark:border-slate-700">
                  <div className="flex items-center gap-2 font-bold text-teal-500">
                    <Building2 size={20} />
                    Startup profile
                  </div>
                  {[
                    ["Name", selected.startup.name],
                    ["Registration number", selected.startup.registrationNumber],
                    ["Industry", selected.startup.industry],
                    ["Stage", selected.startup.stage],
                    ["Headquarters", selected.startup.headquarters || "Not provided"],
                    ["Website", selected.startup.website || "Not provided"],
                    ["Verification", selected.startup.verified ? "Verified" : "Unverified"],
                    ["Description", selected.startup.description],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
                      <p className="mt-1 break-words">{value}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {selected.status === "PENDING" && selected.id !== currentUserId && (
              <button
                disabled={!!busy}
                onClick={() => void updateUser(selected, "approve")}
                className="mt-6 w-full rounded-xl bg-teal-600 py-3 font-semibold text-white disabled:opacity-50"
              >
                Approve account
              </button>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
