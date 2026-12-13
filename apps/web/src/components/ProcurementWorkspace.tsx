"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Landmark, Plus, RefreshCw, FileCheck, Clock, DollarSign } from "lucide-react";

type Contract = {
  id: string;
  contractNumber: string;
  title: string;
  description: string;
  type: string;
  status: string;
  contractValue: string | number;
  startDate: string;
  endDate: string;
  termsAndConditions?: string | null;
  department?: { name: string };
  startup?: { name: string };
  pilot?: { code: string; title: string };
};

type Pilot = {
  id: string;
  code: string;
  title: string;
  status: string;
};

const statuses = [
  "DRAFT", "PENDING_APPROVAL", "APPROVED",
  "CONTRACT_SIGNED", "FULFILLED", "TERMINATED"
];

const types = [
  "DIRECT_AWARD", "INNOVATION_PARTNERSHIP",
  "TENDER_FAST_TRACK", "FRAMEWORK_AGREEMENT"
];

const transitions: Record<string, string[]> = {
  DRAFT: ["PENDING_APPROVAL", "TERMINATED"],
  PENDING_APPROVAL: ["APPROVED", "DRAFT", "TERMINATED"],
  APPROVED: ["CONTRACT_SIGNED", "TERMINATED"],
  CONTRACT_SIGNED: ["FULFILLED", "TERMINATED"],
  FULFILLED: [],
  TERMINATED: []
};

const emptyForm = {
  pilotId: "",
  title: "",
  description: "",
  type: "DIRECT_AWARD",
  contractValue: "",
  startDate: "",
  endDate: "",
  termsAndConditions: ""
};

const panel = "rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900";
const field = "w-full rounded-xl border border-slate-300 bg-transparent px-4 py-3 text-sm dark:border-slate-700";
const primary = "rounded-xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50";
const secondary = "rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800 disabled:opacity-50";

const label = (value: string) => value.replaceAll("_", " ");

const money = (value: string | number) =>
  new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2
  }).format(Number(value));

async function request(path: string, method = "GET", body?: object) {
  const response = await fetch(path, {
    method,
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined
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

export default function ProcurementWorkspace({ role }: { role: string }) {
  const manager = ["ADMIN", "DEPT"].includes(role);

  const [contracts, setContracts] = useState<Contract[]>([]);
  const [pilots, setPilots] = useState<Pilot[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [selected, setSelected] = useState<Contract | null>(null);
  const [filter, setFilter] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const query = new URLSearchParams({
        page: String(page),
        limit: "10"
      });

      if (filter) query.set("status", filter);
      if (search.trim()) query.set("search", search.trim());

      const data = await request("/api/procurements?" + query);
      setContracts(data.items);
      setTotal(data.total);
      setPages(Math.max(1, data.totalPages));
    } catch (e) {
      setContracts([]);
      setTotal(0);
      setError(e instanceof Error ? e.message : "Unable to load contracts.");
    } finally {
      setLoading(false);
    }
  }, [page, filter, search]);

  useEffect(() => { void load(); }, [load]);

  async function openCreate() {
    setBusy(true);
    setError("");
    setSuccess("");

    try {
      const eligible: Pilot[] = [];

      for (const status of ["COMPLETED", "GRADUATED"]) {
        let current = 1;

        while (true) {
          const data = await request(
            "/api/pilots?limit=100&page=" + current + "&status=" + status
          );

          eligible.push(...data.items);

          if (current >= (data.totalPages || 1)) break;
          current++;
        }
      }

      setPilots(eligible);
      setForm(emptyForm);
      setEditing(null);
      setCreating(true);
      setSelected(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load pilots.");
    } finally {
      setBusy(false);
    }
  }

  async function openDetails(id: string) {
    setBusy(true);
    setError("");

    try {
      setSelected(await request("/api/procurements/" + id));
      setCreating(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to load contract.");
    } finally {
      setBusy(false);
    }
  }

  function editContract(contract: Contract) {
    setForm({
      pilotId: "",
      title: contract.title,
      description: contract.description,
      type: contract.type,
      contractValue: String(contract.contractValue),
      startDate: contract.startDate.slice(0, 10),
      endDate: contract.endDate.slice(0, 10),
      termsAndConditions: contract.termsAndConditions || ""
    });
    setEditing(contract.id);
    setCreating(true);
    setSelected(null);
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");

    if (!form.title.trim() || !form.description.trim()) {
      setError("Title and description are required.");
      return;
    }

    if (!(Date.parse(form.endDate) > Date.parse(form.startDate))) {
      setError("End date must follow start date.");
      return;
    }

    setBusy(true);

    try {
      const { pilotId, ...rest } = form;

      const body = {
        ...rest,
        title: form.title.trim(),
        description: form.description.trim(),
        contractValue: Number(form.contractValue),
        startDate: new Date(form.startDate).toISOString(),
        endDate: new Date(form.endDate).toISOString(),
        ...(!editing ? { pilotId } : {})
      };

      await request(
        "/api/procurements" + (editing ? "/" + editing : ""),
        editing ? "PATCH" : "POST",
        body
      );

      setSuccess(editing ? "Contract updated." : "Contract draft created.");
      setCreating(false);
      setEditing(null);
      setForm(emptyForm);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unable to save contract.");
    } finally {
      setBusy(false);
    }
  }

  async function changeStatus(contract: Contract, status: string) {
    const message = status === "CONTRACT_SIGNED"
      ? "Record simulated contract acceptance? This is not a legal digital signature."
      : "Change contract status to " + label(status) + "?";

    if (!window.confirm(message)) return;

    setBusy(true);
    setError("");
    setSuccess("");

    try {
      await request(
        "/api/procurements/" + contract.id + "/status",
        "PATCH",
        { status }
      );

      setSelected(await request("/api/procurements/" + contract.id));
      setSuccess("Contract status updated successfully.");
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Status update failed.");
    } finally {
      setBusy(false);
    }
  }

  const actions = selected
    ? (transitions[selected.status] || []).filter(
        status => manager ||
          (role === "STARTUP" && status === "CONTRACT_SIGNED")
      )
    : [];

  return (
    <div className="space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-semibold text-teal-600">Innovation procurement</p>
          <h1 className="mt-2 text-3xl font-bold">Procurement Management</h1>
          <p className="mt-2 text-sm text-slate-500">
            Convert successful pilot projects into procurement contracts.
          </p>
        </div>

        <div className="flex gap-2">
          <button className={secondary} disabled={busy || loading} onClick={load}>
            <RefreshCw size={18} />
          </button>

          {manager && (
            <button className={primary} disabled={busy} onClick={openCreate}>
              <span className="flex items-center gap-2"><Plus size={18} /> New Contract</span>
            </button>
          )}
        </div>
      </header>

      <div className="rounded-3xl bg-gradient-to-br from-slate-950 to-teal-950 p-8 text-white">
        <Landmark size={32} className="mb-4 text-teal-400" />
        <h2 className="text-2xl font-bold">From innovation to implementation</h2>
        <p className="mt-3 text-sm text-slate-300">
          Manage contract drafting, approvals, acceptance and fulfilment.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={panel}>
          <FileCheck className="mb-3 text-teal-600" />
          <p className="text-sm text-slate-500">Matching contracts</p>
          <p className="mt-2 text-3xl font-bold">{total}</p>
        </div>

        <div className={panel}>
          <Clock className="mb-3 text-amber-500" />
          <p className="text-sm text-slate-500">Pending approval on this page</p>
          <p className="mt-2 text-3xl font-bold">
            {contracts.filter(c => c.status === "PENDING_APPROVAL").length}
          </p>
        </div>

        <div className={panel}>
          <DollarSign className="mb-3 text-teal-600" />
          <p className="text-sm text-slate-500">Contract value on this page</p>
          <p className="mt-2 text-2xl font-bold">
            {money(contracts.reduce((sum, c) => sum + Number(c.contractValue), 0))}
          </p>
        </div>
      </div>

      {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {success && <div role="status" className="rounded-xl bg-teal-50 p-4 text-sm text-teal-700">{success}</div>}

      {creating && manager && (
        <form onSubmit={save} className={panel + " space-y-4"}>
          <h2 className="text-xl font-bold">{editing ? "Edit contract" : "Create procurement contract"}</h2>

          {!editing && (
            <label className="block space-y-2 text-sm font-medium">
              Completed pilot
              <select required className={field} value={form.pilotId}
                onChange={e => setForm({ ...form, pilotId: e.target.value })}>
                <option value="">Select eligible pilot</option>
                {pilots.map(p => (
                  <option key={p.id} value={p.id}>{p.code} - {p.title}</option>
                ))}
              </select>
              {!pilots.length && <p className="text-amber-600">No eligible pilots found.</p>}
            </label>
          )}

          <label className="block space-y-2 text-sm font-medium">
            Contract title
            <input required className={field} value={form.title}
              onChange={e => setForm({ ...form, title: e.target.value })} />
          </label>

          <label className="block space-y-2 text-sm font-medium">
            Scope and description
            <textarea required rows={4} className={field} value={form.description}
              onChange={e => setForm({ ...form, description: e.target.value })} />
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-2 text-sm font-medium">
              Procurement type
              <select className={field} value={form.type}
                onChange={e => setForm({ ...form, type: e.target.value })}>
                {types.map(t => <option key={t} value={t}>{label(t)}</option>)}
              </select>
            </label>

            <label className="block space-y-2 text-sm font-medium">
              Contract value (USD)
              <input required type="number" min="0" step="0.01" className={field}
                value={form.contractValue}
                onChange={e => setForm({ ...form, contractValue: e.target.value })} />
            </label>

            <label className="block space-y-2 text-sm font-medium">
              Start date
              <input required type="date" className={field} value={form.startDate}
                onChange={e => setForm({ ...form, startDate: e.target.value })} />
            </label>

            <label className="block space-y-2 text-sm font-medium">
              End date
              <input required type="date" className={field} value={form.endDate}
                onChange={e => setForm({ ...form, endDate: e.target.value })} />
            </label>
          </div>

          <label className="block space-y-2 text-sm font-medium">
            Terms and conditions
            <textarea rows={4} className={field} value={form.termsAndConditions}
              onChange={e => setForm({ ...form, termsAndConditions: e.target.value })} />
          </label>

          <div className="flex gap-3">
            <button disabled={busy || (!editing && !pilots.length)} className={primary}>
              {busy ? "Saving..." : editing ? "Save changes" : "Create draft"}
            </button>
            <button type="button" disabled={busy} className={secondary}
              onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </form>
      )}

      {selected && (
        <section className={panel + " space-y-5"}>
          <div className="flex flex-wrap justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-teal-600">{selected.contractNumber}</p>
              <h2 className="mt-2 text-2xl font-bold">{selected.title}</h2>
            </div>
            <button className={secondary} disabled={busy}
              onClick={() => setSelected(null)}>Close</button>
          </div>

          <p className="whitespace-pre-wrap text-sm text-slate-500">{selected.description}</p>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {[
              ["Status", label(selected.status)],
              ["Contract value", money(selected.contractValue)],
              ["Award type", label(selected.type)],
              ["Department", selected.department?.name || "Unavailable"],
              ["Startup", selected.startup?.name || "Unavailable"],
              ["Pilot", selected.pilot?.code || "Unavailable"],
              ["Start date", selected.startDate.slice(0, 10)],
              ["End date", selected.endDate.slice(0, 10)]
            ].map(([key, value]) => (
              <div key={key} className="rounded-xl bg-slate-50 p-4 dark:bg-slate-800">
                <p className="text-xs text-slate-500">{key}</p>
                <p className="mt-2 text-sm font-semibold">{value}</p>
              </div>
            ))}
          </div>

          <h3 className="font-semibold">Terms and conditions</h3>
          <p className="whitespace-pre-wrap text-sm text-slate-500">
            {selected.termsAndConditions || "No additional terms recorded."}
          </p>

          <div className="flex flex-wrap gap-2">
            {manager && ["DRAFT", "PENDING_APPROVAL"].includes(selected.status) && (
              <button disabled={busy} className={secondary}
                onClick={() => editContract(selected)}>Edit contract</button>
            )}

            {actions.map(status => (
              <button key={status} disabled={busy}
                className={status === "TERMINATED" ? secondary : primary}
                onClick={() => changeStatus(selected, status)}>
                {status === "CONTRACT_SIGNED" ? "Record acceptance" : label(status)}
              </button>
            ))}
          </div>

          <p className="text-xs text-slate-500">
            Academic demonstration only. Contract acceptance does not constitute a legal digital signature or payment.
          </p>
        </section>
      )}

      <section className={panel + " space-y-5"}>
        <h2 className="text-xl font-bold">Procurement contracts</h2>

        <div className="grid gap-3 sm:grid-cols-2">
          <input className={field} placeholder="Search contracts..."
            value={search} onChange={e => { setSearch(e.target.value); setPage(1); }} />

          <select className={field} value={filter}
            onChange={e => { setFilter(e.target.value); setPage(1); }}>
            <option value="">All statuses</option>
            {statuses.map(s => <option key={s} value={s}>{label(s)}</option>)}
          </select>
        </div>

        {loading ? (
          <p className="py-8 text-center text-slate-500">Loading contracts...</p>
        ) : contracts.length === 0 ? (
          <p className="py-8 text-center text-slate-500">No matching contracts found.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700">
                <tr>
                  {["Contract", "Startup", "Value", "Status", "Action"].map(h => (
                    <th key={h} className="p-3">{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {contracts.map(c => (
                  <tr key={c.id} className="border-b border-slate-100 dark:border-slate-800">
                    <td className="p-3">
                      <p className="font-semibold">{c.title}</p>
                      <p className="mt-1 text-xs text-slate-500">{c.contractNumber}</p>
                    </td>
                    <td className="p-3">{c.startup?.name || "-"}</td>
                    <td className="p-3 font-semibold">{money(c.contractValue)}</td>
                    <td className="p-3">
                      <span className="whitespace-nowrap rounded-lg bg-teal-50 px-2 py-1 text-xs font-semibold text-teal-700">
                        {label(c.status)}
                      </span>
                    </td>
                    <td className="p-3">
                      <button className="font-semibold text-teal-600" disabled={busy}
                        onClick={() => openDetails(c.id)}>View details</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <button className={secondary} disabled={page <= 1 || loading}
            onClick={() => setPage(p => p - 1)}>Previous</button>
          <span className="text-sm text-slate-500">Page {page} of {pages}</span>
          <button className={secondary} disabled={page >= pages || loading}
            onClick={() => setPage(p => p + 1)}>Next</button>
        </div>
      </section>
    </div>
  );
}
