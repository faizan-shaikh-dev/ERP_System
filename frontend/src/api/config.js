function normalizeApiBaseUrl(rawValue) {
  const trimmed = String(rawValue ?? '').trim().replace(/\/+$/, '');
  if (!trimmed) {
    return '';
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`Invalid VITE_API_URL value: "${trimmed}". Expected an absolute http(s) URL.`);
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(`Invalid VITE_API_URL protocol: "${parsed.protocol}". Use http:// or https://.`);
  }

  if (import.meta.env.PROD && parsed.protocol !== 'https:') {
    console.warn(`VITE_API_URL is using non-HTTPS protocol in production: ${trimmed}`);
  }

  return trimmed;
}

// Blank in local dev so frontend/vite.config.js proxies /api -> http://127.0.0.1:5000.
// In Hostinger production builds, set VITE_API_URL=https://madhukaraqua.com.
export const API_BASE_URL = normalizeApiBaseUrl(import.meta.env.VITE_API_URL);

export function buildApiUrl(path) {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return API_BASE_URL ? `${API_BASE_URL}${normalizedPath}` : normalizedPath;
}
