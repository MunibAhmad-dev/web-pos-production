import { useMemo, useState } from 'react';
import { FileDown, Minus, Plus, Printer, X } from 'lucide-react';
import JsBarcode from 'jsbarcode';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Segments } from '@/components/invoices/parts';
import { rs2 } from '@/components/sales/pos/lines';
import { useToast } from '@/context/ToastContext';
import { cn } from '@/lib/utils';
import { perUnit } from './info';

const SIZES = { '50x25': [50, 25], '60x40': [60, 40], '100x50': [100, 50] };
const OPTIONS = Object.entries(SIZES).map(([k, [w, h]]) => [k, `${w} × ${h} mm`]);
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

function buildLabelHtml(product, [w, h], copies) {
  const unit = perUnit(product);
  const price = Number(product.price) > 0 ? `${rs2(product.price)}${unit ? ` <span style="font-weight:400;font-size:0.75em">${unit}</span>` : ''}` : '';
  const code = String(product.barcode || product.barcode2 || '').trim();
  let bars = '';
  if (code) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    try {
      JsBarcode(svg, code, { format: 'CODE128', width: 1.5, height: Math.max(h * 1.3, 20), displayValue: true, fontSize: 8, margin: 2, background: 'transparent' });
      // Long codes shrink to the label instead of being cut off at its edge
      if (!svg.getAttribute('viewBox')) svg.setAttribute('viewBox', `0 0 ${parseFloat(svg.getAttribute('width'))} ${parseFloat(svg.getAttribute('height'))}`);
      svg.style.maxWidth = '100%'; svg.style.height = `${h * 0.52}mm`;
      bars = `<div style="width:100%;text-align:center;overflow:hidden">${svg.outerHTML}</div>`;
    } catch { /* this code can't be drawn as bars */ }
  }
  const labels = Array.from({ length: copies }, () => `
    <div style="width:${w}mm;height:${h}mm;border:0.5pt solid #ccc;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:1mm;page-break-inside:avoid;float:left;margin:0.5mm;overflow:hidden">
      <p style="font-family:Arial,sans-serif;font-size:${Math.max(h * 0.18, 5)}pt;font-weight:700;text-align:center;margin:0 0 0.5mm;max-width:100%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(product.name)}</p>
      ${bars}
      ${price ? `<p style="font-family:Arial,sans-serif;font-size:${Math.max(h * 0.2, 6)}pt;font-weight:900;text-align:center;margin:0.5mm 0 0;color:#000">${price}</p>` : ''}
    </div>`).join('');
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(product.name)}</title><style>@page{margin:5mm}body{margin:0;padding:0}div{box-sizing:border-box}</style></head><body>${labels}<div style="clear:both"></div></body></html>`;
}

const quiet = 'inline-flex h-12 items-center justify-center gap-2 rounded-[16px] px-5 text-[14px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50';
const stepper = 'flex h-10 w-10 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-foreground/[0.07] hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-35';

export default function BarcodeLabelModal({ product, onClose }) {
  const { showToast } = useToast();
  const [sizeKey, setSizeKey] = useState('50x25');
  const [copies, setCopies] = useState(1);
  const [draft, setDraft] = useState(null);
  const [saving, setSaving] = useState(false);
  const size = SIZES[sizeKey];
  const preview = useMemo(() => buildLabelHtml(product, size, 1), [product, size]);
  const set = (n) => { setDraft(null); setCopies(Math.min(200, Math.max(1, Math.round(Number(n)) || 1))); };

  const print = () => {
    const win = window.open('', '_blank');
    if (!win) { showToast('Allow pop-ups for this site to print labels', 'error'); return; }
    win.document.write(buildLabelHtml(product, size, copies));
    win.document.close(); win.focus();
    setTimeout(() => { win.print(); win.close(); }, 400);
  };
  const savePdf = async () => {
    setSaving(true);
    try {
      const html2pdf = (await import('html2pdf.js')).default;
      const [w, h] = size; const el = document.createElement('div');
      el.innerHTML = buildLabelHtml(product, size, copies);
      await html2pdf().set({
        margin: 5, filename: `Label-${String(product.name || 'product').replace(/[^\p{L}\p{N}]+/gu, '-')}-${w}x${h}.pdf`, html2canvas: { scale: 2 },
        // Room for the gap around each label, or the row spills onto a second page
        jsPDF: { unit: 'mm', format: [(w + 1) * Math.min(copies, 4) + 11, h + 12], orientation: 'landscape' },
      }).from(el).save();
    } catch { showToast('Could not create the PDF', 'error'); } finally { setSaving(false); }
  };

  const px = Math.min(5.4, 300 / size[0]);
  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent showCloseButton={false} className="flex max-h-[calc(100dvh-2rem)] w-full flex-col gap-0 overflow-hidden rounded-[26px] p-0 sm:max-w-[460px]">
        <div className="flex items-start gap-3 px-5 pb-4 pt-5 sm:px-6">
          <div className="min-w-0 flex-1"><DialogTitle className="text-[19px] font-semibold leading-tight tracking-tight">Print labels</DialogTitle><DialogDescription className="mt-1 truncate text-[13px]">{product.name}</DialogDescription></div>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"><X size={18} /></button>
        </div>
        <div className="min-h-0 overflow-y-auto">
          <div className="flex min-h-[176px] items-center justify-center border-y border-border/60 bg-muted/60 px-4 py-6">
            <div className="overflow-hidden rounded-[6px] bg-white shadow-[0_14px_30px_-16px_rgba(12,23,48,0.5)]" style={{ width: size[0] * px, height: size[1] * px }}>
              {/* 1 mm is 3.78 px on screen; drawn at true size, then scaled to fit */}
              <iframe title="Label preview" srcDoc={preview} tabIndex={-1} className="pointer-events-none origin-top-left border-0" style={{ width: (size[0] + 1) * 3.7795, height: (size[1] + 1) * 3.7795, transform: `scale(${px / 3.7795})` }} />
            </div>
          </div>
          <div className="space-y-5 px-5 py-5 sm:px-6">
            {!(product.barcode || product.barcode2) && <p className="rounded-[14px] bg-amber-500/12 px-4 py-3 text-[13px] text-amber-900 dark:text-amber-300">This product has no barcode, so the label shows only its name and price.</p>}
            <div><p className="mb-1.5 text-[13px] font-medium">Label size</p><Segments label="Label size" options={OPTIONS} value={sizeKey} onChange={setSizeKey} className="w-fit" /></div>
            <div className="flex items-center justify-between gap-4">
              <label htmlFor="label-copies" className="text-[13px] font-medium">How many</label>
              <div className="flex items-center rounded-full border border-border p-0.5">
                <button type="button" onClick={() => set(copies - 1)} disabled={copies <= 1} aria-label="One less" className={stepper}><Minus size={16} /></button>
                <input id="label-copies" inputMode="numeric" value={draft ?? copies} onFocus={(e) => e.target.select()} onChange={(e) => { const v = e.target.value.replace(/\D/g, ''); setDraft(v); if (v) setCopies(Math.min(200, Math.max(1, Number(v)))); }} onBlur={() => setDraft(null)} className="h-10 w-12 bg-transparent text-center text-[15px] font-semibold tabular-nums outline-none" />
                <button type="button" onClick={() => set(copies + 1)} disabled={copies >= 200} aria-label="One more" className={stepper}><Plus size={16} /></button>
              </div>
            </div>
          </div>
        </div>
        <div className="flex gap-2 border-t border-border/70 px-5 py-3.5 sm:px-6">
          <button type="button" onClick={savePdf} disabled={saving} className={cn(quiet, 'border border-border hover:bg-muted')}><FileDown size={16} aria-hidden="true" /> {saving ? 'Saving…' : 'PDF'}</button>
          <button type="button" onClick={print} className={cn(quiet, 'flex-1 bg-gradient-to-br from-sky-500 to-blue-600 font-semibold text-white shadow-[0_14px_28px_-16px_rgba(37,99,235,0.95)] hover:brightness-[1.07]')}><Printer size={17} aria-hidden="true" /> Print {copies === 1 ? 'label' : `${copies} labels`}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
