import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RotateCcw, SendHorizontal, X } from 'lucide-react';
import { WHATSAPP_SHOWN, waLink } from '../../content/site';
import { saveDetails, send, useChat } from './store';

const QUICK = ['What is the price?', 'I want to see a demo', 'Can I bring my old khata and stock?', 'Will it run on my PC?'];
const LATER = 'osatech_chat_later';

const time = (d) => new Date(d).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
function dayOf(d) {
  const day = new Date(d);
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (day.toDateString() === new Date().toDateString()) return 'Today';
  if (day.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return day.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
/** +923001234567 as 0300 1234567, the way it is written here. */
const shownPhone = (p) => (p.startsWith('+92') ? `0${p.slice(3, 6)} ${p.slice(6)}` : p);

export default function ChatPanel({ onClose }) {
  const { chat, messages } = useChat();
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState([]); // on their way: { key, body, failed }
  const [error, setError] = useState('');
  const [later, setLater] = useState(() => { try { return !!sessionStorage.getItem(LATER); } catch { return false; } });
  const list = useRef(null);
  const input = useRef(null);

  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    // on a phone the keyboard would cover the suggested questions
    if (!matchMedia('(pointer: coarse)').matches) input.current?.focus({ preventScroll: true });
    const small = matchMedia('(max-width: 639px)').matches; // there the chat covers the page
    if (small) document.documentElement.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); if (small) document.documentElement.style.overflow = ''; };
  }, [onClose]);

  const asked = messages.some(m => !m.from_us);
  const askPhone = asked && chat && !chat.phone && !later;
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [messages.length, waiting.length, askPhone, chat?.phone]);

  const deliver = async (item) => {
    setError('');
    setWaiting(w => w.map(x => (x.key === item.key ? { ...x, failed: false } : x)));
    try {
      await send(item.body);
      setWaiting(w => w.filter(x => x.key !== item.key));
    } catch (e) {
      setWaiting(w => w.map(x => (x.key === item.key ? { ...x, failed: true } : x)));
      setError(e.message);
    }
  };
  const submit = (body = text) => {
    const clean = body.trim();
    if (!clean) return;
    const item = { key: crypto.randomUUID?.() ?? String(performance.now()), body: clean };
    setWaiting(w => [...w, item]);
    setText('');
    deliver(item);
  };

  const mine = messages.findLast(m => !m.from_us);
  const seen = mine && chat?.our_read_at && new Date(chat.our_read_at) >= new Date(mine.created_at);
  let day = '';

  return (
    <section className="ch" role="dialog" aria-labelledby="ch-title">
      <header>
        <div>
          <h2 id="ch-title">Message OsaTech</h2>
          <p>A real person replies, here or on WhatsApp.</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close chat"><X size={24} /></button>
      </header>

      <div className="ch-list" ref={list} role="log" aria-live="polite">
        <p className="ch-msg us">Assalam o Alaikum! Ask us anything about OsaTech for your shop.</p>
        {!asked && waiting.length === 0 && (
          <div className="ch-quick">{QUICK.map(q => <button key={q} type="button" onClick={() => submit(q)}>{q}</button>)}</div>
        )}
        {messages.map((m) => {
          const d = dayOf(m.created_at);
          const newDay = d !== day;
          day = d;
          return (
            <div key={m.id} className="ch-row">
              {newDay && <p className="ch-day">{d}</p>}
              <p className={`ch-msg ${m.from_us ? 'us' : 'me'}`}>
                {m.from_us ? <Linked text={m.body} /> : m.body}
                <time dateTime={m.created_at}>{time(m.created_at)}</time>
              </p>
              {m === mine && <p className="ch-state">{seen ? 'Seen' : 'Sent'}</p>}
            </div>
          );
        })}
        {waiting.map(w => (
          <div key={w.key} className="ch-row">
            <p className={`ch-msg me${w.failed ? '' : ' going'}`}>{w.body}</p>
            <p className="ch-state">
              {w.failed
                ? <button type="button" onClick={() => deliver(w)}><RotateCcw size={13} aria-hidden="true" /> Not sent. Try again</button>
                : 'Sending…'}
            </p>
          </div>
        ))}
        {askPhone && <PhoneSlip name={chat.name} onLater={() => { try { sessionStorage.setItem(LATER, '1'); } catch { /* private window */ } setLater(true); }} />}
        {asked && chat?.phone && <p className="ch-note">If you leave, we’ll reply on WhatsApp at {shownPhone(chat.phone)}.</p>}
        {asked && chat && !chat.phone && later && (
          <p className="ch-note">Leaving? <button type="button" onClick={() => setLater(false)}>Add your WhatsApp number</button> and we’ll reply there.</p>
        )}
      </div>

      {error && <p className="ch-error" role="alert">{error}</p>}
      <form className="ch-write" onSubmit={(e) => { e.preventDefault(); submit(); }}>
        <div data-text={text}>
          <textarea ref={input} rows={1} value={text} maxLength={1000} aria-label="Your message" placeholder="Write a message"
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); submit(); } }} />
        </div>
        <button type="submit" disabled={!text.trim()} aria-label="Send"><SendHorizontal size={20} /></button>
      </form>
      <p className="ch-wa">Or WhatsApp us: <a href={waLink('Hi, I’m interested in OsaTech POS.')} target="_blank" rel="noopener noreferrer">{WHATSAPP_SHOWN}</a></p>
    </section>
  );
}

/** Links in our own replies can be clicked. */
function Linked({ text }) {
  return text.split(/(https?:\/\/[^\s<>"]+[^\s<>".,!?)])/).map((part, i) => (
    i % 2 ? <a key={i} href={part} target="_blank" rel="noopener noreferrer">{part}</a> : part
  ));
}

/** Asked after the first message, so a reply can still reach someone who has left the page. */
function PhoneSlip({ name: known, onLater }) {
  const [name, setName] = useState(known || '');
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const buttons = useRef(null);
  useEffect(() => { if (error) buttons.current.scrollIntoView({ block: 'nearest' }); }, [error]);
  const save = async (e) => {
    e.preventDefault();
    if (!phone.trim()) { setError('Enter your WhatsApp number, or press Later.'); return; }
    setBusy(true);
    setError('');
    try { await saveDetails({ name, phone }); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <form className="ch-slip" onSubmit={save} noValidate>
      <div>
        <h3>What’s your WhatsApp number?</h3>
        <p>We’ll send our reply there if you leave this page.</p>
        <label>WhatsApp number
          <input value={phone} onChange={e => setPhone(e.target.value)} type="tel" autoComplete="tel" placeholder="0300 1234567" maxLength={24} aria-invalid={!!error || undefined} aria-describedby={error ? 'ch-slip-error' : undefined} />
        </label>
        <label>Your name (optional)
          <input value={name} onChange={e => setName(e.target.value)} autoComplete="name" maxLength={60} />
        </label>
        {error && <p id="ch-slip-error" className="bad" role="alert">{error}</p>}
        <div className="ch-slip-go" ref={buttons}>
          <button type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save number'}</button>
          <button type="button" onClick={onLater}>Later</button>
        </div>
      </div>
    </form>
  );
}
