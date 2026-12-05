import type { NextRequest } from 'next/server';

/**
 * Allows only safe, single-slash local redirect paths (e.g. "/problems/123?submit=1").
 * Rejects external URLs, protocol-relative "//host", backslashes, and control chars.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  fallback = '/dashboard',
): string {
  if (!raw || typeof raw !== 'string') {
    return fallback;
  }

  const trimmed = raw.trim();
  if (!trimmed.startsWith('/') || trimmed.startsWith('//')) {
    return fallback;
  }

  if (trimmed.includes('\\') || /[\u0000-\u001F\u007F]/.test(trimmed)) {
    return fallback;
  }

  try {
    const parsed = new URL(trimmed, 'http://localhost');
    if (parsed.origin !== 'http://localhost') {
      return fallback;
    }
    if (!parsed.pathname.startsWith('/') || parsed.pathname.startsWith('//')) {
      return fallback;
    }
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}

/**
 * Validates same-origin CSRF defenses (Sec-Fetch-Site + Origin/Referer)
 * for cookie-authenticated mutating requests.
 */
export function verifySameOriginCsrf(
  request: NextRequest,
): { ok: true } | { ok: false; reason: string } {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return { ok: false, reason: 'Cross-site request blocked by Fetch Metadata policy.' };
  }

  const allowedOrigins = new Set<string>();
  allowedOrigins.add(request.nextUrl.origin);

  const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
  const proto =
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim() ||
    request.nextUrl.protocol.replace(':', '');
  if (host) {
    allowedOrigins.add(`${proto}://${host}`);
  }

  const configuredWebUrl = process.env.WEB_URL;
  if (configuredWebUrl) {
    try {
      allowedOrigins.add(new URL(configuredWebUrl).origin);
    } catch {
      // Ignore malformed env URL
    }
  }

  const originHeader = request.headers.get('origin');
  if (originHeader !== null) {
    if (originHeader === 'null' || !allowedOrigins.has(originHeader)) {
      return { ok: false, reason: 'Cross-origin request rejected.' };
    }
    return { ok: true };
  }

  const refererHeader = request.headers.get('referer');
  if (refererHeader) {
    try {
      const refOrigin = new URL(refererHeader).origin;
      if (!allowedOrigins.has(refOrigin)) {
        return { ok: false, reason: 'Cross-origin referer rejected.' };
      }
    } catch {
      return { ok: false, reason: 'Invalid referer header.' };
    }
  }

  return { ok: true };
}
