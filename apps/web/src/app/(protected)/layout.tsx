import { redirect } from 'next/navigation';
import Link from 'next/link';
import { getSession, isAuditorOrAdmin } from '@/lib/auth';
import LogoutButton from '@/components/LogoutButton';

// Role badge color mapping for clean visual feedback
const ROLE_BADGE_STYLES: Record<string, string> = {
  ADMIN: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-850',
  DEPT: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-850',
  STARTUP: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-850',
  EVALUATOR: 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300 border-amber-200 dark:border-amber-850',
  AUDITOR: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

export default async function ProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  // Redirect to /login if unauthenticated, invalid signature, or session expired
  if (!session) {
    redirect('/login');
  }

  const canAudit = isAuditorOrAdmin(session.role);

  const roleStyle =
    ROLE_BADGE_STYLES[session.role] ||
    'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-40 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-6">
            <Link href="/dashboard" className="font-bold text-lg tracking-tight text-blue-600 dark:text-blue-400">
              Startexel
            </Link>
            <nav className="hidden sm:flex space-x-4">
              <Link
                href="/dashboard"
                className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                Dashboard
              </Link>
              <Link
                href="/problems"
                className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
              >
                Problem Marketplace
              </Link>
              {canAudit && (
                <Link
                  href="/audit"
                  className="text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                >
                  Audit Console
                </Link>
              )}
            </nav>
          </div>

          <div className="flex items-center space-x-4">
            <span
              className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${roleStyle}`}
              title={`Authenticated role: ${session.role}`}
            >
              Role: {session.role}
            </span>
            <span className="hidden md:inline-block text-xs text-slate-500 dark:text-slate-400">
              {session.email}
            </span>
            <LogoutButton />
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>
    </div>
  );
}
