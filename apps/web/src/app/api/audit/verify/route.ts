import { NextResponse } from 'next/server';
import { getSession, getSessionToken, isAuditorOrAdmin } from '@/lib/auth';

const API_URL = process.env.API_URL || 'http://localhost:4000';
const VERIFY_TIMEOUT_MS = 10000;

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json(
      { message: 'Authentication required.' },
      { status: 401 },
    );
  }

  if (!isAuditorOrAdmin(session.role)) {
    return NextResponse.json(
      { message: 'Forbidden: Only AUDITOR or ADMIN roles can verify the audit chain.' },
      { status: 403 },
    );
  }

  const token = getSessionToken();
  if (!token) {
    return NextResponse.json(
      { message: 'Authentication token missing.' },
      { status: 401 },
    );
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), VERIFY_TIMEOUT_MS);

  try {
    const apiRes = await fetch(`${API_URL}/audit/verify`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    let payload: unknown = null;
    try {
      payload = await apiRes.json();
    } catch {
      payload = null;
    }

    if (!apiRes.ok) {
      const errorBody =
        payload && typeof payload === 'object'
          ? payload
          : { message: `Audit verification failed with status ${apiRes.status}.` };
      return NextResponse.json(errorBody, { status: apiRes.status });
    }

    const validField = payload && typeof payload === 'object' ? (payload as { valid?: unknown }).valid : undefined;
    if (!payload || typeof payload !== 'object' || (typeof validField !== 'boolean' && validField !== null)) {
      return NextResponse.json(
        { message: 'Invalid response received from audit verification service.' },
        { status: 502 },
      );
    }

    return NextResponse.json(payload, { status: apiRes.status });
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return NextResponse.json(
        { message: 'Audit verification request timed out.' },
        { status: 504 },
      );
    }

    return NextResponse.json(
      { message: 'Failed to connect to audit verification service.' },
      { status: 502 },
    );
  } finally {
    clearTimeout(timeoutId);
  }
}
