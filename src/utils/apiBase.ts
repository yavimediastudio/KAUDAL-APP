/**
 * Resolves the API base URL for client fetch calls.
 *
 * - On standard web deployments (Vercel / local dev), leave `VITE_API_BASE_URL`
 *   unset so requests use same-origin relative `/api/*` paths.
 * - On native mobile wrappers (Capacitor iOS / Android), set
 *   `VITE_API_BASE_URL=https://kaudalapp.vercel.app` at build time so all
 *   API requests target the production backend over HTTPS.
 */
function normalizeApiBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return '';
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

const RESOLVED_API_BASE_URL = normalizeApiBaseUrl(
  import.meta.env.VITE_API_BASE_URL,
);

export function getApiBaseUrl(): string {
  return RESOLVED_API_BASE_URL;
}

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return RESOLVED_API_BASE_URL
    ? `${RESOLVED_API_BASE_URL}${normalizedPath}`
    : normalizedPath;
}
