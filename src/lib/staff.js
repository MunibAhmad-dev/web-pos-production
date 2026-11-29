// Who is working on this web POS — same idea as the desktop's staff sign-in. When the shop has staff
// accounts, everyone picks their name and enters their password; every sale, payment and change is then
// recorded under that person. Passwords are checked by the cloud (never in the browser).
import cloudApi from '../api/cloudClient';

const KEY = 'web_pos_user';          // this tab only — closing the browser asks again, like opening the desktop app
const EVENT = 'web-pos-user-changed';

export function getCurrentStaff() {
  try { return JSON.parse(sessionStorage.getItem(KEY) || 'null'); } catch { return null; }
}
export function setCurrentStaff(user) {
  try { user ? sessionStorage.setItem(KEY, JSON.stringify(user)) : sessionStorage.removeItem(KEY); } catch { /* ignore */ }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: user }));
}
export function onStaffChange(cb) {
  const h = (e) => cb(e.detail ?? getCurrentStaff());
  window.addEventListener(EVENT, h);
  return () => window.removeEventListener(EVENT, h);
}

let cache = null; let cacheAt = 0;
/** { owner: { name }, users: [{ id, full_name, username, role }] } — names and roles only. */
export async function fetchStaff({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cacheAt < 5 * 60_000) return cache;
  try {
    const { data } = await cloudApi.get('/instances/staff');
    if (data?.success) { cache = { owner: data.owner || { name: 'Owner' }, users: data.users || [] }; cacheAt = Date.now(); }
  } catch { /* older cloud or offline — no staff sign-in */ }
  return cache || { owner: { name: 'Owner' }, users: [] };
}

export async function staffLogin({ username, owner, password }) {
  try {
    const { data } = await cloudApi.post('/instances/staff-login', { username, owner: !!owner, password });
    if (data?.success && data.user) { setCurrentStaff(data.user); return { ok: true, user: data.user }; }
    return { ok: false, error: data?.error || 'Could not sign in' };
  } catch (e) {
    return { ok: false, error: e?.response?.data?.error || 'Could not sign in — check the internet connection' };
  }
}

export const canSeeDashboard = (u) => !u || u.role === 'owner' || u.role === 'manager';
