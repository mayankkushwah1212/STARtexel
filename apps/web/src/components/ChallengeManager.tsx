"use client";

import { useState, useEffect, useCallback, type FormEvent } from "react";
import {
  Building2, Plus, Search, RefreshCw, FileText,
  CheckCircle2, Clock, Pencil, X, ArrowRight
} from "lucide-react";

type Challenge = {
  id: string;
  code: string;
  title: string;
  description: string;
  category: string;
  severity: string;
  status: string;
  budget?: string | number | null;
  deadline?: string | null;
  eligibilityCriteria?: string | null;
  expectedOutcomes?: string | null;
  tags?: string[];
  department?: { name: string };
};

const statuses = [
  "DRAFT", "PUBLISHED", "IN_REVIEW",
  "PILOTING", "RESOLVED", "CLOSED"
];

const transitions: Record<string, string[]> = {
  DRAFT: ["PUBLISHED", "CLOSED"],
  PUBLISHED: ["IN_REVIEW", "CLOSED"],
  IN_REVIEW: ["PILOTING", "PUBLISHED", "CLOSED"],
  PILOTING: ["RESOLVED", "CLOSED"],
  RESOLVED: ["CLOSED"],
  CLOSED: [],
};

const emptyForm = {
  title: "",
  description: "",
  category: "",
  severity: "MEDIUM",
  budget: "",
  deadline: "",
  eligibilityCriteria: "",
  expectedOutcomes: "",
  tags: "",
  departmentId: "",
};

const card = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const input = "w-full rounded-xl border border-slate-300 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-950";
const primary = "inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50";
const secondary = "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium dark:border-slate-700 disabled:opacity-50";

function readable(value: string) {
  return value.replaceAll("_", " ");
}

async function request(url: string, options?: RequestInit) {
  const response = await fetch(url, {
    ...options,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      Array.isArray(data.message)
        ? data.message.join(", ")
        : data.message || "Request failed."
    );
  }

  return data;
}

export default function ChallengeManager({ role }: { role: string }) {
  const [items, setItems] = useState<Challenge[]>([]);
  const [counts, setCounts] = useState<Record<string, number | null>>({});
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Challenge | null>(null);
  const [form, setForm] = useState(emptyForm);

  const limit = 10;

  const load = useCallback(async (signal?: AbortSignal) => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: String(limit),
      });

      if (search.trim()) query.set("search", search.trim());
      if (status) query.set("status", status);

      const data = await request(
        "/api/challenges?" + query.toString(),
        { signal }
      );

      if (signal?.aborted) return;

      setItems(Array.isArray(data.items) ? data.items : []);
      setTotal(data.total ?? 0);
    } catch (err) {
      if (signal?.aborted) return;
      setItems([]);
      setTotal(0);
      setError(err instanceof Error ? err.message : "Unable to load challenges.");
    } finally {
      if (!signal?.aborted) setLoading(false);
    }
  }, [page, search, status]);

  const loadCounts = useCallback(async () => {
    const keys = ["ALL", "DRAFT", "PUBLISHED", "IN_REVIEW"];

    const results = await Promise.all(
      keys.map(async key => {
        try {
          const data = await request(
            "/api/challenges?limit=1" +
            (key === "ALL" ? "" : "&status=" + key)
          );

          return [key, typeof data.total === "number" ? data.total : null];
        } catch {
          return [key, null];
        }
      })
    );

    setCounts(Object.fromEntries(results));
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void load(controller.signal);
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [load]);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  function create() {
    setEditing(null);
    setForm(emptyForm);
    setError("");
    setNotice("");
    setOpen(true);
  }

  function edit(item: Challenge) {
    setEditing(item);
    setForm({
      title: item.title,
      description: item.description,
      category: item.category,
      severity: item.severity,
      budget: String(item.budget ?? ""),
      deadline: item.deadline?.slice(0, 10) || "",
      eligibilityCriteria: item.eligibilityCriteria || "",
      expectedOutcomes: item.expectedOutcomes || "",
      tags: (item.tags || []).join(", "),
      departmentId: "",
    });
    setError("");
    setNotice("");
    setOpen(true);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const initialStatus = submitter?.value === "PUBLISHED" ? "PUBLISHED" : "DRAFT";

    setBusy(true);
    setError("");
    setNotice("");

    try {
      if (
        form.title.trim().length < 3 ||
        form.description.trim().length < 10 ||
        !form.category.trim()
      ) {
        throw new Error("Please complete all required fields.");
      }

      const payload: Record<string, unknown> = {
        title: form.title.trim(),
        description: form.description.trim(),
        category: form.category.trim(),
        severity: form.severity,
        eligibilityCriteria: form.eligibilityCriteria.trim(),
        expectedOutcomes: form.expectedOutcomes.trim(),
        tags: form.tags.split(",").map(t => t.trim()).filter(Boolean),
      };

      if (form.budget !== "") {
        payload.budget = Number(form.budget);
      }

      if (form.deadline) {
        payload.deadline = new Date(form.deadline + "T23:59:59").toISOString();
      }

      if (editing) {
        payload.action = "edit";
      } else {
        payload.status = initialStatus;

        if (role === "ADMIN" && form.departmentId.trim()) {
          payload.departmentId = form.departmentId.trim();
        }
      }

      await request(
        editing ? "/api/challenges/" + editing.id : "/api/challenges",
        {
          method: editing ? "PATCH" : "POST",
          body: JSON.stringify(payload),
        }
      );

      setOpen(false);
      setNotice(editing ? "Challenge updated." : "Challenge created successfully.");
      await Promise.all([load(), loadCounts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save challenge.");
    } finally {
      setBusy(false);
    }
  }

  async function transition(item: Challenge, next: string) {
    if (!window.confirm("Change " + item.code + " to " + readable(next) + "?")) {
      return;
    }

    setBusy(true);
    setError("");
    setNotice("");

    try {
      await request("/api/challenges/" + item.id, {
        method: "PATCH",
        body: JSON.stringify({
          action: "status",
          status: next,
        }),
      });

      setNotice("Challenge moved to " + readable(next) + ".");
      await Promise.all([load(), loadCounts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Transition failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-teal-600">
            Government Innovation Workspace
          </p>
          <h1 className="text-3xl font-bold">Challenge Management</h1>
          <p className="mt-2 text-sm text-slate-500">
            Create public sector challenges and manage their lifecycle.
          </p>
        </div>

        <button className={primary} onClick={create} disabled={busy}>
          <Plus size={19} /> Create Challenge
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { key: "ALL", label: "Total Challenges", icon: Building2 },
          { key: "DRAFT", label: "Drafts", icon: FileText },
          { key: "PUBLISHED", label: "Published", icon: CheckCircle2 },
          { key: "IN_REVIEW", label: "In Review", icon: Clock },
        ].map(stat => (
          <div className={card} key={stat.key}>
            <stat.icon size={24} className="mb-4 text-teal-600" />
            <p className="text-sm text-slate-500">{stat.label}</p>
            <p className="mt-2 text-3xl font-bold">
              {counts[stat.key] ?? "—"}
            </p>
          </div>
        ))}
      </div>

      {notice && (
        <div role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-800">
          {notice}
        </div>
      )}

      {error && !open && (
        <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className={card}>
        <div className="flex flex-wrap items-center gap-3">
          <div className="relative min-w-[180px] flex-1">
            <Search size={18} className="absolute left-3 top-3.5 text-slate-400" />
            <input
              aria-label="Search challenges"
              className={input + " pl-10"}
              placeholder="Search challenges..."
              value={search}
              onChange={e => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>

          <select
            aria-label="Filter status"
            className={input + " sm:w-48"}
            value={status}
            onChange={e => {
              setStatus(e.target.value);
              setPage(1);
            }}
          >
            <option value="">All statuses</option>
            {statuses.map(s => (
              <option key={s} value={s}>{readable(s)}</option>
            ))}
          </select>

          <button
            className={secondary}
            disabled={loading || busy}
            onClick={() => {
              void load();
              void loadCounts();
            }}
          >
            <RefreshCw size={17} /> Refresh
          </button>
        </div>
      </div>

      {loading ? (
        <div className={card + " text-center"}>Loading challenges...</div>
      ) : items.length === 0 ? (
        <div className={card + " py-12 text-center text-slate-500"}>
          <Building2 size={38} className="mx-auto mb-4" />
          No matching challenges found.
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-2">
          {items.map(item => (
            <article className={card} key={item.id}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500">{item.code}</span>
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-700">
                  {readable(item.status)}
                </span>
              </div>

              <h2 className="mt-4 text-lg font-bold">{item.title}</h2>
              <p className="mt-1 text-xs text-teal-600">
                {item.department?.name || "Department"} · {item.category}
              </p>

              <p className="mt-3 line-clamp-3 text-sm text-slate-500">
                {item.description}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-slate-50 p-4 text-sm dark:bg-slate-800">
                <div>
                  <p className="text-xs text-slate-500">Severity</p>
                  <p className="mt-1 font-semibold">{item.severity}</p>
                </div>
                <div>
                  <p className="text-xs text-slate-500">Allocated budget</p>
                  <p className="mt-1 font-semibold">
                    {item.budget == null ? "Not specified" : Number(item.budget).toLocaleString("en-IN")}
                  </p>
                </div>
              </div>

              <div className="mt-5 flex flex-wrap gap-2">
                {item.status !== "CLOSED" && (
                  <button className={secondary} disabled={busy} onClick={() => edit(item)}>
                    <Pencil size={15} /> Edit
                  </button>
                )}

                {(transitions[item.status] || []).map(next => (
                  <button
                    key={next}
                    className={next === "CLOSED" ? secondary : primary}
                    disabled={busy}
                    onClick={() => void transition(item, next)}
                  >
                    {next === "PUBLISHED" ? "Publish" : readable(next)}
                    <ArrowRight size={14} />
                  </button>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          Page {page} · {total} matching challenges
        </p>
        <div className="flex gap-2">
          <button className={secondary} disabled={page <= 1 || loading} onClick={() => setPage(p => p - 1)}>
            Previous
          </button>
          <button className={secondary} disabled={page * limit >= total || loading} onClick={() => setPage(p => p + 1)}>
            Next
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="challenge-form-title" className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl dark:bg-slate-900">
            <div className="mb-6 flex items-center justify-between">
              <h2 id="challenge-form-title" className="text-xl font-bold">
                {editing ? "Edit Challenge" : "Create New Challenge"}
              </h2>
              <button aria-label="Close form" disabled={busy} onClick={() => setOpen(false)}>
                <X size={23} />
              </button>
            </div>

            {error && (
              <div role="alert" className="mb-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={save} className="space-y-4">
              <label className="block space-y-2 text-sm font-medium">
                Challenge title *
                <input required minLength={3} maxLength={255} className={input} value={form.title} onChange={e => setForm({...form, title: e.target.value})} />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                Problem description *
                <textarea required minLength={10} rows={4} className={input} value={form.description} onChange={e => setForm({...form, description: e.target.value})} />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block space-y-2 text-sm font-medium">
                  Category *
                  <input required maxLength={100} className={input} placeholder="Urban Mobility" value={form.category} onChange={e => setForm({...form, category: e.target.value})} />
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  Severity
                  <select className={input} value={form.severity} onChange={e => setForm({...form, severity: e.target.value})}>
                    {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map(s => <option key={s}>{s}</option>)}
                  </select>
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  Budget
                  <input type="number" min="0" step="0.01" className={input} value={form.budget} onChange={e => setForm({...form, budget: e.target.value})} />
                </label>

                <label className="block space-y-2 text-sm font-medium">
                  Submission deadline
                  <input type="date" className={input} value={form.deadline} onChange={e => setForm({...form, deadline: e.target.value})} />
                </label>
              </div>

              {role === "ADMIN" && !editing && (
                <label className="block space-y-2 text-sm font-medium">
                  Department UUID
                  <input required className={input} value={form.departmentId} onChange={e => setForm({...form, departmentId: e.target.value})} />
                </label>
              )}

              <label className="block space-y-2 text-sm font-medium">
                Eligibility criteria
                <textarea rows={2} className={input} value={form.eligibilityCriteria} onChange={e => setForm({...form, eligibilityCriteria: e.target.value})} />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                Expected outcomes
                <textarea rows={2} className={input} value={form.expectedOutcomes} onChange={e => setForm({...form, expectedOutcomes: e.target.value})} />
              </label>

              <label className="block space-y-2 text-sm font-medium">
                Tags (comma separated)
                <input className={input} placeholder="AI, IoT, sustainability" value={form.tags} onChange={e => setForm({...form, tags: e.target.value})} />
              </label>

              <div className="flex flex-wrap justify-end gap-3 border-t border-slate-200 pt-5 dark:border-slate-700">
                <button type="button" className={secondary} disabled={busy} onClick={() => setOpen(false)}>
                  Cancel
                </button>

                {!editing && (
                  <button type="submit" value="DRAFT" className={secondary} disabled={busy}>
                    Save Draft
                  </button>
                )}

                <button type="submit" value="PUBLISHED" className={primary} disabled={busy}>
                  {busy ? "Saving..." : editing ? "Save Changes" : "Publish Challenge"}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
