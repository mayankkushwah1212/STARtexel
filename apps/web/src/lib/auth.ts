import { cookies } from 'next/headers';

const API_URL = process.env.API_URL || 'http://localhost:4000';
const AUTH_TIMEOUT_MS = 5000;

export const SESSION_COOKIE_NAME = 'startexel_session';

export interface VerifiedUserSession {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  role: 'ADMIN' | 'DEPT' | 'STARTUP' | 'EVALUATOR' | 'AUDITOR' | string;
  status: string;
  departmentId?: string | null;
  startupId?: string | null;
}

/**
 * Reads the raw JWT from the httpOnly session cookie.
 */
export function getSessionToken(): string | null {
  const cookieStore = cookies();
  const sessionCookie = cookieStore.get(SESSION_COOKIE_NAME);
  return sessionCookie?.value || null;
}

/**
 * Checks whether a role is allowed to access the Auditor console.
 */
export function isAuditorOrAdmin(role?: string | null): boolean {
  return role === 'AUDITOR' || role === 'ADMIN';
}

/**
 * Retrieves and cryptographically verifies the current user session via NestJS GET /auth/me.
 *
 * - Never trusts decoded JWT payload claims; takes identity and role strictly from /auth/me.
 * - Uses cache: 'no-store' so revoked or expired sessions are never served from cache.
 * - Fails closed (returns null) on any non-2xx response, network error, or timeout.
 */
export async function getSession(): Promise<VerifiedUserSession | null> {
  const token = getSessionToken();
  if (!token) {
    return null;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);

  try {
    const res = await fetch(`${API_URL}/auth/me`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      return null;
    }

    const user = await res.json();
    if (!user || typeof user.id !== 'string' || typeof user.email !== 'string' || typeof user.role !== 'string') {
      return null;
    }

    if (user.status && user.status !== 'ACTIVE') {
      return null;
    }

    return {
      id: user.id,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      role: user.role,
      status: user.status,
      departmentId: user.departmentId ?? null,
      startupId: user.startupId ?? null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timeoutId);
  }
}
