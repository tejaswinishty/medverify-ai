const TOKEN_KEY = 'medverify_officer_token';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function request(url, options = {}) {
  const token = getStoredToken();
  const headers = new Headers(options.headers || {});
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!(options.body instanceof FormData) && options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(url, { ...options, headers });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data;
}

export const api = {
  login: (email, password) =>
    request('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => request('/api/auth/me'),
  dashboard: () => request('/api/dashboard'),
  dataset: (params = {}) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.status) qs.set('status', params.status);
    const q = qs.toString();
    return request(`/api/dataset${q ? `?${q}` : ''}`);
  },
  cases: () => request('/api/cases'),
  updateCase: (caseId, payload) =>
    request(`/api/cases/${encodeURIComponent(caseId)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  scanPixelDiff: (formData) =>
    request('/api/scan/pixel-diff', {
      method: 'POST',
      body: formData,
    }),
  scanSingle: (formData) =>
    request('/api/scan/single', {
      method: 'POST',
      body: formData,
    }),
};
