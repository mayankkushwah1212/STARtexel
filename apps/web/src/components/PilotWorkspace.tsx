"use client";

import { useState, useEffect, useCallback, type FormEvent } from "react";
import { Rocket, RefreshCw, Plus, CheckCircle2, ArrowLeft } from "lucide-react";

type Milestone = {
  id: string;
  title: string;
  description: string;
  orderIndex: number;
  dueDate: string;
  status: string;
  deliverables?: string;
  verificationCriteria?: string;
  verificationFeedback?: string;
  disbursementAmount?: string | number;
  disbursementStatus: string;
};

type Pilot = {
  id: string;
  code: string;
  title: string;
  scope: string;
  status: string;
  startDate: string;
  endDate: string;
  allocatedBudget: string | number;
  spentBudget: string | number;
  startup: { name: string };
  department: { name: string };
  problem: { title: string };
  milestones?: Milestone[];
};

type Proposal = {
  id: string;
  title: string;
  code: string;
  proposedBudget?: string | number;
};

const card = "rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900";
const input = "w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm dark:border-slate-700";
const button = "rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-500 disabled:opacity-40";
const secondary = "rounded-xl border border-slate-300 px-4 py-3 text-sm dark:border-slate-700 disabled:opacity-40";

const transitions: Record<string, string[]> = {
  INITIATED: ["IN_PROGRESS", "PAUSED", "FAILED"],
  IN_PROGRESS: ["PAUSED", "COMPLETED", "FAILED", "GRADUATED"],
  PAUSED: ["IN_PROGRESS", "FAILED"],
  COMPLETED: ["GRADUATED", "FAILED"],
  GRADUATED: [],
  FAILED: []
};

const money = (value: string | number = 0) =>
  Number(value).toLocaleString("en-US", {
    style: "currency", currency: "USD"
  });

const label = (value: string) => value.replace(/_/g, " ");

async function request(path: string, method = "GET", body?: object) {
  const response = await fetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store"
  });

  const data = await response.json();

  if (!response.ok)
    throw new Error(Array.isArray(data.message)
      ? data.message.join(". ")
      : data.message || "Request failed.");

  return data;
}

export default function PilotWorkspace({ role }: { role: string }) {
  const manager = ["ADMIN", "DEPT"].includes(role);
  const [items, setItems] = useState<Pilot[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [selected, setSelected] = useState<Pilot | null>(null);
  const [creating, setCreating] = useState(false);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [filter, setFilter] = useState("");
  const [proposalId, setProposalId] = useState("");
  const [title, setTitle] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const data = await request(
        "/api/pilots?page=" + page + "&limit=10" +
        (filter ? "&status=" + filter : "")
      );
      setItems(data.items || []);
      setTotal(data.total || 0);
      setPages(Math.max(1, data.totalPages || 1));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [page, filter]);

  useEffect(() => { void load(); }, [load]);

  async function openPilot(id: string) {
    setBusy(true);
    setError("");
    try {
      setSelected(await request("/api/pilots/" + id));
      setAdding(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function openCreate() {
    setBusy(true);
    setError("");
    try {
      const data = await request("/api/proposals?status=ACCEPTED&page=1&limit=100");
      const list = data.items || data.data || data.proposals;
      if (!Array.isArray(list))
        throw new Error("Unexpected proposal list response.");
      setProposals(list);
      setProposalId("");
      setTitle("");
      setCreating(true);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function mutate(path: string, method: string, body: object) {
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const result = await request(path, method, body);
      setSuccess("Operation completed successfully.");
      await load();

      const id = selected?.id || result.id;
      if (id) setSelected(await request("/api/pilots/" + id));

      setCreating(false);
      setAdding(false);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function createPilot(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);

    void mutate("/api/pilots", "POST", {
      proposalId,
      title: title.trim(),
      scope: String(f.get("scope")).trim(),
      startDate: new Date(String(f.get("startDate"))).toISOString(),
      endDate: new Date(String(f.get("endDate"))).toISOString(),
      allocatedBudget: Number(f.get("allocatedBudget"))
    });
  }

  function addMilestone(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!selected) return;

    const f = new FormData(e.currentTarget);
    const orderIndex = Math.max(
      0, ...(selected.milestones || []).map(m => m.orderIndex)
    ) + 1;

    void mutate("/api/pilots/" + selected.id + "/milestones", "POST", {
      title: String(f.get("title")).trim(),
      description: String(f.get("description")).trim(),
      dueDate: new Date(String(f.get("dueDate"))).toISOString(),
      orderIndex,
      verificationCriteria: String(f.get("criteria")).trim(),
      disbursementAmount: Number(f.get("amount"))
    });
  }

  const milestones = selected?.milestones || [];
  const verified = milestones.filter(m => m.status === "VERIFIED").length;
  const progress = milestones.length
    ? Math.round(verified / milestones.length * 100) : 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-500">Innovation execution</p>
          <h1 className="mt-2 text-3xl font-bold">Pilot Projects</h1>
          <p className="mt-2 text-sm text-slate-500">
            Manage pilot trials, milestones and project outcomes.
          </p>
        </div>
        {manager && !selected && !creating &&
          <button className={button} disabled={busy} onClick={openCreate}>
            <Plus className="mr-2 inline" size={17} /> Initiate Pilot
          </button>}
      </header>

      {error && <div role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-500">{error}</div>}
      {success && <div role="status" className="rounded-xl border border-teal-500/30 bg-teal-500/10 p-4 text-sm text-teal-500">{success}</div>}

      {creating && (
        <form className={card + " space-y-4"} onSubmit={createPilot}>
          <h2 className="text-xl font-bold">Initiate a new pilot</h2>

          <label className="block space-y-2 text-sm">
            Accepted proposal
            <select className={input} required value={proposalId}
              onChange={e => {
                setProposalId(e.target.value);
                const p = proposals.find(p => p.id === e.target.value);
                setTitle(p ? p.title + " - Pilot" : "");
              }}>
              <option value="">Select accepted proposal</option>
              {proposals.map(p =>
                <option key={p.id} value={p.id}>{p.code} - {p.title}</option>
              )}
            </select>
          </label>

          <label className="block space-y-2 text-sm">Pilot title
            <input className={input} required value={title}
              onChange={e => setTitle(e.target.value)} />
          </label>

          <label className="block space-y-2 text-sm">Project scope
            <textarea className={input} name="scope" required rows={4} />
          </label>

          <div className="grid gap-4 md:grid-cols-3">
            <label className="space-y-2 text-sm">Start date
              <input className={input} name="startDate" type="date" required />
            </label>
            <label className="space-y-2 text-sm">End date
              <input className={input} name="endDate" type="date" required />
            </label>
            <label className="space-y-2 text-sm">Allocated budget (USD)
              <input className={input} name="allocatedBudget" type="number"
                min="0" step="0.01" required />
            </label>
          </div>

          <div className="flex gap-3">
            <button className={button} disabled={busy}>Create Pilot</button>
            <button type="button" className={secondary}
              onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </form>
      )}

      {!selected && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {[
              ["Matching pilots", total],
              ["In progress on this page", items.filter(p => p.status === "IN_PROGRESS").length],
              ["Graduated on this page", items.filter(p => p.status === "GRADUATED").length]
            ].map(([name, value]) =>
              <div className={card} key={name}>
                <Rocket size={22} className="mb-4 text-teal-500" />
                <p className="text-sm text-slate-500">{name}</p>
                <p className="mt-2 text-3xl font-bold">{value}</p>
              </div>
            )}
          </div>

          <section className={card + " space-y-4"}>
            <div className="flex items-center justify-between gap-3">
              <select className={input} value={filter}
                onChange={e => { setFilter(e.target.value); setPage(1); }}>
                <option value="">All statuses</option>
                {Object.keys(transitions).map(s =>
                  <option key={s} value={s}>{label(s)}</option>
                )}
              </select>
              <button className={secondary} onClick={load} disabled={loading}
                aria-label="Refresh pilots"><RefreshCw size={18} /></button>
            </div>

            {loading ? <p>Loading pilots...</p> :
              items.length === 0 ? <p className="py-12 text-center text-slate-500">No matching pilot projects.</p> :
              items.map(p => (
                <article key={p.id} className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                  <div className="flex flex-wrap justify-between gap-4">
                    <div>
                      <p className="text-xs font-semibold text-teal-500">{p.code}</p>
                      <h3 className="mt-1 font-bold">{p.title}</h3>
                      <p className="mt-2 text-sm text-slate-500">{p.startup?.name}</p>
                      <p className="text-sm text-slate-500">{p.department?.name}</p>
                    </div>
                    <div>
                      <p className="font-semibold text-teal-500">{label(p.status)}</p>
                      <p className="mt-2 text-sm">{money(p.allocatedBudget)}</p>
                    </div>
                    <button className={secondary} disabled={busy}
                      onClick={() => openPilot(p.id)}>View Project</button>
                  </div>
                </article>
              ))
            }

            <div className="flex items-center justify-between">
              <button className={secondary} disabled={page <= 1 || loading}
                onClick={() => setPage(p => p - 1)}>Previous</button>
              <span className="text-sm">Page {page} of {pages}</span>
              <button className={secondary} disabled={page >= pages || loading}
                onClick={() => setPage(p => p + 1)}>Next</button>
            </div>
          </section>
        </>
      )}

      {selected && (
        <>
          <button className={secondary} onClick={() => {
            setSelected(null); setAdding(false); void load();
          }} disabled={busy}>
            <ArrowLeft size={16} className="mr-2 inline" /> All Pilots
          </button>

          <section className={card + " space-y-5"}>
            <p className="text-sm font-semibold text-teal-500">{selected.code}</p>
            <h2 className="text-2xl font-bold">{selected.title}</h2>
            <p className="text-sm text-slate-500">{selected.scope}</p>
            <p className="text-sm">{selected.startup?.name} | {selected.department?.name}</p>

            <div className="grid gap-4 md:grid-cols-3">
              <div><p className="text-sm text-slate-500">Allocated budget</p><p className="text-xl font-bold">{money(selected.allocatedBudget)}</p></div>
              <div><p className="text-sm text-slate-500">Recorded spending</p><p className="text-xl font-bold">{money(selected.spentBudget)}</p></div>
              <div><p className="text-sm text-slate-500">Status</p><p className="text-xl font-bold text-teal-500">{label(selected.status)}</p></div>
            </div>

            <p className="text-sm">
              {new Date(selected.startDate).toLocaleDateString()} to {new Date(selected.endDate).toLocaleDateString()}
            </p>

            <div>
              <div className="mb-2 flex justify-between text-sm">
                <span>Verified milestones ({verified}/{milestones.length})</span>
                <strong>{progress}%</strong>
              </div>
              <div className="h-3 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                <div className="h-full rounded-full bg-teal-500" style={{ width: progress + "%" }} />
              </div>
            </div>

            {manager && (
              <div className="flex flex-wrap gap-2">
                {(transitions[selected.status] || [])
                  .filter(s => !["COMPLETED", "GRADUATED"].includes(s) ||
                    (milestones.length > 0 && verified === milestones.length))
                  .map(status =>
                    <button key={status} className={secondary} disabled={busy}
                      onClick={() => {
                        const reason = window.prompt("Reason for " + label(status));
                        if (reason?.trim())
                          void mutate("/api/pilots/" + selected.id + "/status",
                            "PATCH", { status, reason: reason.trim() });
                      }}>{label(status)}</button>
                  )}
              </div>
            )}
          </section>

          <section className={card + " space-y-4"}>
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="text-xl font-bold">Project Milestones</h2>
              {manager && ["INITIATED", "IN_PROGRESS", "PAUSED"].includes(selected.status) &&
                <button className={button} disabled={busy}
                  onClick={() => setAdding(!adding)}>Add Milestone</button>}
            </div>

            {adding && (
              <form onSubmit={addMilestone} className="space-y-3 rounded-xl border border-slate-700 p-4">
                <input className={input} name="title" placeholder="Milestone title" required />
                <textarea className={input} name="description" placeholder="Work description" required />
                <textarea className={input} name="criteria" placeholder="Verification criteria" />
                <label className="block text-sm">Due date
                  <input className={input} name="dueDate" type="date" required />
                </label>
                <label className="block text-sm">Disbursement amount (USD)
                  <input className={input} name="amount" type="number" min="0" step="0.01" defaultValue="0" required />
                </label>
                <button className={button} disabled={busy}>Save Milestone</button>
              </form>
            )}

            {!milestones.length && <p className="py-8 text-center text-slate-500">No milestones created yet.</p>}

            {milestones.map(m => (
              <article key={m.id} className="space-y-3 rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                <div className="flex justify-between gap-3">
                  <h3 className="font-bold">{m.orderIndex}. {m.title}</h3>
                  <span className="text-sm font-semibold text-teal-500">{label(m.status)}</span>
                </div>

                <p className="text-sm text-slate-500">{m.description}</p>
                <p className="text-sm">Due: {new Date(m.dueDate).toLocaleDateString()}</p>
                {m.verificationCriteria && <p className="text-sm">Criteria: {m.verificationCriteria}</p>}
                <p className="text-sm">Funding: {money(m.disbursementAmount || 0)} - {label(m.disbursementStatus)}</p>
                {m.deliverables && <p className="text-sm">Deliverables: {m.deliverables}</p>}
                {m.verificationFeedback && <p className="text-sm">Feedback: {m.verificationFeedback}</p>}

                {role === "STARTUP" && selected.status === "IN_PROGRESS" &&
                  ["PENDING", "IN_PROGRESS", "REJECTED"].includes(m.status) && (
                    <form className="space-y-3" onSubmit={e => {
                      e.preventDefault();
                      const f = new FormData(e.currentTarget);
                      void mutate("/api/pilots/" + selected.id + "/milestones/" + m.id + "/submit",
                        "PATCH", { deliverables: String(f.get("deliverables")).trim() });
                    }}>
                      <textarea className={input} name="deliverables" required placeholder="Describe completed work and deliverables" />
                      <button className={button} disabled={busy}>Submit Deliverables</button>
                    </form>
                  )}

                {manager && m.status === "SUBMITTED" && selected.status === "IN_PROGRESS" && (
                  <div className="flex gap-3">
                    {["VERIFIED", "REJECTED"].map(status =>
                      <button key={status} className={secondary} disabled={busy}
                        onClick={() => {
                          const feedback = window.prompt("Enter verification feedback");
                          if (feedback?.trim())
                            void mutate("/api/pilots/" + selected.id + "/milestones/" + m.id + "/verify",
                              "PATCH", { status, verificationFeedback: feedback.trim() });
                        }}>{status === "VERIFIED" ? "Verify Milestone" : "Reject Milestone"}</button>
                    )}
                  </div>
                )}

                {m.status === "VERIFIED" &&
                  <p className="flex items-center gap-2 text-sm text-teal-500">
                    <CheckCircle2 size={16} /> Deliverables verified
                  </p>}
              </article>
            ))}
          </section>
        </>
      )}
    </div>
  );
}
