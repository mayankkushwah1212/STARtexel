'use client';

import { useState } from 'react';
import type { AuditVerificationResult } from '@/lib/api';

type VerifyUiState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'verified'; result: AuditVerificationResult }
  | { status: 'broken'; result: AuditVerificationResult }
  | { status: 'unavailable'; message: string; httpStatus?: number; result?: AuditVerificationResult };

export default function AuditChainVerifier() {
  const [state, setState] = useState<VerifyUiState>({ status: 'idle' });
  const [requeueLoading, setRequeueLoading] = useState(false);

  const handleVerify = async () => {
    setState({ status: 'loading' });

    try {
      const res = await fetch('/api/audit/verify', {
        method: 'GET',
        cache: 'no-store',
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        const errMsg =
          data?.message
            ? Array.isArray(data.message)
              ? data.message.join(', ')
              : String(data.message)
            : `Verification service returned HTTP ${res.status}.`;
        setState({
          status: 'unavailable',
          message: errMsg,
          httpStatus: res.status,
        });
        return;
      }

      if (!data || (typeof data.valid !== 'boolean' && data.valid !== null)) {
        setState({
          status: 'unavailable',
          message: 'Received an unexpected response from the verification endpoint.',
        });
        return;
      }

      if (data.status === 'INDETERMINATE' || data.valid === null) {
        setState({
          status: 'unavailable',
          message: data.message || "Couldn't verify external anchors.",
          result: data as AuditVerificationResult,
        });
        return;
      }

      if (data.valid === true) {
        setState({ status: 'verified', result: data as AuditVerificationResult });
      } else {
        setState({ status: 'broken', result: data as AuditVerificationResult });
      }
    } catch (err: any) {
      setState({
        status: 'unavailable',
        message: err?.message || 'Network failure while contacting the verification endpoint.',
      });
    }
  };

  const handleRequeue = async () => {
    setRequeueLoading(true);
    try {
      await fetch('/api/audit/requeue', {
        method: 'POST',
        cache: 'no-store',
      });
      await handleVerify();
    } finally {
      setRequeueLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <div>
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Cryptographic Chain Integrity
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            Recomputes every SHA-256 hash link and checks immutable external MinIO/S3 Object Lock anchors.
          </p>
        </div>

        <button
          type="button"
          onClick={handleVerify}
          disabled={state.status === 'loading' || requeueLoading}
          className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
        >
          {state.status === 'loading' ? 'Verifying...' : 'Verify chain'}
        </button>
      </div>

      {state.status === 'verified' && (
        <div
          role="status"
          className="p-5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" />
              <span className="font-bold text-sm">Chain valid</span>
            </div>
            <span className="text-xs font-mono text-emerald-700 dark:text-emerald-300">
              {state.result.totalRecords} record{state.result.totalRecords === 1 ? '' : 's'} verified
            </span>
          </div>
          <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-2">
            {state.result.message}
          </p>
          {state.result.latestHash && (
            <div className="mt-2 text-xs font-mono text-emerald-700 dark:text-emerald-300 break-all">
              Latest hash: {state.result.latestHash}
            </div>
          )}
        </div>
      )}

      {state.status === 'broken' && (
        <div
          role="alert"
          className="p-5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-900 dark:text-red-200 shadow-sm space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-red-500" />
              <span className="font-bold text-sm">Chain verification failed — broken link detected</span>
            </div>
            {(typeof state.result.brokenSeq === 'number' || typeof state.result.brokenAtIndex === 'number') && (
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-red-100 dark:bg-red-900/60 text-red-800 dark:text-red-200">
                {typeof state.result.brokenSeq === 'number'
                  ? `Seq #${state.result.brokenSeq}`
                  : `Index #${state.result.brokenAtIndex}`}
              </span>
            )}
          </div>

          <p className="text-xs text-red-800 dark:text-red-300">{state.result.message}</p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-red-200 dark:border-red-900/70 text-xs">
            {state.result.brokenRecordId && (
              <div>
                <span className="font-semibold block text-red-700 dark:text-red-300">First Broken Record ID</span>
                <span className="font-mono break-all">{state.result.brokenRecordId}</span>
              </div>
            )}
            {state.result.reason && (
              <div>
                <span className="font-semibold block text-red-700 dark:text-red-300">Failure Reason</span>
                <span className="font-mono">{state.result.reason}</span>
              </div>
            )}
            {state.result.tamperedRecord && (
              <>
                <div>
                  <span className="font-semibold block text-red-700 dark:text-red-300">Entity</span>
                  <span className="font-mono">
                    {state.result.tamperedRecord.entity} ({state.result.tamperedRecord.entityId})
                  </span>
                </div>
                <div>
                  <span className="font-semibold block text-red-700 dark:text-red-300">Action / Time</span>
                  <span className="font-mono">
                    {state.result.tamperedRecord.action} &bull;{' '}
                    {new Date(state.result.tamperedRecord.createdAt).toLocaleString()}
                  </span>
                </div>
              </>
            )}
            {state.result.expectedHash && (
              <div className="sm:col-span-2">
                <span className="font-semibold block text-red-700 dark:text-red-300">Expected Hash</span>
                <span className="font-mono break-all">{state.result.expectedHash}</span>
              </div>
            )}
            {state.result.actualHash && (
              <div className="sm:col-span-2">
                <span className="font-semibold block text-red-700 dark:text-red-300">Stored Hash</span>
                <span className="font-mono break-all">{state.result.actualHash}</span>
              </div>
            )}
            {state.result.expectedPrevHash && (
              <div className="sm:col-span-2">
                <span className="font-semibold block text-red-700 dark:text-red-300">Expected Previous Hash</span>
                <span className="font-mono break-all">{state.result.expectedPrevHash}</span>
              </div>
            )}
            {state.result.actualPrevHash && (
              <div className="sm:col-span-2">
                <span className="font-semibold block text-red-700 dark:text-red-300">Stored Previous Hash</span>
                <span className="font-mono break-all">{state.result.actualPrevHash}</span>
              </div>
            )}
          </div>
        </div>
      )}

      {state.status === 'unavailable' && (
        <div
          role="status"
          className="p-5 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-300 dark:border-slate-700 text-slate-800 dark:text-slate-200 shadow-sm space-y-2"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block w-2.5 h-2.5 rounded-full bg-slate-400" />
              <span className="font-bold text-sm">Couldn&apos;t verify</span>
            </div>
            {state.httpStatus ? (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                HTTP {state.httpStatus}
              </span>
            ) : state.result?.reason ? (
              <span className="text-xs font-mono text-slate-500 dark:text-slate-400">
                {state.result.reason}
              </span>
            ) : null}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {state.message}
          </p>
          {(state.result?.failedCount ?? 0) > 0 && (
            <div className="pt-2">
              <button
                type="button"
                onClick={handleRequeue}
                disabled={requeueLoading}
                className="px-3 py-1.5 rounded-md border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 transition-colors disabled:opacity-50"
              >
                {requeueLoading ? 'Requeuing...' : 'Requeue failed anchors'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
