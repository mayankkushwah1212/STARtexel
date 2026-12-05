'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

interface CreatedProposalSummary {
  id: string;
  code: string;
  title: string;
  status: string;
  budget?: string | number;
  durationMonths?: number;
}

interface ProposalSubmissionPanelProps {
  problemId: string;
  problemCode: string;
  problemTitle: string;
  initialOpen?: boolean;
}

const CLIENT_TIMEOUT_MS = 12000;

export default function ProposalSubmissionPanel({
  problemId,
  problemCode,
  problemTitle,
  initialOpen = false,
}: ProposalSubmissionPanelProps) {
  const router = useRouter();
  const submittingRef = useRef(false);

  const [isOpen, setIsOpen] = useState(initialOpen);
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [technicalApproach, setTechnicalApproach] = useState('');
  const [budget, setBudget] = useState('');
  const [durationMonths, setDurationMonths] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [timeoutWarning, setTimeoutWarning] = useState<string | null>(null);
  const [submittedProposal, setSubmittedProposal] =
    useState<CreatedProposalSummary | null>(null);

  const validateClient = (): Record<string, string> => {
    const errors: Record<string, string> = {};
    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 3 || trimmedTitle.length > 255) {
      errors.title = 'Title must be between 3 and 255 characters.';
    }

    const trimmedSummary = summary.trim();
    if (trimmedSummary.length < 10) {
      errors.summary = 'Executive summary must be at least 10 characters.';
    }

    const trimmedApproach = technicalApproach.trim();
    if (trimmedApproach.length < 10) {
      errors.technicalApproach =
        'Technical approach must be at least 10 characters.';
    }

    const parsedBudget = Number(budget);
    if (
      budget.trim() === '' ||
      !Number.isFinite(parsedBudget) ||
      parsedBudget < 0
    ) {
      errors.budget = 'Budget must be a valid non-negative number.';
    }

    const parsedDuration = Number(durationMonths);
    if (
      durationMonths.trim() === '' ||
      !Number.isInteger(parsedDuration) ||
      parsedDuration < 1 ||
      parsedDuration > 120
    ) {
      errors.durationMonths =
        'Duration must be a whole number between 1 and 120 months.';
    }

    return errors;
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    // Synchronous ref lock prevents rapid double-clicks / double-Enter within one render frame
    if (submittingRef.current || submittedProposal) {
      return;
    }

    setErrorMessage(null);
    setTimeoutWarning(null);

    const clientErrors = validateClient();
    if (Object.keys(clientErrors).length > 0) {
      setFieldErrors(clientErrors);
      setErrorMessage('Please fix the highlighted validation errors.');
      return;
    }

    setFieldErrors({});
    submittingRef.current = true;
    setSubmitting(true);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

    try {
      const res = await fetch('/api/proposals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          problemId,
          title: title.trim(),
          summary: summary.trim(),
          technicalApproach: technicalApproach.trim(),
          budget: Number(budget),
          durationMonths: Number(durationMonths),
        }),
        signal: controller.signal,
      });

      let data: any = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (res.status === 504 || data?.uncertainOutcome) {
        setTimeoutWarning(
          data?.message ||
            'The submission request timed out. Your proposal may have been submitted—please check before retrying.',
        );
        return;
      }

      if (res.status >= 500) {
        setErrorMessage(
          'Something went wrong while submitting your proposal. Please try again later.',
        );
        return;
      }

      if (!res.ok) {
        if (data?.fieldErrors && typeof data.fieldErrors === 'object') {
          setFieldErrors(data.fieldErrors);
        }
        setErrorMessage(
          data?.message || 'Unable to submit proposal. Please review your input.',
        );
        return;
      }

      const created = data?.proposal;
      setSubmittedProposal({
        id: created?.id || '',
        code: created?.code || 'SUBMITTED',
        title: created?.title || title.trim(),
        status: created?.status || 'SUBMITTED',
        budget: created?.budget ?? Number(budget),
        durationMonths: created?.durationMonths ?? Number(durationMonths),
      });
      router.refresh();
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setTimeoutWarning(
          'The submission request timed out. Your proposal may have been submitted—please check before retrying.',
        );
      } else {
        setErrorMessage(
          'Network failure while submitting your proposal. Please try again.',
        );
      }
    } finally {
      clearTimeout(timer);
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  if (submittedProposal) {
    return (
      <section
        role="status"
        className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-xl p-8 shadow-sm space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="inline-block w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <h3 className="text-base font-bold text-emerald-900 dark:text-emerald-200">
              Proposal Submitted Successfully
            </h3>
          </div>
          <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-800 dark:text-emerald-200">
            {submittedProposal.code} &bull; {submittedProposal.status}
          </span>
        </div>

        <p className="text-sm text-emerald-800 dark:text-emerald-300">
          Your proposal <span className="font-semibold">&ldquo;{submittedProposal.title}&rdquo;</span> has been recorded for challenge{' '}
          <span className="font-mono font-semibold">{problemCode}</span> and logged in the immutable audit trail.
        </p>

        <div className="text-xs text-emerald-700 dark:text-emerald-400 flex flex-wrap gap-4 pt-1">
          {submittedProposal.budget !== undefined && (
            <span>Requested Budget: ${Number(submittedProposal.budget).toLocaleString()}</span>
          )}
          {submittedProposal.durationMonths !== undefined && (
            <span>Duration: {submittedProposal.durationMonths} months</span>
          )}
        </div>
      </section>
    );
  }

  return (
    <section
      id="submit-proposal"
      className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-sm space-y-6"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Submit a Startup Proposal
          </h3>
          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">
            Propose your solution for <span className="font-medium text-slate-900 dark:text-slate-200">{problemTitle}</span> ({problemCode}).
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          disabled={submitting}
          className="px-4 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-xs sm:text-sm transition-colors shadow-sm whitespace-nowrap disabled:opacity-50"
        >
          {isOpen ? 'Hide Form' : 'Submit Proposal'}
        </button>
      </div>

      {isOpen && (
        <form onSubmit={handleSubmit} noValidate className="space-y-5 pt-5 border-t border-slate-100 dark:border-slate-800">
          {timeoutWarning && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 text-sm text-amber-900 dark:text-amber-200 space-y-2"
            >
              <p className="font-semibold">Submission Status Uncertain (Timed Out)</p>
              <p className="text-xs">{timeoutWarning}</p>
            </div>
          )}

          {errorMessage && (
            <div
              role="alert"
              className="p-4 rounded-lg bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-sm text-red-700 dark:text-red-300"
            >
              {errorMessage}
            </div>
          )}

          <div>
            <label
              htmlFor="proposal-title"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Proposal Title <span className="text-red-500">*</span>
            </label>
            <input
              id="proposal-title"
              name="title"
              type="text"
              required
              minLength={3}
              maxLength={255}
              disabled={submitting}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. AeroTraffic AI Adaptive Signal Platform"
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:opacity-60"
            />
            {fieldErrors.title && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.title}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="proposal-summary"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Executive Summary <span className="text-red-500">*</span>
            </label>
            <textarea
              id="proposal-summary"
              name="summary"
              required
              minLength={10}
              rows={3}
              disabled={submitting}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Summarize your proposed innovation and how it solves this challenge (min 10 characters)..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:opacity-60"
            />
            {fieldErrors.summary && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.summary}</p>
            )}
          </div>

          <div>
            <label
              htmlFor="proposal-technical-approach"
              className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              Technical Approach <span className="text-red-500">*</span>
            </label>
            <textarea
              id="proposal-technical-approach"
              name="technicalApproach"
              required
              minLength={10}
              rows={4}
              disabled={submitting}
              value={technicalApproach}
              onChange={(e) => setTechnicalApproach(e.target.value)}
              placeholder="Describe the architecture, stack, deployment plan, and pilot execution approach (min 10 characters)..."
              className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:opacity-60"
            />
            {fieldErrors.technicalApproach && (
              <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.technicalApproach}</p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="proposal-budget"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Requested Budget (USD) <span className="text-red-500">*</span>
              </label>
              <input
                id="proposal-budget"
                name="budget"
                type="number"
                required
                min={0}
                step="0.01"
                disabled={submitting}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                placeholder="e.g. 135000"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:opacity-60"
              />
              {fieldErrors.budget && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.budget}</p>
              )}
            </div>

            <div>
              <label
                htmlFor="proposal-duration"
                className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Duration (Months, 1–120) <span className="text-red-500">*</span>
              </label>
              <input
                id="proposal-duration"
                name="durationMonths"
                type="number"
                required
                min={1}
                max={120}
                step={1}
                disabled={submitting}
                value={durationMonths}
                onChange={(e) => setDurationMonths(e.target.value)}
                placeholder="e.g. 6"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm disabled:opacity-60"
              />
              {fieldErrors.durationMonths && (
                <p className="mt-1 text-xs text-red-600 dark:text-red-400">{fieldErrors.durationMonths}</p>
              )}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              disabled={submitting}
              className="px-4 py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium text-sm transition-colors disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-medium text-sm transition-colors shadow-sm disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {submitting ? 'Submitting...' : 'Submit Proposal'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
