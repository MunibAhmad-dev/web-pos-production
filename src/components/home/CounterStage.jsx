import { useEffect, useRef, useState } from 'react';

const clamp = (x) => Math.min(1, Math.max(0, x));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const rgb = (hex) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const A = rgb(a);
  const B = rgb(b);
  return `rgb(${A.map((v, i) => Math.round(v + (B[i] - v) * t)).join(' ')})`;
};

/** Phones tint the address bar with this, so it changes colour along with the set. */
function paintBrowser(color) {
  const tag = document.querySelector('meta[name="theme-color"]');
  if (tag && tag.content !== color) tag.content = color;
}

const loadCounter = () => import('./scene').then(m => m.createCounterScene);
const POSTERS = { wide: '/home/counter-wide.webp', narrow: '/home/counter-narrow.webp' };

/**
 * Pins the 3D counter behind a run of chapters and turns scrolling into the scene's progress.
 * Each chapter is { id, bg, ink, hold, body, right }: backdrop colour, text colour, how many
 * screen heights it stays pinned, and whether its words sit on the right (the scene's `side`).
 *
 * The words are ordinary HTML. Without WebGL (or before it loads) the visitor still gets
 * every chapter on its own colour, with a still picture of that stop (`still`).
 *
 * The shop tour reuses it with another scene: `load` fetches that scene's create function,
 * `onChapter` hears which chapter is on screen, `onPick` which object was clicked, and
 * `children` are laid over the stage.
 */
export default function CounterStage({ chapters, rootRef, load = loadCounter, posters = POSTERS, onChapter, onPick, children }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);
  const [state, setState] = useState('loading'); // loading | ready | failed

  useEffect(() => {
    const stage = stageRef.current;
    const root = rootRef.current;
    const pins = [...stage.querySelectorAll('[data-pin]')];
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let scene = null;
    let gone = false;
    let raf = 0;

    const update = () => {
      raf = 0;
      const top = stage.getBoundingClientRect().top;
      const scrolled = -top;
      let index = 0;
      pins.forEach((pin, i) => { if (scrolled >= pin.parentElement.offsetTop) index = i; });
      const section = pins[index].parentElement;
      const screen = pins[index].offsetHeight;
      const into = scrolled - section.offsetTop;
      const pinned = section.offsetHeight - screen;
      const last = index === pins.length - 1;
      const hold = clamp(into / pinned);
      const travel = last ? 0 : clamp((into - pinned) / screen);

      const from = chapters[index];
      const to = chapters[Math.min(index + 1, chapters.length - 1)];
      onChapter?.(travel > 0.5 ? index + 1 : index);
      // the poster only stands in for the first chapter
      if (travel > 0 || index > 0) root.dataset.left = 'yes';
      else root.dataset.left = 'no';
      const t = reduced ? (travel > 0.5 ? 1 : 0) : smooth(0.28, 0.72, travel);
      const bg = mix(from.bg, to.bg, t);
      root.style.setProperty('--stage-bg', bg);
      root.style.setProperty('--stage-ink', mix(from.ink, to.ink, smooth(0.45, 0.55, travel)));
      // the bar turns solid as soon as the set starts scrolling away under it
      const past = last && into > pinned + 8;
      root.dataset.past = past ? 'yes' : 'no';
      paintBrowser(past ? '#ffffff' : bg);
      pins.forEach((pin, i) => {
        let o = 0;
        if (i === index) o = last ? 1 : 1 - smooth(0.05, 0.4, travel);
        else if (i === index + 1) o = smooth(0.74, 1, travel);
        pin.style.opacity = o;
      });

      if (reduced) scene?.setProgress(index + (travel > 0.5 ? 1.45 : 0.45));
      else scene?.setProgress(index + hold / 2 + travel / 2);
    };

    /* objects that can be clicked: the canvas lies under the words, so listen on the stage */
    const pick = (e) => (scene && !e.target.closest('a, button') ? scene.pick(e.clientX, e.clientY) : -1);
    const over = (e) => {
      if (!scene || e.pointerType === 'touch') return;
      const hit = pick(e);
      scene.point(hit);
      stage.style.cursor = hit < 0 ? '' : 'pointer';
    };
    const click = (e) => {
      const hit = pick(e);
      if (hit >= 0) onPick(hit);
    };
    if (onPick) {
      stage.addEventListener('pointermove', over);
      stage.addEventListener('click', click);
    }
    const queue = () => { if (!raf) raf = requestAnimationFrame(update); };

    update();
    window.addEventListener('scroll', queue, { passive: true });
    window.addEventListener('resize', queue);

    load()
      .then((create) => gone ? null : create(canvasRef.current, {
        reduced,
        onReady: () => { if (!gone) setState('ready'); },
      }))
      .then((made) => {
        if (!made) return;
        if (gone) { made.dispose(); return; }
        scene = made;
        if (import.meta.env.DEV) window.__counter = made;
        update();
      })
      .catch((err) => {
        console.warn('3D counter unavailable, showing the page without it.', err);
        if (!gone) setState('failed');
      });

    return () => {
      gone = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('scroll', queue);
      window.removeEventListener('resize', queue);
      stage.removeEventListener('pointermove', over);
      stage.removeEventListener('click', click);
      scene?.dispose();
    };
  }, [chapters, rootRef, load, onChapter, onPick]);

  return (
    <div ref={stageRef} className="hp-stage" data-scene={state}>
      <div className="hp-track" aria-hidden="true"><div className="hp-view">
        <picture>
          <source media="(max-width: 899px), (max-aspect-ratio: 105/100)" srcSet={posters.narrow} />
          <img className="hp-poster" src={posters.wide} alt="" fetchPriority="high" />
        </picture>
        <canvas ref={canvasRef} className="hp-canvas" />
      </div></div>
      {children && <div className="tr-track">{children}</div>}
      {chapters.map((c) => (
        <section key={c.id} id={c.id} className={`hp-chapter${c.right ? ' right' : ''}`} style={{ '--hold': c.hold }}>
          {state === 'failed' && c.still && <img className="hp-still" src={`/home/still-${c.still}.webp`} alt="" loading="lazy" />}
          <div data-pin className="hp-pin">
            <div className="hp-copy">{c.body}</div>
          </div>
        </section>
      ))}
    </div>
  );
}
