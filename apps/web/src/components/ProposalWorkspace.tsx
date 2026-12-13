"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  FileText, RefreshCw, Search, ChevronLeft,
  ChevronRight, Clock, ArrowRight
} from "lucide-react";

type Proposal = {
  id: string;
  code: string;
  title: string;
  summary: string;
  technicalApproach: string;
  budget: string | number;
  durationMonths: number;
  status: string;
  startup?: { name: string };
  problem?: { title: string; code: string };
  _count?: { evaluations: number; documents: number };
};

const statuses = [
  "DRAFT", "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED",
  "ACCEPTED", "REJECTED", "WITHDRAWN"
];

const transitions: Record<string, string[]> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: ["UNDER_REVIEW", "WITHDRAWN"],
  UNDER_REVIEW: ["SHORTLISTED", "REJECTED", "WITHDRAWN"],
  SHORTLISTED: ["ACCEPTED", "REJECTED", "WITHDRAWN"],
  ACCEPTED: ["WITHDRAWN"],
  REJECTED: [],
  WITHDRAWN: [],
};

const colors: Record<string, string> = {
  DRAFT: "bg-slate-500/15 text-slate-500",
  SUBMITTED: "bg-blue-500/15 text-blue-500",
  UNDER_REVIEW: "bg-amber-500/15 text-amber-500",
  SHORTLISTED: "bg-purple-500/15 text-purple-500",
  ACCEPTED: "bg-emerald-500/15 text-emerald-500",
  REJECTED: "bg-red-500/15 text-red-500",
  WITHDRAWN: "bg-slate-500/15 text-slate-500",
};

const panel = "rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900";
const input = "rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm dark:border-slate-700";
const button = "rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-40";

function Status({ value }: { value: string }) {
  return (
    <span className={"inline-flex rounded-lg px-3 py-1 text-xs font-bold " + (colors[value] || colors.DRAFT)}>
      {value.replaceAll("_", " ")}
    </span>
  );
}

function message(data: any) {
  return Array.isArray(data?.message)
    ? data.message.join(" ")
    : data?.message || "Request failed.";
}

export default function ProposalWorkspace({ role }: { role: string }) {
  const [items, setItems] = useState<Proposal[]>([]);
  const [status, setStatus] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [selected, setSelected] = useState<Proposal | null>(null);
  const [reason, setReason] = useState("");

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: "12",
      });

      if (status) query.set("status", status);

      const res = await fetch("/api/proposals?" + query, {
        cache: "no-store",
        signal,
      });

      const data = await res.json();

      if (!res.ok) throw new Error(message(data));

      setItems(data.items);
      setTotal(data.total);
      setPages(Math.max(1, data.totalPages));
    } catch (err) {
      if (signal?.aborted) return;
      setItems([]);
      setTotal(null);
      setError(err instanceof Error ? err.message : "Unable to load proposals.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page, status]);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  async function openProposal(id: string) {
    setBusy(true);
    setError("");
    setSuccess("");
    setReason("");

    try {
      const res = await fetch("/api/proposals/" + id, {
        cache: "no-store",
      });

      const data = await res.json();
      if (!res.ok) throw new Error(message(data));

      setSelected(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to open proposal.");
    } finally {
      setBusy(false);
    }
  }

  function allowed(p: Proposal) {
    const next = transitions[p.status] || [];

    if (role === "AUDITOR") return [];

    if (role === "STARTUP") {
      return next.filter(s =>
        s === "WITHDRAWN" ||
        (p.status === "DRAFT" && s === "SUBMITTED")
      );
    }

    if (role === "EVALUATOR") {
      return next.filter(s =>
        ["UNDER_REVIEW", "SHORTLISTED"].includes(s)
      );
    }

    if (role === "DEPT") {
      return next.filter(s =>
        !["WITHDRAWN", "SUBMITTED"].includes(s)
      );
    }

    return next;
  }

  async function transition(target: string) {
    if (!selected || busy) return;

    if (!window.confirm(
      "Change proposal status to " + target.replaceAll("_", " ") + "?"
    )) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const res = await fetch(
        "/api/proposals/" + selected.id + "/status",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: target, reason }),
        }
      );

      const data = await res.json();
      if (!res.ok) throw new Error(message(data));

      setSelected(null);
      setReason("");
      await load();
      setSuccess("Proposal status updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  const visible = items.filter(p =>
    [p.title, p.code, p.startup?.name, p.problem?.title]
      .join(" ")
      .toLowerCase()
      .includes(search.toLowerCase())
  );

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-600">Innovation workflow</p>
          <h1 className="mt-2 text-3xl font-bold">
            {role === "STARTUP" ? "My Proposals" : "Proposal Management"}
          </h1>
          <p className="mt-2 text-sm text-slate-500">
            Track, review and manage startup solution submissions.
          </p>
        </div>

        {role === "STARTUP" && (
          <Link href="/problems" className={button}>
            Explore Challenges
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={panel}>
          <FileText className="mb-4 text-teal-500" />
          <p className="text-sm text-slate-500">Matching proposals</p>
          <p className="mt-2 text-3xl font-bold">{total ?? "—"}</p>
        </div>

        <div className={panel}>
          <Clock className="mb-4 text-amber-500" />
          <p className="text-sm text-slate-500">Under review on this page</p>
          <p className="mt-2 text-3xl font-bold">
            {loading || total === null ? "—" : items.filter(p => p.status === "UNDER_REVIEW").length}
          </p>
        </div>

        <div className={panel}>
          <FileText className="mb-4 text-emerald-500" />
          <p className="text-sm text-slate-500">Accepted on this page</p>
          <p className="mt-2 text-3xl font-bold">
            {loading || total === null ? "—" : items.filter(p => p.status === "ACCEPTED").length}
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">
          {error}
        </div>
      )}

      {success && (
        <div role="status" className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-sm text-emerald-500">
          {success}
        </div>
      )}

      {selected && (
        <section className={panel + " space-y-5"}>
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="text-xs font-mono text-teal-600">{selected.code}</p>
              <h2 className="mt-2 text-2xl font-bold">{selected.title}</h2>
            </div>
            <Status value={selected.status} />
          </div>

          <p className="text-sm text-slate-500">
            {selected.startup?.name} · {selected.problem?.title}
          </p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs text-slate-500">Requested budget (USD)</p>
              <p className="mt-1 text-xl font-bold">
                {Number(selected.budget).toLocaleString("en-US", {
                  style: "currency", currency: "USD"
                })}
              </p>
            </div>
            <div>
              <p className="text-xs text-slate-500">Duration</p>
              <p className="mt-1 text-xl font-bold">{selected.durationMonths} months</p>
            </div>
          </div>

          <div>
            <h3 className="mb-2 font-bold">Executive Summary</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-500">{selected.summary}</p>
          </div>

          <div>
            <h3 className="mb-2 font-bold">Technical Approach</h3>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-500">{selected.technicalApproach}</p>
          </div>

          {allowed(selected).length > 0 && (
            <div className="space-y-4 border-t border-slate-200 pt-5 dark:border-slate-800">
              <label className="block text-sm font-semibold" htmlFor="transition-reason">
                Transition reason (optional)
              </label>
              <textarea
                id="transition-reason"
                value={reason}
                onChange={e => setReason(e.target.value)}
                rows={3}
                maxLength={2000}
                className={input + " w-full"}
                placeholder="Enter the reason for this decision..."
              />

              <div className="flex flex-wrap gap-3">
                {allowed(selected).map(target => (
                  <button
                    key={target}
                    disabled={busy}
                    onClick={() => transition(target)}
                    className={button + (
                      ["REJECTED", "WITHDRAWN"].includes(target)
                        ? " !bg-red-600 hover:!bg-red-700"
                        : ""
                    )}
                  >
                    {target.replaceAll("_", " ")}
                  </button>
                ))}
              </div>
            </div>
          )}

          <button
            disabled={busy}
            onClick={() => setSelected(null)}
            className={input}
          >
            Close details
          </button>
        </section>
      )}

      <section className={panel}>
        <div className="mb-6 flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[180px]">
            <Search size={17} className="absolute left-3 top-3.5 text-slate-500" />
            <input
              aria-label="Search current page"
              placeholder="Search this page..."
              value={search}
              onChange={e => setSearch(e.target.value)}
              className={input + " w-full pl-10"}
            />
          </div>

          <select
            aria-label="Filter proposal status"
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(1);
            }}
            className={input}
          >
            <option value="">All statuses</option>
            {statuses.map(s => (
              <option key={s} value={s}>{s.replaceAll("_", " ")}</option>
            ))}
          </select>

          <button
            aria-label="Refresh proposals"
            disabled={loading || busy}
            onClick={() => load()}
            className={input}
          >
            <RefreshCw size={18} />
          </button>
        </div>

        {loading ? (
          <p className="py-12 text-center text-slate-500">Loading proposals...</p>
        ) : visible.length === 0 ? (
          <div className="py-12 text-center text-slate-500">
            <FileText size={40} className="mx-auto mb-4 opacity-50" />
            {total === null ? "Proposal data unavailable." : "No matching proposals found."}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800">
                <tr>
                  {["Proposal", "Startup", "Budget (USD)", "Status", "Action"].map(h => (
                    <th key={h} className="px-3 py-4">{h}</th>
                  ))}
                </tr>
              </thead>

              <tbody>
                {visible.map(p => (
                  <tr key={p.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="min-w-[220px] px-3 py-5">
                      <p className="text-xs font-mono text-teal-600">{p.code}</p>
                      <p className="mt-1 font-semibold">{p.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{p.problem?.title}</p>
                    </td>
                    <td className="px-3 py-5">{p.startup?.name || "—"}</td>
                    <td className="whitespace-nowrap px-3 py-5">
                      {Number(p.budget).toLocaleString("en-US", {
                        style: "currency", currency: "USD"
                      })}
                    </td>
                    <td className="px-3 py-5"><Status value={p.status} /></td>
                    <td className="px-3 py-5">
                      <button
                        disabled={busy}
                        onClick={() => openProposal(p.id)}
                        className="flex items-center gap-2 font-semibold text-teal-600 disabled:opacity-40"
                      >
                        View <ArrowRight size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-6 flex items-center justify-between">
          <p className="text-xs text-slate-500">Page {page} of {pages}</p>
          <div className="flex gap-2">
            <button
              aria-label="Previous page"
              disabled={page <= 1 || loading || busy}
              onClick={() => setPage(p => p - 1)}
              className={input + " disabled:opacity-30"}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label="Next page"
              disabled={page >= pages || loading || busy}
              onClick={() => setPage(p => p + 1)}
              className={input + " disabled:opacity-30"}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
