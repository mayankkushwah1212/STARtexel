"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardCheck, RefreshCw, Award } from "lucide-react";

type Proposal = {
  id: string;
  title: string;
  code: string;
  summary?: string;
  technicalApproach?: string;
};

type Evaluation = {
  id: string;
  proposalId: string;
  technicalScore: number;
  feasibilityScore: number;
  costScore: number;
  impactScore: number;
  overallScore: number;
  recommendation: string;
  comments: string;
  status: string;
  proposal?: Proposal;
  evaluator?: { firstName: string; lastName: string };
};

const criteria = [
  { key: "technicalScore", label: "Technical capability", weight: 30 },
  { key: "feasibilityScore", label: "Feasibility", weight: 25 },
  { key: "costScore", label: "Cost effectiveness", weight: 20 },
  { key: "impactScore", label: "Expected impact", weight: 25 }
] as const;

const recommendations = [
  "STRONGLY_ACCEPT", "ACCEPT", "NEUTRAL", "REJECT", "STRONGLY_REJECT"
];

const initialScores = {
  technicalScore: 0,
  feasibilityScore: 0,
  costScore: 0,
  impactScore: 0
};

const panel = "rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900";
const input = "w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm dark:border-slate-700";
const button = "rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-40";

async function request(url: string, method = "GET", body?: object) {
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
  });

  const data = await res.json();

  if (!res.ok)
    throw new Error(Array.isArray(data.message)
      ? data.message.join(" ")
      : data.message || "Request failed.");

  return data;
}

export default function EvaluationWorkspace({ role }: { role: string }) {
  const [items, setItems] = useState<Evaluation[]>([]);
  const [proposals, setProposals] = useState<Proposal[]>([]);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [proposalId, setProposalId] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [scores, setScores] = useState(initialScores);
  const [recommendation, setRecommendation] = useState("NEUTRAL");
  const [comments, setComments] = useState("");
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const canEdit = ["ADMIN", "EVALUATOR"].includes(role);
  const overall = criteria.reduce(
    (sum, c) => sum + scores[c.key] * c.weight / 100, 0
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const data = await request("/api/evaluations?page=" + page);
      setItems(data.items);
      setTotal(data.total);
      setPages(Math.max(1, data.totalPages));

      if (role === "EVALUATOR") {
        const p = await request("/api/proposals?status=UNDER_REVIEW&limit=100");
        setProposals(p.items);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load evaluations.");
      setTotal(null);
      setItems([]);
      setProposals([]);
    } finally {
      setLoading(false);
    }
  }, [role, page]);

  useEffect(() => { void load(); }, [load]);

  function reset() {
    setEditing(null);
    setProposalId("");
    setProposal(null);
    setScores(initialScores);
    setRecommendation("NEUTRAL");
    setComments("");
  }

  async function selectProposal(id: string) {
    setProposalId(id);
    setProposal(null);
    setError("");

    if (!id) return;

    setBusy(true);

    try {
      setProposal(await request("/api/proposals/" + id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load proposal.");
    } finally {
      setBusy(false);
    }
  }

  function edit(item: Evaluation) {
    setEditing(item.id);
    setProposalId(item.proposalId);
    setProposal(item.proposal || null);
    setScores({
      technicalScore: item.technicalScore,
      feasibilityScore: item.feasibilityScore,
      costScore: item.costScore,
      impactScore: item.impactScore
    });
    setRecommendation(item.recommendation);
    setComments(item.comments);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function save() {
    if (busy || !proposalId || !comments.trim()) return;
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      await request(
        editing ? "/api/evaluations/" + editing : "/api/evaluations",
        editing ? "PATCH" : "POST",
        { ...scores, proposalId, recommendation, comments: comments.trim() }
      );

      setSuccess(editing ? "Evaluation updated." : "Draft evaluation created.");
      reset();
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save evaluation.");
    } finally {
      setBusy(false);
    }
  }

  async function transition(item: Evaluation, status: string) {
    if (busy || !window.confirm("Change evaluation status to " + status + "?")) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      await request("/api/evaluations/" + item.id, "PATCH", { status });
      reset();
      await load();
      setSuccess("Evaluation status updated successfully.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-7">
      <div>
        <p className="text-sm font-semibold text-teal-600">Innovation assessment</p>
        <h1 className="mt-2 text-3xl font-bold">Evaluation Workspace</h1>
        <p className="mt-2 text-sm text-slate-500">
          Structured scoring, recommendations and accountable review decisions.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={panel}>
          <ClipboardCheck className="mb-4 text-teal-500" />
          <p className="text-sm text-slate-500">Total evaluations</p>
          <p className="mt-2 text-3xl font-bold">{total ?? "—"}</p>
        </div>
        <div className={panel}>
          <ClipboardCheck className="mb-4 text-amber-500" />
          <p className="text-sm text-slate-500">Drafts on this page</p>
          <p className="mt-2 text-3xl font-bold">
            {loading || total === null ? "—" : items.filter(i => i.status === "DRAFT").length}
          </p>
        </div>
        <div className={panel}>
          <Award className="mb-4 text-emerald-500" />
          <p className="text-sm text-slate-500">Finalized on this page</p>
          <p className="mt-2 text-3xl font-bold">
            {loading || total === null ? "—" : items.filter(i => i.status === "FINALIZED").length}
          </p>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl bg-red-500/10 p-4 text-red-500">{error}</div>}
      {success && <div role="status" className="rounded-xl bg-emerald-500/10 p-4 text-emerald-500">{success}</div>}

      {(role === "EVALUATOR" || editing) && (
        <section className={panel + " space-y-6"}>
          <h2 className="text-xl font-bold">
            {editing ? "Edit Evaluation" : "Create Evaluation"}
          </h2>

          {!editing && (
            <label className="block space-y-2">
              <span className="text-sm font-semibold">Select proposal under review</span>
              <select className={input} disabled={busy || loading}
                value={proposalId} onChange={e => selectProposal(e.target.value)}>
                <option value="">Select a proposal</option>
                {proposals.map(p => (
                  <option key={p.id} value={p.id}>{p.code} — {p.title}</option>
                ))}
              </select>
            </label>
          )}

          {proposal && (
            <div className="rounded-xl bg-slate-500/5 p-5">
              <h3 className="font-bold">{proposal.title}</h3>
              <p className="mt-3 whitespace-pre-wrap text-sm">{proposal.summary}</p>
              <p className="mt-3 whitespace-pre-wrap text-sm">{proposal.technicalApproach}</p>
            </div>
          )}

          <div className="grid gap-6 md:grid-cols-2">
            {criteria.map(c => (
              <label key={c.key} className="block space-y-3">
                <span className="flex justify-between gap-2 text-sm font-semibold">
                  {c.label} ({c.weight}%)
                  <span className="text-teal-500">{scores[c.key]}/100</span>
                </span>
                <input type="range" min={0} max={100} step={1}
                  className="w-full accent-teal-600"
                  disabled={busy}
                  value={scores[c.key]}
                  onChange={e => setScores(s => ({
                    ...s, [c.key]: Number(e.target.value)
                  }))} />
              </label>
            ))}
          </div>

          <div className="rounded-2xl bg-teal-500/10 p-6">
            <p className="text-sm font-semibold text-teal-600">Weighted overall score</p>
            <p className="mt-2 text-4xl font-bold text-teal-500">{overall.toFixed(2)} / 100</p>
          </div>

          <label className="block space-y-2">
            <span className="text-sm font-semibold">Recommendation</span>
            <select className={input} value={recommendation} disabled={busy}
              onChange={e => setRecommendation(e.target.value)}>
              {recommendations.map(r => (
                <option key={r} value={r}>{r.replaceAll("_", " ")}</option>
              ))}
            </select>
          </label>

          <label className="block space-y-2">
            <span className="text-sm font-semibold">Evaluation comments</span>
            <textarea className={input} rows={4} maxLength={5000}
              disabled={busy} value={comments}
              onChange={e => setComments(e.target.value)}
              placeholder="Explain the strengths, risks and recommendation..." />
          </label>

          <div className="flex gap-3">
            <button className={button}
              disabled={busy || !proposalId || !comments.trim() || (!editing && !proposal)}
              onClick={save}>
              {busy ? "Please wait..." : editing ? "Save Changes" : "Save Draft"}
            </button>
            <button disabled={busy} onClick={reset}
              className="rounded-xl border border-slate-700 px-4 py-3 text-sm">
              Cancel
            </button>
          </div>
        </section>
      )}

      <section className={panel}>
        <div className="mb-6 flex items-center justify-between">
          <h2 className="text-xl font-bold">Evaluation Records</h2>
          <button aria-label="Refresh evaluations" disabled={busy || loading} onClick={load}>
            <RefreshCw size={20} />
          </button>
        </div>

        {loading ? <p className="py-8 text-center text-slate-500">Loading evaluations...</p>
          : items.length === 0 ? <p className="py-8 text-center text-slate-500">
              {total === null ? "Evaluation data unavailable." : "No evaluations found."}
            </p>
          : <div className="space-y-4">
              {items.map(item => (
                <article key={item.id} className="rounded-xl border border-slate-200 p-5 dark:border-slate-800">
                  <div className="flex flex-wrap justify-between gap-4">
                    <div>
                      <p className="text-xs text-teal-500">{item.proposal?.code}</p>
                      <h3 className="mt-1 font-bold">{item.proposal?.title || "Proposal"}</h3>
                      <p className="mt-2 text-sm text-slate-500">
                        {item.evaluator?.firstName} {item.evaluator?.lastName}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-2xl font-bold text-teal-500">{item.overallScore}/100</p>
                      <p className="mt-1 text-xs font-bold">{item.status}</p>
                    </div>
                  </div>

                  <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {criteria.map(c => (
                      <div key={c.key} className="rounded-lg bg-slate-500/5 p-3">
                        <p className="text-xs text-slate-500">{c.label}</p>
                        <p className="mt-1 font-bold">{item[c.key]}/100</p>
                      </div>
                    ))}
                  </div>

                  <p className="mt-4 text-sm font-semibold">{item.recommendation.replaceAll("_", " ")}</p>
                  <p className="mt-2 whitespace-pre-wrap text-sm text-slate-500">{item.comments}</p>

                  {canEdit && item.status !== "FINALIZED" && (
                    <div className="mt-5 flex flex-wrap gap-3">
                      <button disabled={busy} className={button} onClick={() => edit(item)}>Edit</button>
                      <button disabled={busy} className={button}
                        onClick={() => transition(item, item.status === "DRAFT" ? "SUBMITTED" : "FINALIZED")}>
                        {item.status === "DRAFT" ? "Submit Evaluation" : "Finalize Evaluation"}
                      </button>
                    </div>
                  )}
                </article>
              ))}
            </div>}

        <div className="mt-6 flex items-center justify-between">
          <button disabled={page <= 1 || loading || busy}
            className={button} onClick={() => setPage(p => p - 1)}>Previous</button>
          <span className="text-sm">Page {page} of {pages}</span>
          <button disabled={page >= pages || loading || busy}
            className={button} onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      </section>
    </div>
  );
}
