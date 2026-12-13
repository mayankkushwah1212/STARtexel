import { proposalRequest } from "@/lib/proposal-api";
import { NextRequest, NextResponse } from 'next/server';
import { getSession, getSessionToken } from '@/lib/auth';
import { verifySameOriginCsrf } from '@/lib/security';

const API_URL = process.env.API_URL || 'http://localhost:4000';
const SUBMIT_TIMEOUT_MS = 10000;
const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface CreateProposalPayload {
  problemId: string;
  title: string;
  summary: string;
  technicalApproach: string;
  budget: number;
  durationMonths: number;
}

export async function POST(request: NextRequest) {
  const csrfCheck = verifySameOriginCsrf(request);
  if (!csrfCheck.ok) {
    return NextResponse.json(
      { message: csrfCheck.reason },
      { status: 403 },
    );
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { message: 'Authentication required. Please sign in to submit a proposal.' },
      { status: 401 },
    );
  }

  if (session.role !== 'STARTUP') {
    return NextResponse.json(
      { message: 'Forbidden: Only STARTUP accounts may submit proposals.' },
      { status: 403 },
    );
  }

  if (session.status !== 'ACTIVE') {
    return NextResponse.json(
      { message: 'Forbidden: Only ACTIVE startup accounts may submit proposals.' },
      { status: 403 },
    );
  }

  if (!session.startupId) {
    return NextResponse.json(
      { message: 'Your account is not associated with a registered startup.' },
      { status: 400 },
    );
  }

  const token = getSessionToken();
  if (!token) {
    return NextResponse.json(
      { message: 'Authentication token missing.' },
      { status: 401 },
    );
  }

  let rawBody: any;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { message: 'Invalid JSON request body.' },
      { status: 400 },
    );
  }

  const fieldErrors: Record<string, string> = {};

  const problemId = typeof rawBody?.problemId === 'string' ? rawBody.problemId.trim() : '';
  if (!UUID_REGEX.test(problemId)) {
    fieldErrors.problemId = 'A valid challenge ID is required.';
  }

  const title = typeof rawBody?.title === 'string' ? rawBody.title.trim() : '';
  if (title.length < 3 || title.length > 255) {
    fieldErrors.title = 'Title must be between 3 and 255 characters.';
  }

  const summary = typeof rawBody?.summary === 'string' ? rawBody.summary.trim() : '';
  if (summary.length < 10) {
    fieldErrors.summary = 'Executive summary must be at least 10 characters.';
  }

  const technicalApproach =
    typeof rawBody?.technicalApproach === 'string'
      ? rawBody.technicalApproach.trim()
      : '';
  if (technicalApproach.length < 10) {
    fieldErrors.technicalApproach =
      'Technical approach must be at least 10 characters.';
  }

  const budget = Number(rawBody?.budget);
  if (rawBody?.budget === '' || rawBody?.budget === null || rawBody?.budget === undefined || !Number.isFinite(budget) || budget < 0) {
    fieldErrors.budget = 'Budget must be a valid non-negative number.';
  }

  const durationMonths = Number(rawBody?.durationMonths);
  if (
    rawBody?.durationMonths === '' ||
    rawBody?.durationMonths === null ||
    rawBody?.durationMonths === undefined ||
    !Number.isInteger(durationMonths) ||
    durationMonths < 1 ||
    durationMonths > 120
  ) {
    fieldErrors.durationMonths =
      'Duration must be a whole number between 1 and 120 months.';
  }

  if (Object.keys(fieldErrors).length > 0) {
    return NextResponse.json(
      {
        message: 'Please correct the highlighted validation errors.',
        fieldErrors,
      },
      { status: 400 },
    );
  }

  // Whitelist strictly CreateProposalDto-supported fields
  const sanitizedPayload: CreateProposalPayload = {
    problemId,
    title,
    summary,
    technicalApproach,
    budget,
    durationMonths,
  };

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), SUBMIT_TIMEOUT_MS);

  try {
    const apiRes = await fetch(`${API_URL}/proposals`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(sanitizedPayload),
      cache: 'no-store',
      signal: controller.signal,
    });

    if (apiRes.status >= 500) {
      // Never leak upstream 5xx internal error details to clients
      console.error(`[API /api/proposals] Upstream 5xx error: HTTP ${apiRes.status}`);
      return NextResponse.json(
        {
          message:
            'Something went wrong while submitting your proposal. Please try again later.',
        },
        { status: apiRes.status },
      );
    }

    let data: any = null;
    try {
      data = await apiRes.json();
    } catch {
      data = null;
    }

    if (!apiRes.ok) {
      const msg = data?.message
        ? Array.isArray(data.message)
          ? data.message.join(' ')
          : String(data.message)
        : 'Unable to submit proposal. Please check your inputs.';
      return NextResponse.json({ message: msg }, { status: apiRes.status });
    }

    return NextResponse.json({ proposal: data }, { status: 201 });
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return NextResponse.json(
        {
          message:
            'The submission request timed out. Your proposal may have been submitted—please check before retrying.',
          uncertainOutcome: true,
        },
        { status: 504 },
      );
    }

    console.error('[API /api/proposals] Upstream network error:', error?.message);
    return NextResponse.json(
      {
        message:
          'Something went wrong while submitting your proposal. Please try again later.',
      },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function GET(request: NextRequest) {
  const query = new URLSearchParams();
  const params = request.nextUrl.searchParams;

  const statuses = [
    "DRAFT", "SUBMITTED", "UNDER_REVIEW", "SHORTLISTED",
    "ACCEPTED", "REJECTED", "WITHDRAWN"
  ];

  const status = params.get("status");

  if (status && !statuses.includes(status)) {
    return NextResponse.json(
      { message: "Invalid status filter." },
      { status: 400 }
    );
  }

  if (status) query.set("status", status);

  for (const key of ["page", "limit"]) {
    const value = params.get(key);

    if (value !== null) {
      const number = Number(value);

      if (!Number.isSafeInteger(number) || number < 1 ||
          (key === "limit" && number > 100)) {
        return NextResponse.json(
          { message: "Invalid pagination." },
          { status: 400 }
        );
      }

      query.set(key, String(number));
    }
  }

  return proposalRequest("/proposals?" + query.toString());
}
