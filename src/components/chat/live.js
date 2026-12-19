// Keeps a Server-Sent Events connection open. Each connection needs a fresh one-time pass, so the
// browser's own reconnecting is replaced: wait a little, get a new pass, connect again.
// `onReady` runs on every connection, to fetch whatever was missed in between.
const EVENTS = ['message', 'read', 'chat', 'deleted'];

export default function connectLive({ url, getPass, onReady, onEvent }) {
  let source = null;
  let stopped = false;
  let timer = 0;
  let delay = 2000;
  let busy = false;

  async function connect() {
    clearTimeout(timer);
    if (stopped || busy || source) return;
    busy = true;
    let pass = null;
    try { pass = await getPass(); } catch { /* try again below */ }
    busy = false;
    if (stopped) return;
    if (!pass) { retry(); return; }
    source = new EventSource(`${url}?pass=${encodeURIComponent(pass)}`);
    source.addEventListener('ready', () => { delay = 2000; onReady(); });
    EVENTS.forEach(name => source.addEventListener(name, (e) => onEvent(name, JSON.parse(e.data))));
    source.onerror = () => { source?.close(); source = null; retry(); };
  }
  function retry() {
    clearTimeout(timer);
    if (stopped) return;
    timer = setTimeout(connect, delay);
    delay = Math.min(delay * 2, 60000);
  }
  // back at once when the phone wakes up or the internet returns
  const wake = () => { if (document.visibilityState === 'visible' && !source) { delay = 2000; connect(); } };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);
  connect();

  return () => {
    stopped = true;
    clearTimeout(timer);
    source?.close();
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
  };
}
