import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getSession, getSessionToken, isAuditorOrAdmin } from '@/lib/auth';
import { getAuditLogs } from '@/lib/api';
import AuditChainVerifier from '@/components/AuditChainVerifier';

export default async function AuditPage() {
  const session = await getSession();

  if (!session) {
    redirect('/login');
  }

  // Enforce AUDITOR / ADMIN access; render 403 message for other authenticated roles
  if (!isAuditorOrAdmin(session.role)) {
    return (
      <div className="max-w-2xl mx-auto mt-8 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm text-center space-y-4">
        <div className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
          403 &bull; Forbidden
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
          Access Denied
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          The Audit Console is restricted to <span className="font-semibold">AUDITOR</span> and{' '}
          <span className="font-semibold">ADMIN</span> roles. Your current role is{' '}
          <span className="font-mono font-semibold text-slate-900 dark:text-slate-200">
            {session.role}
          </span>
          .
        </p>
        <div className="pt-2 flex items-center justify-center gap-4 text-sm">
          <Link
            href="/dashboard"
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium transition-colors"
          >
            Return to Dashboard
          </Link>
          <Link
            href="/problems"
            className="px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium transition-colors"
          >
            Problem Marketplace
          </Link>
        </div>
      </div>
    );
  }

  const token = getSessionToken();
  if (!token) {
    redirect('/login');
  }

  const { logs, error } = await getAuditLogs(token, 50);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
          Audit Console
        </h1>
        <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
          Inspect recent immutable state-transition logs and verify SHA-256 hash chain continuity.
        </p>
      </div>

      {/* Verify Chain Panel */}
      <AuditChainVerifier />

      {/* Audit Logs Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">
            Recent Audit Logs
          </h2>
          {!error && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Showing {logs.length} most recent record{logs.length === 1 ? '' : 's'}
            </span>
          )}
        </div>

        {error ? (
          <div className="p-8 text-center space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              Unable to load audit logs
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {error}
            </p>
          </div>
        ) : logs.length === 0 ? (
          <div className="p-8 text-center space-y-2">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
              No audit records found
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No state transitions or governance events have been logged yet.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  <th className="py-3 px-4 whitespace-nowrap">Time</th>
                  <th className="py-3 px-4 whitespace-nowrap">Actor</th>
                  <th className="py-3 px-4 whitespace-nowrap">Action</th>
                  <th className="py-3 px-4 whitespace-nowrap">Entity</th>
                  <th className="py-3 px-4 whitespace-nowrap">Short Hash</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                {logs.map((log) => {
                  const formattedTime = new Date(log.createdAt).toLocaleString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                  });

                  const actorLabel = log.actor
                    ? `${log.actor.firstName} ${log.actor.lastName}`
                    : log.actorId
                    ? log.actorId.slice(0, 8) + '...'
                    : 'SYSTEM';

                  const shortHash = `${log.hash.slice(0, 12)}...`;

                  return (
                    <tr
                      key={log.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td
                        className="py-3 px-4 whitespace-nowrap text-slate-600 dark:text-slate-300"
                        title={log.createdAt}
                      >
                        {formattedTime}
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900 dark:text-slate-100">
                          {actorLabel}
                        </div>
                        {log.actor?.email && (
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {log.actor.email} &bull; {log.actor.role}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span className="inline-block font-mono text-[11px] font-semibold px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-900">
                          {log.action}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {log.entity}
                        </span>
                        <div
                          className="font-mono text-[11px] text-slate-500 dark:text-slate-400"
                          title={log.entityId}
                        >
                          {log.entityId.length > 16
                            ? `${log.entityId.slice(0, 16)}...`
                            : log.entityId}
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className="font-mono text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300"
                          title={log.hash}
                        >
                          {shortHash}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
