import { useEffect } from 'react';
import { useNavigationType } from 'react-router-dom';
import { turnTabIcon } from '../brand/tabIcon';

/**
 * Keeps the address bar and tab icon in step with the page: osatech.cloud/#khata while the khata
 * chapter is on screen, so whatever is being read can be shared as a link.
 * @param places [{ id, bg }] in page order; the first one is the plain address
 */
export default function useAddress(places) {
  const followedLink = useNavigationType() === 'PUSH';
  // a page opened from a link starts at its top; Back and reload keep their place
  useEffect(() => { if (followedLink && !window.location.hash) window.scrollTo(0, 0); }, [followedLink]);

  useEffect(() => {
    let current = 0;
    let settle = 0;
    turnTabIcon(places[0].bg, { force: true });

    // the page is drawn after load, so the browser's own jump to #something has to be repeated
    const wanted = window.location.hash.slice(1);
    const jump = wanted && requestAnimationFrame(() => document.getElementById(wanted)?.scrollIntoView());

    const read = () => {
      let next = 0;
      places.forEach(({ id }, i) => {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top < window.innerHeight * 0.45) next = i;
      });
      if (next === current) return;
      current = next;
      clearTimeout(settle);
      // wait for the scrolling to settle: browsers limit how often an address may change
      settle = setTimeout(() => {
        const { id, bg } = places[current];
        turnTabIcon(bg);
        window.history.replaceState(window.history.state, '', current ? `#${id}` : window.location.pathname);
      }, 180);
    };
    window.addEventListener('scroll', read, { passive: true });
    return () => {
      cancelAnimationFrame(jump);
      clearTimeout(settle);
      window.removeEventListener('scroll', read);
    };
  }, [places]);
}
