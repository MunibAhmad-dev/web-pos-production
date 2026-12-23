import { Component } from 'react';
import { RotateCw, TriangleAlert } from 'lucide-react';

/** If one page breaks, the menu and the rest of the app keep working instead of the whole window going blank. */
export default class PageGuard extends Component {
  state = { error: null, at: null };

  static getDerivedStateFromError(error) { return { error }; }

  static getDerivedStateFromProps(props, state) {
    return props.page === state.at ? null : { error: null, at: props.page };
  }

  componentDidCatch(error) { console.error('This page stopped:', error); }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div role="alert" className="mx-auto mt-16 max-w-md rounded-[24px] border border-border/60 bg-card p-8 text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-amber-500/12 text-amber-700 dark:text-amber-400"><TriangleAlert size={20} /></span>
        <h2 className="mt-4 text-[18px] font-semibold tracking-tight">This page couldn’t open</h2>
        <p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">Your records are safe. Reload the page; if it happens again, open another page from the menu and tell OsaTech support.</p>
        <button type="button" onClick={() => window.location.reload()} className="mt-5 inline-flex h-10 items-center gap-2 rounded-full bg-foreground px-5 text-[13px] font-semibold text-background"><RotateCw size={14} />Reload</button>
      </div>
    );
  }
}
