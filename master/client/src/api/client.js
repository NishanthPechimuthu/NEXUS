const API_BASE = import.meta.env.VITE_API_BASE_URL || '';

function readCookie(name) {
  const match = document.cookie.match(new RegExp(`(?:^|; )${name}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : '';
}

let activeOrgId = null;
let cachedCsrfToken = '';

export function setActiveOrganizationHeader(orgId) {
  activeOrgId = orgId || null;
}

export function setCsrfToken(token) {
  if (token) cachedCsrfToken = token;
}

export async function apiFetch(path, options = {}, _retry = false) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    Accept: 'application/json',
    ...(options.headers || {}),
  };

  if (options.body && typeof options.body !== 'string') {
    headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(options.body);
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = readCookie('nexus_csrf') || cachedCsrfToken;
    if (csrf) headers['X-CSRF-Token'] = csrf;
  }

  if (activeOrgId) {
    headers['X-Organization-Id'] = activeOrgId;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && !_retry && !path.startsWith('/api/auth/')) {
    const refreshRes = await fetch(`${API_BASE}/api/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
    });
    if (refreshRes.ok) {
      try {
        const refreshJson = await refreshRes.clone().json();
        if (refreshJson?.csrfToken) cachedCsrfToken = refreshJson.csrfToken;
      } catch {
        // ignore parse errors
      }
      return apiFetch(path, options, true);
    }
  }

  const text = await res.text();
  let json = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { raw: text };
  }

  if (json?.csrfToken) {
    cachedCsrfToken = json.csrfToken;
  }

  if (!res.ok) {
    const err = new Error(json?.error?.message || `Request failed (${res.status})`);
    err.status = res.status;
    err.code = json?.error?.code;
    err.details = json?.error?.details;
    throw err;
  }

  return json;
}
