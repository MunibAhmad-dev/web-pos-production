import { useEffect, useRef, useState } from 'react';

/**
 * The mark in 3D. It leans towards the pointer, opens like a spring the further away the
 * pointer is, and jumps when tapped. Fills its parent; the ring itself takes 63.6% of it.
 */
export default function LiveRing({ color }) {
  const canvas = useRef(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const el = canvas.current;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let ring = null;
    let gone = false;
    let lastY = window.scrollY;
    const start = new IntersectionObserver(([e]) => {
      if (!e.isIntersecting) return;
      start.disconnect();
      import('./ring').then(({ createRingScene }) => {
        if (gone) return;
        ring = createRingScene(el, { color, reduced });
        return ring.ready.then(() => {
          if (gone) return;
          setReady(true);
          ring.kick(5);
        });
      }).catch(() => {});
    }, { rootMargin: '300px' });
    start.observe(el);

    const move = (e) => {
      if (!ring || reduced || e.pointerType === 'touch') return;
      const r = el.getBoundingClientRect();
      if (r.bottom < -200 || r.top > innerHeight + 200) return;
      const dx = (e.clientX - (r.left + r.width / 2)) / innerWidth;
      const dy = (e.clientY - (r.top + r.height / 2)) / innerHeight;
      ring.aim({ y: -0.3 + dx * 1.1, x: 0.2 + dy * 0.9, pitch: 0.12 + Math.hypot(dx, dy) * 0.5 });
    };
    const scroll = () => {
      const d = Math.abs(window.scrollY - lastY);
      lastY = window.scrollY;
      ring?.kick(Math.min(1.2, d * 0.012));
    };
    const poke = () => ring?.kick(9);
    window.addEventListener('pointermove', move, { passive: true });
    window.addEventListener('scroll', scroll, { passive: true });
    el.addEventListener('click', poke);
    return () => {
      gone = true;
      start.disconnect();
      window.removeEventListener('pointermove', move);
      window.removeEventListener('scroll', scroll);
      el.removeEventListener('click', poke);
      ring?.dispose();
    };
  }, [color]);

  return <canvas ref={canvas} className="ring3d" data-ready={ready} aria-hidden="true" />;
}
