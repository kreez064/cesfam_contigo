const TOKEN_KEY = 'cesfam_contigo_token';
const USER_KEY = 'cesfam_contigo_user';
const API_BASE = window.location.protocol === 'file:' ? 'http://10.0.2.2:3001' : '';

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function saveSession(token, user) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(USER_KEY);
}

export async function apiFetch(path, options = {}) {
  const token = getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    ...options,
    headers,
  });

  // Renovar token deslizante emitido por el servidor (expiración por inactividad 10 min)
  const refreshedToken = response.headers.get('X-Refreshed-Token');
  if (refreshedToken) {
    localStorage.setItem(TOKEN_KEY, refreshedToken);
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    if (response.status === 401 && token) {
      clearSession();
      window.dispatchEvent(new CustomEvent('cesfam:session-expired', { detail: data.error }));
    }
    const err = new Error(data.error || `Error HTTP ${response.status}`);
    err.status = response.status;
    err.payload = data;
    throw err;
  }

  return data;
}
