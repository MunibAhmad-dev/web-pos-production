// Pieces shared by the home page and the topic pages.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { Wordmark } from '../brand/Logo';
import LiveRing from '../brand/LiveRing';
import { openChat } from '../chat/store';
import { CONTACT_EMAIL, OWNER, TOPICS, WHATSAPP_SHOWN, waLink } from '../../content/site';

/** Keeps the browser tab honest while moving between public pages. */
export function usePageMeta({ title, description, bg }) {
  useEffect(() => {
    document.title = title;
    document.querySelector('meta[name="description"]')?.setAttribute('content', description);
    if (bg) document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
  }, [title, description, bg]);
}

const LINKS = [['/#how', 'How it works'], ['/#features', 'Features'], ['/#apps', 'Apps'], ['/shop-tour', 'Tour'], ['/#contact', 'Contact']];

export function SiteNav({ home = false }) {
  const [menu, setMenu] = useState(false);
  const links = LINKS.map(([href, label]) => [home && href.startsWith('/#') ? href.slice(1) : href, label]);
  return (
    <header className="hp-nav">
      <nav aria-label="Main">
        {home
          ? <a href="#top" className="hp-brand" aria-label="OsaTech, back to top"><Wordmark /></a>
          : <Link to="/" className="hp-brand" aria-label="OsaTech home page"><Wordmark /></Link>}
        <div className="hp-links">{links.map(([href, label]) => <a key={href} href={href}>{label}</a>)}</div>
        <div className="hp-actions">
          <Link to="/login" className="hp-signin">Sign in</Link>
          <Link to="/register" className="hp-btn fill small">Register your store</Link>
          <button type="button" className="hp-menu-btn" aria-label={menu ? 'Close menu' : 'Open menu'} aria-expanded={menu} onClick={() => setMenu(m => !m)}>
            {menu ? <X size={26} /> : <Menu size={26} />}
          </button>
        </div>
      </nav>
      {menu && (
        <div className="hp-sheet">
          {links.map(([href, label]) => <a key={href} href={href} onClick={() => setMenu(false)}>{label}</a>)}
          <Link to="/login">Sign in</Link>
          <Link to="/register" className="hp-btn">Register your store</Link>
        </div>
      )}
    </header>
  );
}

export function Questions({ title, items }) {
  return (
    <section id="questions" className="hp-band hp-faq">
      <h2>{title}</h2>
      <div>
        {items.map(({ q, a }) => <details key={q}><summary>{q}</summary><p>{a}</p></details>)}
      </div>
    </section>
  );
}

export function Contact() {
  return (
    <section id="contact" className="hp-band hp-contact">
      <div>
        <h2>Put your shop on OsaTech this week</h2>
        <p>
          Register your store and we’ll help you set up products, opening stock and khata
          balances. Questions first? Message us. A real person replies.
        </p>
        <div className="hp-cta">
          <Link to="/register" className="hp-btn fill">Register your store</Link>
          <button type="button" className="hp-btn line" onClick={openChat}>Send us a message</button>
        </div>
      </div>
      <div className="hp-slip">
        <Wordmark />
        <dl>
          <div><dt>WhatsApp</dt><dd><a href={waLink('Hi, I’m interested in OsaTech POS for my shop.')} target="_blank" rel="noopener noreferrer">{WHATSAPP_SHOWN}</a></dd></div>
          <div><dt>Email</dt><dd>{CONTACT_EMAIL}</dd></div>
          <div><dt>Owner, {OWNER.name}</dt><dd><a href={OWNER.url} target="_blank" rel="noopener">{OWNER.shown}</a></dd></div>
        </dl>
        <span lang="ur" dir="rtl">شکریہ</span>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="hp-foot">
      <div className="hp-signature" aria-hidden="true"><Wordmark ring={<LiveRing color="#1583e6" />} /></div>
      <div className="hp-foot-links">
        <nav aria-label="What OsaTech does">
          {TOPICS.map(t => <Link key={t.slug} to={`/${t.slug}`}>{t.name}</Link>)}
        </nav>
        <nav aria-label="Account">
          <Link to="/shop-tour">Shop tour</Link>
          <Link to="/register">Register</Link>
          <Link to="/login">Sign in</Link>
        </nav>
      </div>
      <p>© {new Date().getFullYear()} OsaTech. Shop names and amounts shown are samples. Designed and built by <a href={OWNER.url} target="_blank" rel="noopener">{OWNER.name}</a>.</p>
    </footer>
  );
}
