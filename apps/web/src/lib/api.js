const API = import.meta.env.VITE_API_URL || 'http://localhost:4000/api/v1';
let accessToken = null;
export const setAccessToken = (token) => { accessToken = token; };
export async function getApiHealth() {
  const response = await fetch(`${API.replace(/\/api\/v1\/?$/, '')}/health`);
  return response.json();
}
export async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    credentials: 'include',
    headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}), ...options.headers }
  });
  if (response.status === 204) return null;
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error?.message || 'Request failed');
  return payload;
}
