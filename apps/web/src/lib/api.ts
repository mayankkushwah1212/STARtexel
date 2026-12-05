// Server-only API base URL env var (never exposed to client browser)
const API_URL = process.env.API_URL || 'http://localhost:4000';

export interface DepartmentInfo {
  id: string;
  name: string;
  code: string;
  location?: string | null;
}

export interface ProblemItem {
  id: string;
  code: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
  status: string;
  budget?: string | number | null;
  deadline?: string | null;
  eligibilityCriteria?: string | null;
  expectedOutcomes?: string | null;
  tags?: string[];
  department?: DepartmentInfo;
  createdAt: string;
  _count?: {
    proposals?: number;
  };
}

export interface ProblemListResponse {
  items: ProblemItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface AuditActorInfo {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
}

export interface AuditLogItem {
  id: string;
  actorId: string | null;
  action: string;
  entity: string;
  entityId: string;
  payload: Record<string, unknown>;
  prevHash: string;
  hash: string;
  createdAt: string;
  actor?: AuditActorInfo | null;
}

export interface AuditLogsFetchResult {
  logs: AuditLogItem[];
  error: string | null;
}

/**
 * Matches apps/api/src/proposals/proposals.service.ts acceptance rules:
 * rejects DRAFT, RESOLVED, CLOSED, or expired deadline.
 */
export const NON_ACCEPTING_PROBLEM_STATUSES = ['DRAFT', 'RESOLVED', 'CLOSED'] as const;

export function getProblemSubmissionClosureReason(problem: Pick<ProblemItem, 'status' | 'deadline'>): string | null {
  if ((NON_ACCEPTING_PROBLEM_STATUSES as readonly string[]).includes(problem.status)) {
    return `This challenge is currently '${problem.status}' and is not accepting proposals.`;
  }
  if (problem.deadline && new Date() > new Date(problem.deadline)) {
    return 'The proposal submission deadline for this challenge has passed.';
  }
  return null;
}

export interface AuditVerificationResult {
  valid: boolean | null;
  status?: 'VERIFIED' | 'TAMPERED' | 'INDETERMINATE' | string;
  totalRecords: number;
  message: string;
  genesisHash?: string;
  latestHash?: string;
  anchoredCount?: number;
  pendingCount?: number;
  failedCount?: number;
  conflictCount?: number;
  retentionDays?: number;
  lockMode?: string;
  brokenAtIndex?: number;
  brokenRecordId?: string;
  brokenSeq?: number;
  reason?: string;
  expectedPrevHash?: string;
  actualPrevHash?: string;
  expectedHash?: string;
  actualHash?: string;
  tamperedRecord?: {
    id: string;
    seq?: number;
    action: string;
    entity: string;
    entityId: string;
    createdAt: string;
  };
}

/**
 * Fetches published problems with optional title/text search.
 * Only executed server-side; accesses API_URL env var securely.
 */
export async function getPublishedProblems(search?: string): Promise<ProblemListResponse> {
  const params = new URLSearchParams();
  params.set('status', 'PUBLISHED');
  if (search && search.trim()) {
    params.set('search', search.trim());
  }

  try {
    const res = await fetch(`${API_URL}/problems?${params.toString()}`, {
      cache: 'no-store',
    });

    if (!res.ok) {
      console.error(`[API] Failed to fetch problems: ${res.status} ${res.statusText}`);
      return { items: [], total: 0, page: 1, limit: 10, totalPages: 0 };
    }

    return await res.json();
  } catch (error) {
    console.error('[API] Error calling GET /problems:', error);
    return { items: [], total: 0, page: 1, limit: 10, totalPages: 0 };
  }
}

/**
 * Fetches single problem challenge details by UUID or URL slug.
 */
export async function getProblemByIdOrSlug(idOrSlug: string): Promise<ProblemItem | null> {
  try {
    const res = await fetch(`${API_URL}/problems/${encodeURIComponent(idOrSlug)}`, {
      cache: 'no-store',
    });

    if (res.status === 404) {
      return null;
    }

    if (!res.ok) {
      console.error(`[API] Failed to fetch problem '${idOrSlug}': ${res.status}`);
      return null;
    }

    return await res.json();
  } catch (error) {
    console.error(`[API] Error calling GET /problems/${idOrSlug}:`, error);
    return null;
  }
}

/**
 * Fetches recent audit logs from GET /audit/logs on the server.
 * Distinguishes between backend/network errors and genuinely empty logs.
 */
export async function getAuditLogs(token: string, limit = 50): Promise<AuditLogsFetchResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const res = await fetch(`${API_URL}/audit/logs?limit=${encodeURIComponent(String(limit))}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (!res.ok) {
      let errMsg = `Failed to load audit logs (HTTP ${res.status}).`;
      try {
        const errBody = await res.json();
        if (errBody?.message) {
          errMsg = Array.isArray(errBody.message) ? errBody.message.join(', ') : String(errBody.message);
        }
      } catch {
        // Ignore JSON parse failure on error body
      }
      return { logs: [], error: errMsg };
    }

    const data = await res.json();
    if (!Array.isArray(data)) {
      return { logs: [], error: 'Unexpected response format returned by the audit logs endpoint.' };
    }

    return { logs: data as AuditLogItem[], error: null };
  } catch (error: any) {
    if (error?.name === 'AbortError') {
      return { logs: [], error: 'Timed out while loading audit logs from the API.' };
    }
    return { logs: [], error: 'Unable to connect to the audit logs service.' };
  } finally {
    clearTimeout(timeoutId);
  }
}
