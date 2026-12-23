import { useState } from 'react';

export const WHATSAPP_NUMBER = '923298748232';
export const waLink = (msg) => `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(msg)}`;

/** Same checks the server applies, so mistakes show before submitting. */
export const isValidMobile = (m) => /^\d{10,15}$/.test(String(m || '').replace(/[\s\-+()]/g, ''));

const COMMON = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'qwertyui', 'qwerty123', 'qwertyuiop', 'asdfghjkl',
  'abcd1234', 'abc12345', 'a1234567', '1q2w3e4r', 'iloveyou', 'pakistan', 'pakistan1', 'pakistan123', 'pakistan786',
  'admin123', 'admin1234', 'welcome1', 'welcome123', 'bismillah', 'bismillah786', 'allah786', 'khan1234', 'ahmed123', 'osatech1', 'osatech123',
]);

/** What is wrong with a new password, or ''. The server applies the same rules (lib/shopAuth.ts). */
export function passwordProblem(password, mobile = '') {
  const low = String(password || '').trim().toLowerCase();
  if (low.length < 8) return 'Use at least 8 characters.';
  const phone = String(mobile).replace(/\D/g, '').slice(-10);
  if (phone.length === 10 && low.replace(/\D/g, '').includes(phone)) return 'Don’t use your mobile number as the password.';
  if (/^(.)\1+$/.test(low) || '01234567890123456789'.includes(low) || '98765432109876543210'.includes(low) || COMMON.has(low)) return 'That password is too easy to guess. Choose another one.';
  return '';
}

/** Friendly message for any auth error, including the new rate limit (429). */
export function authErrorMessage(err, fallback) {
  const status = err?.response?.status;
  const server = err?.response?.data?.error;
  if (status === 429) return server || 'Too many attempts. Please wait a while and try again.';
  if (!err?.response && err?.message === 'Network Error') return 'Can’t reach the server. Check your internet connection and try again.';
  return server || err?.message || fallback;
}

/** Last mobile number used here, so the next sign-in only needs the password. */
const LAST = 'last_mobile';
export const lastMobile = () => { try { return localStorage.getItem(LAST) || ''; } catch { return ''; } };
export function rememberMobile(mobile) {
  try { if (mobile) localStorage.setItem(LAST, mobile); else localStorage.removeItem(LAST); } catch { /* storage blocked */ }
}

/** Spread on a password box to know whether Caps Lock is on. */
export function useCapsLock() {
  const [on, setOn] = useState(false);
  const read = (e) => setOn(!!e.getModifierState?.('CapsLock'));
  return { on, watch: { onKeyDown: read, onKeyUp: read } };
}

export function usePasswordToggle() {
  const [shown, setShown] = useState(false);
  return { shown, toggle: () => setShown(s => !s), type: shown ? 'text' : 'password' };
}
