// The visitor's chat with OsaTech. No account needed: the first message starts a chat, and its
// secret stays in this browser so the visitor finds the same chat, and our replies, next time.
// It lives outside React so the chat stays open while moving between the public pages.
import { useSyncExternalStore } from 'react';
import { markTab } from '../brand/tabIcon';
import connectLive from './live';

const API = `${import.meta.env.VITE_API_URL || 'https://osatechcloud.cloud/api'}/chat`;
const KEY = 'osatech_chat';

const EMPTY = { open: false, chat: null, messages: [], unread: 0 };
let state = EMPTY;
let token = null;
let started = false;
let stop = null;
const listeners = new Set();

function set(change) {
  state = { ...state, ...change };
  listeners.forEach(fn => fn());
}

export function useChat() {
  return useSyncExternalStore(
    (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    () => state,
    () => EMPTY,
  );
}

async function call(path, method = 'GET', body) {
  let res;
  try {
    res = await fetch(API + path, {
      method,
      headers: { ...(body && { 'Content-Type': 'application/json' }), ...(token && { 'X-Chat-Token': token }) },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach us. Check your internet and try again.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.success) throw new Error((res.status < 500 && data.error) || 'The chat is not answering right now. Try again, or message us on WhatsApp.');
  return data.data;
}

function forget() {
  stop?.();
  stop = null;
  token = null;
  try { localStorage.removeItem(KEY); } catch { /* private window */ }
  set({ chat: null, messages: [], unread: 0 });
}

async function load() {
  try {
    const data = await call('');
    if (!data) { forget(); return; }
    set({ chat: data.chat, messages: data.messages, unread: data.chat.unread });
    if (data.chat.unread && isReading()) markRead();
  } catch { /* offline: keep what we have */ }
}

const add = (message) => { if (!state.messages.some(m => m.id === message.id)) set({ messages: [...state.messages, message] }); };
const isReading = () => state.open && document.visibilityState === 'visible';

function markRead() {
  set({ unread: 0 });
  markTab(false);
  if (token) call('/read', 'POST').catch(() => {});
}

function onEvent(name, data) {
  if (name === 'message') {
    const known = state.messages.some(m => m.id === data.message.id);
    add(data.message);
    if (data.chat) set({ chat: data.chat });
    if (!data.message.from_us || known) return;
    if (isReading()) markRead();
    else { set({ unread: state.unread + 1 }); markTab(true); }
  } else if (name === 'read' && data.by === 'us') {
    set({ chat: { ...state.chat, our_read_at: data.at } });
  } else if (name === 'deleted') {
    forget();
  }
}

function listen() {
  stop?.();
  stop = connectLive({ url: `${API}/stream`, getPass: () => call('/pass', 'POST').then(d => d.pass), onReady: load, onEvent });
}

/** Picks up the chat of a returning visitor. Asks the server nothing for everybody else. */
export function resume() {
  if (started) return;
  started = true;
  try { token = localStorage.getItem(KEY); } catch { /* private window */ }
  document.addEventListener('visibilitychange', () => { if (state.unread && isReading()) markRead(); });
  if (token) { load(); listen(); }
}

export function openChat() {
  set({ open: true });
  if (state.unread) markRead();
}
export function closeChat() { set({ open: false }); }

let starting = null;
export async function send(body) {
  if (!token && starting) await starting.catch(() => {}); // two quick first messages belong to one chat
  const sent = call('/messages', 'POST', { body, page: window.location.pathname });
  if (!token) starting = sent;
  const data = await sent;
  if (data.token) {
    token = data.token;
    try { localStorage.setItem(KEY, token); } catch { /* private window: lasts until the tab closes */ }
    listen();
  }
  set({ chat: data.chat });
  add(data.message);
}

export async function saveDetails(details) {
  set({ chat: await call('/details', 'PATCH', details) });
}
