import Link from 'next/link';
import { getPublishedProblems } from '@/lib/api';
import { getSession } from '@/lib/auth';
import ProblemSearch from '@/components/ProblemSearch';

interface ProblemsPageProps {
  searchParams: {
    search?: string;
  };
}

const SEVERITY_COLORS: Record<string, string> = {
  CRITICAL: 'bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300 border-red-200 dark:border-red-900',
  HIGH: 'bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-300 border-orange-200 dark:border-orange-900',
  MEDIUM: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-900',
  LOW: 'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200 dark:border-slate-700',
};

export default async function ProblemsPage({ searchParams }: ProblemsPageProps) {
  const search = searchParams?.search || '';
  const problemsData = await getPublishedProblems(search);
  const session = await getSession();

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Top Navigation */}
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
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-10">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-8">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Public Sector Challenges
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-2xl">
              Browse published operational and technological challenges from government departments.
              Startups can review problem statements and submit innovative pilot proposals.
            </p>
          </div>

          <div className="w-full md:w-auto">
            <ProblemSearch initialSearch={search} />
          </div>
        </div>

        {search && (
          <div className="mb-6 text-sm text-slate-600 dark:text-slate-400">
            Showing results for <span className="font-semibold text-slate-900 dark:text-white">&ldquo;{search}&rdquo;</span> ({problemsData.total} found)
          </div>
        )}

        {/* Challenge Cards Grid */}
        {problemsData.items.length === 0 ? (
          <div className="text-center py-16 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 shadow-sm">
            <h3 className="text-lg font-semibold text-slate-900 dark:text-white">No problem challenges found</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto">
              {search
                ? `No published challenges match "${search}". Try searching with different keywords.`
                : 'There are currently no challenges in PUBLISHED status.'}
            </p>
            {search && (
              <Link
                href="/problems"
                className="mt-4 inline-block text-sm font-medium text-blue-600 dark:text-blue-400 hover:underline"
              >
                Clear Search Filter
              </Link>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {problemsData.items.map((problem) => {
              const severityClass =
                SEVERITY_COLORS[problem.severity] ||
                'bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-300 border-slate-200';

              const formattedBudget = problem.budget
                ? `$${Number(problem.budget).toLocaleString()}`
                : 'Undisclosed';

              const formattedDeadline = problem.deadline
                ? new Date(problem.deadline).toLocaleDateString('en-US', {
                    year: 'numeric',
                    month: 'short',
                    day: 'numeric',
                  })
                : 'Open Rolling';

              return (
                <div
                  key={problem.id}
                  className="flex flex-col justify-between bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 shadow-sm hover:shadow-md transition-shadow"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-3">
                      <span className="text-xs font-mono font-semibold px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                        {problem.code}
                      </span>
                      <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border ${severityClass}`}>
                        {problem.severity}
                      </span>
                    </div>

                    <h2 className="text-lg font-bold text-slate-900 dark:text-white line-clamp-2 mb-1">
                      {problem.title}
                    </h2>

                    {problem.department && (
                      <p className="text-xs font-medium text-blue-600 dark:text-blue-400 mb-3">
                        {problem.department.name}
                      </p>
                    )}

                    <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 mb-4 leading-relaxed">
                      {problem.description}
                    </p>

                    {/* Metadata tags */}
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      <span className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                        {problem.category}
                      </span>
                      {problem.tags &&
                        problem.tags.slice(0, 2).map((tag, idx) => (
                          <span
                            key={idx}
                            className="text-[11px] px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400"
                          >
                            #{tag}
                          </span>
                        ))}
                    </div>
                  </div>

                  <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                    <div>
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">Budget</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{formattedBudget}</div>
                    </div>
                    <div>
                      <div className="text-slate-400 text-[10px] uppercase font-semibold">Deadline</div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{formattedDeadline}</div>
                    </div>
                    <Link
                      href={`/problems/${problem.slug || problem.id}`}
                      className="px-3 py-1.5 rounded-lg bg-blue-50 hover:bg-blue-100 dark:bg-blue-950/60 dark:hover:bg-blue-900 text-blue-700 dark:text-blue-300 font-medium transition-colors"
                    >
                      View &rarr;
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
