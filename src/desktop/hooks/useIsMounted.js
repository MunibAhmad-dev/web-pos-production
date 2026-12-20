import { useEffect, useRef } from 'react';

/**
 * Returns a ref whose `.current` is true while the component is mounted.
 * Use this to guard async IPC calls so stale responses after navigation
 * don't trigger setState on an already-unmounted component.
 *
 * Usage:
 *   const mounted = useIsMounted();
 *   const data = await api.getSomething();
 *   if (!mounted.current) return;
 *   setData(data);
 */
export function useIsMounted() {
  const ref = useRef(false);
  useEffect(() => {
    ref.current = true;
    return () => { ref.current = false; };
  }, []);
  return ref;
}
