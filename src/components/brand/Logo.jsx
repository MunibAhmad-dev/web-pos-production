import { TEETH_PATH } from './mark';
import './brand.css';

/** The ring on its own. Takes its colour from the text around it. */
export function Mark({ className = '', size, children }) {
  return (
    <span className={`mk ${className}`} style={size ? { width: size, height: size } : undefined} aria-hidden="true">
      <i />
      <svg viewBox="0 0 100 100"><path d={TEETH_PATH} fill="currentColor" /></svg>
      {children}
    </span>
  );
}

/** The full name, with the ring as its O. Pass `ring` to lay a LiveRing over the flat one. */
export function Wordmark({ className = '', ring }) {
  return (
    <span className={`wm ${className}`} role="img" aria-label="OsaTech">
      <Mark>{ring}</Mark><span aria-hidden="true">saTech</span>
    </span>
  );
}
