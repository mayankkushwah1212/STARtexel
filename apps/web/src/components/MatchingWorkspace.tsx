"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BrainCircuit,
  Sparkles,
  RefreshCw,
  ShieldCheck,
  Database,
  Cpu,
  Target,
  AlertCircle,
  CheckCircle2,
  Loader2,
  ArrowRight,
} from "lucide-react";

type Challenge = {
  id: string;
  code: string;
  title: string;
  category: string;
  deadline: string | null;
};

type Match = {
  id: string;
  rank: number;
  score: number;
  name?: string;
  title?: string;
  industry?: string;
  category?: string;
  description: string;
  code?: string;
  deadline?: string | null;
};

type MatchResult = {
  model: string;
  dimensions: number;
  total: number;
  matches: Match[];
  startup?: { id: string; name: string };
  challenge?: { id: string; code: string; title: string };
};

type Health = {
  status: string;
  modelReady: boolean;
  model: string;
  dimensions: number;
};

type SyncStats = {
  total: number;
  generated: number;
  skipped: number;
  conflicts: number;
};

async function api<T>(
  path: string,
  method = "GET"
): Promise<T> {
  const response = await fetch("/api/ai/" + path, {
    method,
    cache: "no-store",
    credentials: "same-origin",
    signal: AbortSignal.timeout(
      method === "POST" ? 125000 : 20000
    ),
  });

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      typeof data.message === "string"
        ? data.message
        : "Request failed."
    );
  }

  return data as T;
}

const card =
  "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900";

const primaryButton =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 px-5 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function MatchingWorkspace({
  role,
}: {
  role: string;
}) {
  const isStartup = role === "STARTUP";
  const isAdmin = role === "ADMIN";

  const [health, setHealth] = useState<Health | null>(null);
  const [healthChecked, setHealthChecked] = useState(false);
  const [challenges, setChallenges] = useState<Challenge[]>([]);
  const [selected, setSelected] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);

  const [loading, setLoading] = useState(true);
  const [matching, setMatching] = useState(false);
  const [syncing, setSyncing] = useState(false);

  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const busy = loading || matching || syncing;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    setNotice("");
    setResult(null);
    setHealthChecked(false);

    try {
      const healthRequest = api<Health>("health")
        .then(setHealth)
        .catch(() => setHealth(null))
        .finally(() => setHealthChecked(true));

      const dataRequest = isStartup
        ? api<MatchResult>("recommendations").then(setResult)
        : api<Challenge[]>("challenges").then((items) => {
            setChallenges(items);
            setSelected((current) =>
              items.some((item) => item.id === current)
                ? current
                : items[0]?.id || ""
            );
          });

      const results = await Promise.allSettled([
        healthRequest,
        dataRequest,
      ]);

      if (results[1].status === "rejected") {
        throw results[1].reason;
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to load AI workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [isStartup]);

  useEffect(() => {
    void load();
  }, [load]);

  async function findMatches() {
    if (busy || (!isStartup && !selected)) return;

    setMatching(true);
    setError("");
    setNotice("");
    setResult(null);

    try {
      const path = isStartup
        ? "recommendations"
        : "challenges/" + selected + "/startups";

      setResult(await api<MatchResult>(path));
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Matching failed."
      );
    } finally {
      setMatching(false);
    }
  }

  async function synchronize() {
    if (!isAdmin || busy) return;

    if (!window.confirm(
      "Synchronize AI embeddings for startups, challenges and proposals?"
    )) return;

    setSyncing(true);
    setError("");
    setNotice("");
    setResult(null);

    try {
      const data = await api<Record<string, SyncStats>>(
        "sync",
        "POST"
      );

      const totals = Object.values(data).reduce(
        (sum, item) => ({
          generated: sum.generated + item.generated,
          skipped: sum.skipped + item.skipped,
          conflicts: sum.conflicts + item.conflicts,
        }),
        { generated: 0, skipped: 0, conflicts: 0 }
      );

      setNotice(
        `Synchronization finished. Generated: ${totals.generated}. ` +
        `Skipped: ${totals.skipped}. Conflicts: ${totals.conflicts}.`
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message + " Check synchronization status before retrying."
          : "Synchronization failed."
      );
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="mb-2 text-sm font-semibold text-teal-600">
            STARtexel Intelligence
          </p>
          <h1 className="text-3xl font-bold tracking-tight">
            AI Matching
          </h1>
          <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
            Discover relevant innovation opportunities through semantic search.
          </p>
        </div>

        <button
          onClick={() => void load()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-medium disabled:opacity-50 dark:border-slate-700"
        >
          <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
          Refresh
        </button>
      </div>

      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-teal-950 p-7 text-white sm:p-10">
        <BrainCircuit
          size={190}
          className="absolute -bottom-8 right-4 text-teal-400/10"
        />

        <div className="relative">
          <div className="inline-flex items-center gap-2 rounded-full bg-teal-400/10 px-3 py-2 text-xs font-semibold text-teal-300">
            <Sparkles size={15} />
            AI-POWERED SEMANTIC MATCHING
          </div>

          <h2 className="mt-5 max-w-2xl text-3xl font-bold">
            {isStartup
              ? "Find challenges that match your capabilities."
              : "Connect public challenges with relevant innovators."}
          </h2>

          <p className="mt-3 max-w-xl text-sm leading-6 text-slate-300">
            Sentence Transformer embeddings and PostgreSQL vector search
            identify relationships beyond simple keyword matching.
          </p>

          <div className="mt-5 flex items-center gap-2 text-sm">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                health?.modelReady
                  ? "bg-emerald-400"
                  : healthChecked
                  ? "bg-amber-400"
                  : "bg-slate-400"
              }`}
            />
            {health?.modelReady
              ? "AI engine online"
              : healthChecked
              ? "AI engine unavailable"
              : "Checking AI engine"}
          </div>
        </div>
      </section>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={card}>
          <Cpu size={24} className="mb-4 text-teal-600" />
          <p className="text-sm text-slate-500">Embedding model</p>
          <p className="mt-2 text-xl font-bold">
            {health || result ? "MiniLM-L6-v2" : "Unavailable"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Sentence Transformers
          </p>
        </div>

        <div className={card}>
          <Database size={24} className="mb-4 text-teal-600" />
          <p className="text-sm text-slate-500">Vector dimensions</p>
          <p className="mt-2 text-3xl font-bold">
            {health?.dimensions ?? result?.dimensions ?? "—"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            PostgreSQL + pgvector
          </p>
        </div>

        <div className={card}>
          <Target size={24} className="mb-4 text-teal-600" />
          <p className="text-sm text-slate-500">Recommendations</p>
          <p className="mt-2 text-3xl font-bold">
            {result?.total ?? "—"}
          </p>
          <p className="mt-2 text-xs text-slate-500">
            Ranked by cosine similarity
          </p>
        </div>
      </div>

      {error && (
        <div role="alert" className="flex gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <AlertCircle size={20} className="shrink-0" />
          {error}
        </div>
      )}

      {notice && (
        <div role="status" className="flex gap-3 rounded-xl border border-teal-200 bg-teal-50 p-4 text-sm text-teal-800">
          <CheckCircle2 size={20} className="shrink-0" />
          {notice}
        </div>
      )}

      {isAdmin && (
        <section className={card}>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="font-bold">Embedding management</h3>
              <p className="mt-2 text-sm text-slate-500">
                Generate missing embeddings and refresh changed records.
              </p>
            </div>

            <button
              onClick={() => void synchronize()}
              disabled={busy || !health?.modelReady}
              className={primaryButton}
            >
              <RefreshCw size={17} className={syncing ? "animate-spin" : ""} />
              {syncing ? "Synchronizing..." : "Synchronize embeddings"}
            </button>
          </div>
        </section>
      )}

      <section className={card}>
        <h2 className="text-lg font-bold">
          {isStartup ? "Your recommended opportunities" : "Find matching startups"}
        </h2>

        <p className="mt-2 text-sm text-slate-500">
          {isStartup
            ? "Recommendations are based on your verified startup profile."
            : "Select an open government challenge to discover relevant verified startups."}
        </p>

        {!isStartup && (
          <div className="mt-5">
            <label htmlFor="challenge" className="mb-2 block text-sm font-semibold">
              Government challenge
            </label>

            <select
              id="challenge"
              value={selected}
              disabled={busy || challenges.length === 0}
              onChange={(event) => {
                setSelected(event.target.value);
                setResult(null);
                setError("");
              }}
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm dark:border-slate-700 dark:bg-slate-950"
            >
              {challenges.length === 0 && (
                <option value="">
                  {loading ? "Loading challenges..." : "No open challenges available"}
                </option>
              )}

              {challenges.map((challenge) => (
                <option key={challenge.id} value={challenge.id}>
                  {challenge.code} — {challenge.title}
                </option>
              ))}
            </select>
          </div>
        )}

        <button
          onClick={() => void findMatches()}
          disabled={busy || (!isStartup && !selected)}
          className={primaryButton + " mt-5"}
        >
          {matching
            ? <Loader2 size={18} className="animate-spin" />
            : <Sparkles size={18} />}
          {matching
            ? "Finding matches..."
            : isStartup
            ? "Refresh recommendations"
            : "Find matching startups"}
        </button>
      </section>

      {(loading || matching) && (
        <div role="status" className={card + " flex items-center gap-3"}>
          <Loader2 size={22} className="animate-spin text-teal-600" />
          <p className="text-sm">Loading AI recommendations...</p>
        </div>
      )}

      {result && !loading && !matching && (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold">
              {isStartup ? "Recommended challenges" : "Recommended startups"}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {result.startup?.name || result.challenge?.title}
              {" · "}{result.total} results
            </p>
          </div>

          {result.matches.length === 0 && (
            <div className={card}>
              <p className="font-semibold">No recommendations available</p>
              <p className="mt-2 text-sm text-slate-500">
                There may be no eligible records, or embeddings may need synchronization.
              </p>
            </div>
          )}

          {result.matches.map((match) => (
            <article key={match.id} className={card}>
              <div className="flex flex-wrap items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-teal-50 font-bold text-teal-700 dark:bg-teal-950 dark:text-teal-300">
                  #{match.rank}
                </div>

                <div className="min-w-0 flex-1">
                  <h3 className="text-lg font-bold">
                    {match.name || match.title}
                  </h3>

                  <p className="mt-1 text-sm text-slate-500">
                    {match.industry || match.category}
                  </p>

                  {match.code && (
                    <p className="mt-1 text-xs font-medium text-teal-600">
                      {match.code}
                    </p>
                  )}
                </div>

                <div className="text-right">
                  <p className="text-2xl font-bold text-teal-600">
                    {match.score.toFixed(4)}
                  </p>
                  <p className="text-xs text-slate-500">
                    Cosine similarity
                  </p>
                </div>
              </div>

              <div
                className="mt-5 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800"
                aria-hidden="true"
              >
                <div
                  className="h-full rounded-full bg-teal-500"
                  style={{
                    width: `${Math.max(0, Math.min(1, match.score)) * 100}%`,
                  }}
                />
              </div>

              <p className="mt-4 text-sm leading-6 text-slate-600 dark:text-slate-300">
                {match.description}
              </p>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-teal-600">
                  <ShieldCheck size={16} />
                  {isStartup ? "Published challenge" : "Verified startup"}
                </span>

                {isStartup && (
                  <Link
                    href={"/problems/" + match.id}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-teal-600"
                  >
                    View challenge <ArrowRight size={16} />
                  </Link>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      <div className="flex gap-3 rounded-xl border border-slate-200 bg-slate-100 p-4 text-xs leading-6 text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
        <AlertCircle size={19} className="shrink-0" />
        AI recommendations are advisory. Cosine similarity ranges from
        -1 to 1 and is not a probability, accuracy percentage or guarantee
        of eligibility. Final selection remains subject to human evaluation.
        The visual bars represent positive similarity only.
      </div>
    </div>
  );
}
