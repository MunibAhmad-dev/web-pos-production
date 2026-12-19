import { Suspense, lazy, useEffect, useRef } from 'react';
import { MessageCircle } from 'lucide-react';
import { closeChat, openChat, resume, useChat } from './store';
import './chat.css';

const ChatPanel = lazy(() => import('./ChatPanel'));

/** The button in the corner of every public page, and the chat it opens. */
export default function ChatButton() {
  const { open, unread } = useChat();
  const button = useRef(null);
  const wasOpen = useRef(false);
  useEffect(() => { resume(); }, []);
  useEffect(() => {
    if (wasOpen.current && !open) button.current?.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);

  if (open) return <Suspense fallback={null}><ChatPanel onClose={closeChat} /></Suspense>;
  return (
    <button ref={button} type="button" className="ch-open" onClick={openChat}
      aria-label={unread ? `Message us. ${unread} new ${unread === 1 ? 'reply' : 'replies'}` : 'Message us'}>
      <MessageCircle size={24} strokeWidth={2.1} aria-hidden="true" />
      <span>{unread ? 'New reply' : 'Message us'}</span>
      {unread > 0 && <b aria-hidden="true">{unread > 9 ? '9+' : unread}</b>}
    </button>
  );
}
