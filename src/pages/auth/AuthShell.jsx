import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Eye, EyeOff } from 'lucide-react';
import { Wordmark } from '../../components/brand/Logo';
import LiveRing from '../../components/brand/LiveRing';
import './auth.css';

/**
 * The 3D counter from the home page, held on one view. Purely decorative: if WebGL is missing
 * the panel is simply its backdrop colour.
 */
function ShopScene({ view, shop, paper, refused }) {
  const canvas = useRef(null);
  const scene = useRef(null);
  const latest = useRef({ shop, paper });
  const [ready, setReady] = useState(false);

  useEffect(() => { latest.current = { shop, paper }; });

  useEffect(() => {
    let gone = false;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    import('../../components/home/scene')
      .then(({ createCounterScene }) => gone ? null : createCounterScene(canvas.current, {
        reduced, portrait: view, onReady: () => { if (!gone) setReady(true); },
      }))
      .then((made) => {
        if (!made) return;
        if (gone) { made.dispose(); return; }
        scene.current = made;
        if (latest.current.shop) made.setShop(latest.current.shop);
        if (latest.current.paper !== undefined) made.setPaper(latest.current.paper);
      })
      .catch(() => {});
    return () => { gone = true; scene.current?.dispose(); scene.current = null; };
  }, [view]);

  const { name, address, number, customer } = shop || {};
  useEffect(() => {
    if (name !== undefined) scene.current?.setShop({ name, address, number, customer });
  }, [name, address, number, customer]);
  useEffect(() => { if (paper !== undefined) scene.current?.setPaper(paper); }, [paper]);

  useEffect(() => { if (refused) scene.current?.shake(); }, [refused]);

  return <canvas ref={canvas} className="au-canvas" data-ready={ready} aria-hidden="true" />;
}

const TONES = {
  blue: { '--au-bg': '#0b63b5', '--au-ink': '#ffffff' },
  sky: { '--au-bg': '#cfe3f5', '--au-ink': '#0e1b2c' },
  factory: { '--au-bg': '#d9dde2', '--au-ink': '#0e1b2c' },
};

/**
 * Sign-in and sign-up layout: the shop scene on one side, the form on the other.
 * @param view    a PORTRAITS name from the 3D scene, or 'ring' for the OsaTech mark
 * @param shop    { name, address, number, customer } printed on the bill, live
 * @param paper   how much of the bill has printed, 0..1
 * @param refused truthy when a try was turned down: the scene shakes its head
 * @param caption one line under the logo, on wide screens
 * @param wide    more room for a longer form
 */
export function AuthShell({ tone = 'blue', view, shop, paper, refused, caption, wide, children }) {
  return (
    <div className={wide ? 'au wide' : 'au'} style={TONES[tone]}>
      <aside className="au-panel">
        <Link to="/" className="au-brand" aria-label="OsaTech home page"><Wordmark /></Link>
        {caption && <p className="au-caption">{caption}</p>}
        {view === 'ring'
          ? <div className="au-ring"><LiveRing color="#51677d" /></div>
          : <ShopScene view={view} shop={shop} paper={paper} refused={refused} />}
      </aside>
      <main className="au-main"><div className="au-form">{children}</div></main>
    </div>
  );
}

/** Labelled input with an optional trailing slot. */
export function Field({ id, label, aside, hint, error, trailing, className = '', ...props }) {
  return (
    <div className={`au-field ${className}`}>
      <div className="au-label"><label htmlFor={id}>{label}</label>{aside}</div>
      <div className="au-input">
        <input id={id} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-note` : undefined} {...props} />
        {trailing}
      </div>
      {(error || hint) && <p id={`${id}-note`} className={error ? 'au-note bad' : 'au-note'}>{error || hint}</p>}
    </div>
  );
}

export function PasswordToggle({ shown, onToggle }) {
  return (
    <button type="button" onClick={onToggle} aria-label={shown ? 'Hide password' : 'Show password'} className="au-eye">
      {shown ? <EyeOff size={20} /> : <Eye size={20} />}
    </button>
  );
}

/** Says when Caps Lock is on, the usual reason a right password is refused. */
export function CapsNote({ on }) {
  return on ? <p className="au-note" role="status">Caps Lock is on.</p> : null;
}

export function ErrorBox({ children }) {
  return children ? <div role="alert" className="au-error">{children}</div> : null;
}

export function SubmitButton({ loading, children, loadingText }) {
  return <button type="submit" disabled={loading} className="au-submit">{loading ? loadingText : children}</button>;
}
