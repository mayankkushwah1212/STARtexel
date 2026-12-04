'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';

export default function ProblemSearch({ initialSearch = '' }: { initialSearch?: string }) {
  const router = useRouter();
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [isPending, startTransition] = useTransition();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    startTransition(() => {
      const trimmed = searchTerm.trim();
      if (trimmed) {
        router.push(`/problems?search=${encodeURIComponent(trimmed)}`);
      } else {
        router.push('/problems');
      }
    });
  };

  const handleClear = () => {
    setSearchTerm('');
    startTransition(() => {
      router.push('/problems');
    });
  };

  return (
    <form onSubmit={handleSearch} className="flex items-center gap-2 max-w-xl w-full">
      <div className="relative flex-1">
        <input
          type="text"
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          placeholder="Search published problems by title or keywords..."
          className="w-full px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm shadow-sm"
        />
        {searchTerm && (
          <button
            type="button"
            onClick={handleClear}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 text-xs font-medium"
          >
            Clear
          </button>
        )}
      </div>
      <button
        type="submit"
        disabled={isPending}
        className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm transition-colors shadow-sm disabled:opacity-50"
      >
        {isPending ? 'Searching...' : 'Search'}
      </button>
    </form>
  );
}
