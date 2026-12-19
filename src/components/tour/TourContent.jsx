import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import CounterStage from '../home/CounterStage';
import useAddress from '../home/useAddress';
import { SiteFooter, SiteNav, usePageMeta } from '../home/SiteParts';
import ChatButton from '../chat/ChatButton';
import { TOUR } from '../../content/site';
import { STOPS } from './stops';
import '../home/home.css';
import './tour.css';

const LOOK = { bg: TOUR.bg, ink: '#ffffff' };
const loadMap = () => import('./map').then(m => m.createTourScene);
const POSTERS = { wide: '/home/tour-wide.webp', narrow: '/home/tour-narrow.webp' };

const goTo = (id) => document.getElementById(id)?.scrollIntoView({
  behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
});
const goToStop = (index) => goTo(STOPS[index].id);

const CHAPTERS = [
  {
    id: 'map', ...LOOK, hold: 0.3,
    body: (
      <>
        <h1>The whole shop on one map</h1>
        <p>
          Nine stops, from opening the app to switching on what your shop needs. Scroll to roll
          along the receipt, or pick any stop to go straight there.
        </p>
        <div className="hp-cta">
          <button type="button" className="hp-btn fill" onClick={() => goToStop(0)}>Start the tour</button>
        </div>
      </>
    ),
  },
  ...STOPS.map(s => ({
    id: s.id, still: s.still, ...LOOK, hold: 0.45,
    body: (
      <div className="tr-slip"><div>
        <h2>{s.name}</h2>
        <p>{s.text}{s.link && <> <Link to={s.link[0]}>{s.link[1]}</Link></>}</p>
      </div></div>
    ),
  })),
  {
    id: 'finish', ...LOOK, hold: 0.4,
    body: (
      <>
        <h2>That’s the whole shop</h2>
        <p>
          All of it comes with Retail POS, on the counter PC and on the web. We help you set up
          your products, stock and khata balances.
        </p>
        <div className="hp-cta">
          <Link to="/register" className="hp-btn fill">Register your store</Link>
          <Link to="/login" className="hp-btn line">Sign in</Link>
        </div>
      </>
    ),
  },
];

/** The stops as a line to jump along. Marks where the page is. */
function Route({ current }) {
  const bar = useRef(null);
  useEffect(() => {
    const on = bar.current?.querySelector('[aria-current]')?.parentElement;
    if (on) bar.current.scrollTo({ left: on.offsetLeft - bar.current.clientWidth / 2 + on.offsetWidth / 2, behavior: 'smooth' });
  }, [current]);
  return (
    <nav className="tr-route" aria-label="Stops on the tour" ref={bar}>
      <ol>
        {STOPS.map((s, i) => (
          <li key={s.id} data-done={current > i + 1 || undefined}>
            <a href={`#${s.id}`} aria-current={current === i + 1 ? 'step' : undefined} onClick={(e) => { e.preventDefault(); goToStop(i); }}>{s.name}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function TourContent() {
  usePageMeta(TOUR);
  useAddress(CHAPTERS);
  const root = useRef(null);
  const [current, setCurrent] = useState(0);
  return (
    <div className="hp tr" ref={root} data-past="no" style={{ '--stage-bg': TOUR.bg }}>
      <SiteNav />
      <main>
        <CounterStage chapters={CHAPTERS} rootRef={root} load={loadMap} posters={POSTERS} onChapter={setCurrent} onPick={goToStop}>
          <Route current={current} />
        </CounterStage>
      </main>
      <SiteFooter />
      <ChatButton />
    </div>
  );
}
