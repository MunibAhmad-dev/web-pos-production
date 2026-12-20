/**
 * M-8: useConfirm — drop-in replacement for window.confirm().
 *
 * Returns an async `confirm(message)` function that shows a styled modal
 * instead of the OS-native dialog. The native dialog:
 *  • Blocks the renderer thread (jank during animations)
 *  • Ignores the app's dark/light theme
 *  • Can be suppressed by some OS configurations
 *
 * Usage:
 *   const { confirm, ConfirmDialog } = useConfirm();
 *
 *   const handleDelete = async () => {
 *     if (!await confirm('Delete this record?')) return;
 *     // ... proceed
 *   };
 *
 *   return (
 *     <>
 *       <ConfirmDialog />
 *       {/* rest of your JSX *\/}
 *     </>
 *   );
 */

import React, { useState, useCallback } from 'react';
import { createPortal } from 'react-dom';

const NOOP = (_) => {};

const DEFAULT_STATE = {
  open: false,
  message: '',
  title: 'Confirm',
  confirmLabel: 'Confirm',
  destructive: true,
  resolve: NOOP,
};

export function useConfirm() {
  const [state, setState] = useState(DEFAULT_STATE);

  const confirm = useCallback((
    message,
    opts) => {
    return new Promise((resolve) => {
      setState({
        open: true,
        message,
        title: opts?.title ?? 'Confirm',
        confirmLabel: opts?.confirmLabel ?? 'Confirm',
        destructive: opts?.destructive ?? true,
        resolve,
      });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    state.resolve(true);
    setState(DEFAULT_STATE);
  }, [state]);

  const handleCancel = useCallback(() => {
    state.resolve(false);
    setState(DEFAULT_STATE);
  }, [state]);

  const ConfirmDialogEl = state.open ? createPortal(
    <div
      className="fixed inset-0 z-[99999] flex items-center justify-center p-4 bg-black/50 backdrop-blur-sm animate-in fade-in duration-150"
      onMouseDown={handleCancel}
    >
      <div
        className="relative bg-card border border-border/60 rounded-2xl shadow-2xl w-full max-w-sm p-6 animate-in zoom-in-95 duration-150"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 className="text-base font-bold mb-2 text-foreground">{state.title}</h2>
        <p className="text-sm text-muted-foreground leading-relaxed mb-5">{state.message}</p>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={handleCancel}
            className="px-4 py-2 text-sm font-semibold rounded-xl border border-border/60 bg-muted/40 hover:bg-muted/70 text-foreground transition-colors"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            className={
              state.destructive
                ? 'px-4 py-2 text-sm font-semibold rounded-xl bg-rose-600 hover:bg-rose-700 text-white transition-colors'
                : 'px-4 py-2 text-sm font-semibold rounded-xl bg-primary hover:bg-primary/90 text-primary-foreground transition-colors'
            }
          >
            {state.confirmLabel}
          </button>
        </div>
      </div>
    </div>,
    document.body
  ) : null;

  return { confirm, ConfirmDialog: ConfirmDialogEl };
}
