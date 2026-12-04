import Link from 'next/link';
import { getSession } from '@/lib/auth';

export default async function DashboardPage() {
  const session = await getSession();

  return (
    <div className="space-y-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
        <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          Workspace Dashboard
        </h1>
        <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
          Welcome back, <span className="font-medium text-slate-700 dark:text-slate-200">{session?.email}</span>.
        </p>

        <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-3">
          <div className="text-sm">
            <span className="text-slate-500 dark:text-slate-400">Current Role: </span>
            <span className="font-semibold text-slate-900 dark:text-white">{session?.role}</span>
          </div>

          <Link
            href="/problems"
            className="inline-flex items-center text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            Explore Public Problem Challenges &rarr;
          </Link>
        </div>
      </div>
    </div>
  );
}
