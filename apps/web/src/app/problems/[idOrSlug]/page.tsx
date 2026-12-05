import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getProblemByIdOrSlug, getProblemSubmissionClosureReason } from '@/lib/api';
import { getSession } from '@/lib/auth';
import ProposalSubmissionPanel from '@/components/ProposalSubmissionPanel';

interface ProblemDetailPageProps {
  params: {
    idOrSlug: string;
  };
  searchParams?: {
    submit?: string;
  };
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border-red-200 dark:border-red-900',
  HIGH: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-200 dark:border-orange-900',
  MEDIUM: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-900',
  LOW: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

export default async function ProblemDetailPage({ params, searchParams }: ProblemDetailPageProps) {
  const problem = await getProblemByIdOrSlug(params.idOrSlug);

  if (!problem) {
    notFound();
  }

  const session = await getSession();
  const closureReason = getProblemSubmissionClosureReason(problem);
  const canStartupSubmit =
    session?.role === 'STARTUP' &&
    session?.status === 'ACTIVE' &&
    Boolean(session?.startupId) &&
    !closureReason;

  const severityClass =
    SEVERITY_COLORS[problem.severity] ||
    'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200';

  const formattedBudget = problem.budget
    ? `$${Number(problem.budget).toLocaleString()}`
    : 'Undisclosed';

  const formattedDeadline = problem.deadline
    ? new Date(problem.deadline).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })
    : 'Open Rolling Submission';

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Header */}
      <header className="border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 sticky top-0 z-30 shadow-sm">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <Link href="/problems" className="font-bold text-xl tracking-tight text-blue-600 dark:text-blue-400">
              Startexel
            </Link>
            <span className="text-xs px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 font-medium border border-blue-200 dark:border-blue-800">
              Public Marketplace
            </span>
          </div>

          <div>
            {session ? (
              <Link
                href="/dashboard"
                className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 transition-colors"
              >
                Dashboard ({session.role}) &rarr;
              </Link>
            ) : (
              <Link
                href="/login"
                className="text-xs font-semibold px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white transition-colors shadow-sm"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        {/* Navigation Breadcrumb */}
        <div className="mb-6">
          <Link
            href="/problems"
            className="inline-flex items-center text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
          >
            &larr; Back to all problem challenges
          </Link>
        </div>

        {/* Challenge Header Card */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm mb-8">
          <div className="flex flex-wrap items-center gap-2 mb-4">
            <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
              {problem.code}
            </span>
            <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
              {problem.status}
            </span>
            <span className={`text-xs font-semibold px-2.5 py-1 rounded-full border ${severityClass}`}>
              Severity: {problem.severity}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white mb-4">
            {problem.title}
          </h1>

          {problem.department && (
            <div className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
              <span className="font-semibold text-slate-900 dark:text-white">Issuing Department:</span>
              <span>{problem.department.name}</span>
              <span className="text-xs font-mono text-slate-400">({problem.department.code})</span>
              {problem.department.location && (
                <span className="text-xs text-slate-400">&bull; {problem.department.location}</span>
              )}
            </div>
          )}

          {/* Quick Metrics Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mt-8 pt-6 border-t border-slate-100 dark:border-slate-800 text-sm">
            <div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Category</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{problem.category}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Allocated Budget</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formattedBudget}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Submission Deadline</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">{formattedDeadline}</div>
            </div>
            <div>
              <div className="text-xs text-slate-400 uppercase font-semibold">Proposals Submitted</div>
              <div className="font-semibold text-slate-900 dark:text-slate-100 mt-0.5">
                {problem._count?.proposals ?? 0}
              </div>
            </div>
          </div>
        </div>

        {/* Detailed Description */}
        <div className="space-y-6">
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-3">Problem Statement & Context</h2>
            <div className="prose dark:prose-invert max-w-none text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
              {problem.description}
            </div>
          </section>

          {problem.eligibilityCriteria && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-3">Eligibility & Technical Criteria</h2>
              <div className="prose dark:prose-invert max-w-none text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {problem.eligibilityCriteria}
              </div>
            </section>
          )}

          {problem.expectedOutcomes && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
              <h2 className="text-lg font-bold text-slate-900 dark:text-white mb-3">Expected Outcomes & Pilot Deliverables</h2>
              <div className="prose dark:prose-invert max-w-none text-sm text-slate-700 dark:text-slate-300 whitespace-pre-line leading-relaxed">
                {problem.expectedOutcomes}
              </div>
            </section>
          )}

          {problem.tags && problem.tags.length > 0 && (
            <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm">
              <h3 className="text-xs uppercase font-semibold text-slate-400 mb-3">Relevant Tags</h3>
              <div className="flex flex-wrap gap-2">
                {problem.tags.map((tag, idx) => (
                  <span
                    key={idx}
                    className="text-xs px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            </section>
          )}

          {/* Role-aware Proposal Submission Area */}
          {!session ? (
            <div className="p-6 rounded-xl bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-900 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h4 className="text-sm font-bold text-blue-900 dark:text-blue-200">
                  Are you an innovative startup solving this challenge?
                </h4>
                <p className="text-xs text-blue-700 dark:text-blue-300 mt-0.5">
                  {closureReason
                    ? closureReason
                    : 'Sign in with an active STARTUP account to submit a proposal.'}
                </p>
              </div>
              {!closureReason && (
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/problems/${problem.slug || problem.id}?submit=1`)}`}
                  className="text-xs font-semibold px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white whitespace-nowrap shadow-sm transition-colors"
                >
                  Sign In to Submit Proposal &rarr;
                </Link>
              )}
            </div>
          ) : session.role !== 'STARTUP' ? (
            <div className="p-6 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                  Proposal Submission Restricted
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  Only <span className="font-semibold">STARTUP</span> accounts can submit proposals. You are signed in as{' '}
                  <span className="font-mono font-semibold">{session.role}</span>.
                </p>
              </div>
              <span className="text-xs font-mono font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                Role: {session.role}
              </span>
            </div>
          ) : closureReason ? (
            <div className="p-6 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                Submissions Closed
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
                {closureReason}
              </p>
            </div>
          ) : !canStartupSubmit ? (
            <div className="p-6 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900">
              <h4 className="text-sm font-bold text-amber-900 dark:text-amber-200">
                Startup Profile Required
              </h4>
              <p className="text-xs text-amber-800 dark:text-amber-300 mt-1">
                Your startup account must be ACTIVE and linked to a registered startup to submit proposals.
              </p>
            </div>
          ) : (
            <ProposalSubmissionPanel
              problemId={problem.id}
              problemCode={problem.code}
              problemTitle={problem.title}
              initialOpen={searchParams?.submit === '1'}
            />
          )}
        </div>
      </main>
    </div>
  );
}
