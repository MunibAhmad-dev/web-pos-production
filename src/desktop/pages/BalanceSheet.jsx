import { api } from '../api';
import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion } from 'framer-motion';
import { DatePickerInput } from '../ui/date-picker-input';
import { useNotifications } from '../hooks/useNotifications';
import { Loader2, X, FileSpreadsheet, FileText, Printer, AlertCircle, ReceiptText, RefreshCw, ChevronDown, Moon, Info, } from 'lucide-react';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, } from '../ui/dropdown-menu';
import { cn } from '../lib/utils';
import dayjs from '../lib/dates';
import { balancePaper } from '../lib/balancePaper';
import { download } from '../reports';
import { useReloadOn } from '../records';
import { useStoreFeatures } from '@/hooks/useStoreFeatures';

// ─── Helpers ──────────────────────────────────────────────────────────────────
const money = (n) => Math.abs(Math.round(Number(n) || 0)).toLocaleString('en-PK');
const pct = (part, whole) => (whole > 0 ? Math.min(100, Math.round((Math.max(0, part) / whole) * 100)) : 0);
const EASE = [0.22, 1, 0.36, 1];
const rise = { hidden: { opacity: 0, y: 12 }, show: (i = 0) => ({ opacity: 1, y: 0, transition: { duration: 0.5, ease: EASE, delay: i * 0.05 } }) };

/** "Rs 1,234,567" with a quieter currency label; negatives get a real minus. */
function Money({ value, className, small }) {
    return (<span className={cn('tabular-nums tracking-tight', className)}>
      {Number(value) < 0 && '−'}<span className={cn('mr-1 font-normal opacity-55', small)}>Rs</span>{money(value)}
    </span>);
}

/** One line on the statement: label, optional caption, amount, share bar. */
function Line({ label, caption, value, share, tone = 'neutral', sub }) {
    return (<div className={cn('py-3', sub && 'py-1.5 pl-4')}>
      <div className="flex items-baseline justify-between gap-4">
        <div className="min-w-0">
          <p className={cn('truncate', sub ? 'text-[12.5px] text-muted-foreground' : 'text-[14px] font-medium')}>{label}</p>
          {caption && <p className="text-[12px] text-muted-foreground">{caption}</p>}
        </div>
        <p className={cn('shrink-0 tabular-nums', sub ? 'text-[12.5px] text-muted-foreground' : 'text-[15px] font-semibold', tone === 'owe' && 'text-rose-600 dark:text-rose-400', tone === 'good' && 'text-emerald-600 dark:text-emerald-400', tone === 'bad' && 'text-rose-600 dark:text-rose-400')}>
          {value < 0 && '−'}Rs {money(value)}
        </p>
      </div>
      {share !== undefined && !sub && (<div className="mt-2 flex items-center gap-3">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-muted">
            <motion.div className={cn('h-full rounded-full', tone === 'owe' ? 'bg-rose-500/70' : 'bg-foreground/80')} initial={{ width: 0 }} animate={{ width: `${share}%` }} transition={{ duration: 0.8, ease: EASE }}/>
          </div>
          <span className="w-9 text-right text-[11.5px] tabular-nums text-muted-foreground">{share}%</span>
        </div>)}
    </div>);
}

/** Premium dialog shell (Zakat, Sales tax). */
function Sheet({ open, onClose, eyebrow, title, subtitle, children, footer }) {
    useEffect(() => {
        if (!open)
            return undefined;
        const k = (e) => { if (e.key === 'Escape')
            onClose(); };
        window.addEventListener('keydown', k);
        return () => window.removeEventListener('keydown', k);
    }, [open, onClose]);
    if (!open)
        return null;
    return createPortal(<motion.div className="fixed inset-0 z-[60] flex items-center justify-center p-4" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
          <motion.div className="absolute inset-0 bg-black/40 backdrop-blur-[6px]" onClick={onClose}/>
          <motion.div role="dialog" aria-label={title} className="relative flex max-h-[90vh] w-full max-w-[520px] flex-col overflow-hidden rounded-[28px] border border-border/60 bg-background shadow-[0_40px_100px_-30px_rgba(0,0,0,0.55)]" initial={{ y: 18, scale: 0.98, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} exit={{ y: 10, scale: 0.98, opacity: 0 }} transition={{ duration: 0.32, ease: EASE }}>
            <div className="flex items-start justify-between gap-3 px-7 pt-7">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{eyebrow}</p>
                <p className="mt-1 text-[20px] font-semibold tracking-tight">{title}</p>
                {subtitle && <p className="mt-0.5 text-[13px] text-muted-foreground">{subtitle}</p>}
              </div>
              <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 -mt-1 h-9 w-9 rounded-full flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground">
                <X size={17}/>
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-7 pb-2 pt-6">{children}</div>
            <div className="flex items-center justify-end gap-2 border-t border-border/50 px-7 py-4">{footer}</div>
          </motion.div>
        </motion.div>, document.body);
}

const fieldLabel = 'text-[12px] font-medium text-muted-foreground';
const fieldInput = 'h-11 w-full rounded-[0.75rem] border border-input bg-background px-3.5 text-[14px] outline-hidden transition focus:border-foreground/30 focus:ring-4 focus:ring-foreground/[0.06]';
const primaryBtn = 'h-11 rounded-full bg-foreground px-6 text-[14px] font-semibold text-background transition active:scale-[0.98] disabled:opacity-40 inline-flex items-center gap-2';
const ghostBtn = 'h-11 rounded-full px-5 text-[14px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground';

function Toggle({ checked, onChange, title, text }) {
    return (<button type="button" onClick={() => onChange(!checked)} className="flex w-full items-start gap-3 rounded-[1rem] border border-border/60 p-4 text-left transition hover:bg-muted/40">
      <span className={cn('mt-0.5 inline-flex h-5 w-9 shrink-0 items-center rounded-full p-0.5 transition', checked ? 'bg-foreground' : 'bg-muted-foreground/25')}>
        <span className={cn('h-4 w-4 rounded-full bg-background shadow-sm transition', checked && 'translate-x-4')}/>
      </span>
      <span>
        <span className="block text-[13.5px] font-semibold">{title}</span>
        <span className="mt-0.5 block text-[12.5px] text-muted-foreground">{text}</span>
      </span>
    </button>);
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function BalanceSheet() {
    const { addNotification } = useNotifications();
    const [data, setData] = useState(null);
    const [accounts, setAccounts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [range, setRange] = useState('month');
    const [appliedRange, setAppliedRange] = useState('month');
    const [customFrom, setCustomFrom] = useState('');
    const [customTo, setCustomTo] = useState('');
    const [appliedCustomFrom, setAppliedCustomFrom] = useState('');
    const [appliedCustomTo, setAppliedCustomTo] = useState('');

    // Zakat state
    const [showZakat, setShowZakat] = useState(false);
    const [nisab, setNisab] = useState(100000);
    const [zakatFrom, setZakatFrom] = useState(dayjs().subtract(1, 'year').format('YYYY-MM-DD'));
    const [zakatTo, setZakatTo] = useState(dayjs().format('YYYY-MM-DD'));
    const [zakatData, setZakatData] = useState(null);
    const [zakatLoading, setZakatLoading] = useState(false);
    const [recalculating, setRecalculating] = useState(false);

    // Sales-Tax (FBR) export state
    const { fbr: fbrEnabled } = useStoreFeatures();
    const [showTaxExport, setShowTaxExport] = useState(false);
    const [taxFrom, setTaxFrom] = useState(dayjs().startOf('month').format('YYYY-MM-DD'));
    const [taxTo, setTaxTo] = useState(dayjs().endOf('month').format('YYYY-MM-DD'));
    const [taxRate, setTaxRate] = useState(18);
    const [pricesIncludeTax, setPricesIncludeTax] = useState(true);
    const [taxStrn, setTaxStrn] = useState('');
    const [taxNtn, setTaxNtn] = useState('');
    const [applyFurtherTax, setApplyFurtherTax] = useState(false);
    const [taxExporting, setTaxExporting] = useState(false);

    const [shop, setShop] = useState('');

    const fetchSeqRef = useRef(0);

    // ── Derived numbers ────────────────────────────────────────────────────────
    const cashTotal = useMemo(() => accounts.reduce((s, a) => s + (a.current_balance || 0), 0), [accounts]);

    const totalCurrentAssets = useMemo(() => cashTotal + (data?.inventoryValue || 0) + (data?.receivables || 0), [cashTotal, data]);

    const totalLiabilities = data?.payables || 0;
    const totalEquity = totalCurrentAssets - totalLiabilities;
    const retainedEarnings = data?.netProfit || 0;
    // Not held at zero as on the desktop: then the lines above it wouldn't add up to the total
    const ownersCapital = totalEquity - retainedEarnings;
    const capitalLabel = ownersCapital < -0.5 ? 'Taken out or lost before' : "Owner's capital";
    const grossProfit = (data?.revenue || 0) - (data?.cogs || 0);
    // These books always balance; the real warning sign is owing more than you own.
    const isBalanced = data ? totalEquity >= 0 : false;
    const currentRatio = totalLiabilities > 0 ? totalCurrentAssets / totalLiabilities : null;
    const profitMargin = data && data.revenue > 0 ? Math.round((data.netProfit / data.revenue) * 1000) / 10 : null;
    const workingCapital = totalCurrentAssets - totalLiabilities;
    // Meaningless (and misleadingly 'low risk') when equity is zero or negative.
    const debtToEquity = totalEquity > 0 ? totalLiabilities / totalEquity : null;

    // Zakat
    const zSource = zakatData || data;
    const zakatRate = Number(zSource?.zakatRate ?? 0.025);
    const zakatGross = Number(zSource?.zakatableAssetsGross ?? ((zSource?.inventoryValue || 0) + (zSource?.receivables || 0)));
    const zakatNet = Number(zSource?.zakatableAssetsNet ?? Math.max(0, zakatGross - (zSource?.payables || 0)));
    const zakatDue = zakatNet * zakatRate;

    const periodLabel = useMemo(() => {
        if (appliedRange === 'today')
            return dayjs().format('D MMM YYYY');
        if (appliedRange === 'week')
            return 'last 7 days';
        if (appliedRange === 'month')
            return 'last 30 days';
        if (appliedRange === 'year')
            return `year ${dayjs().year()}`;
        if (appliedRange === 'custom' && appliedCustomFrom && appliedCustomTo)
            return `${dayjs(appliedCustomFrom).format('D MMM YYYY')} to ${dayjs(appliedCustomTo).format('D MMM YYYY')}`;
        return 'all time';
    }, [appliedRange, appliedCustomFrom, appliedCustomTo]);

    // Dues can be worked out for a past day; money in hand and stock are only known as they are now
    const pastNote = appliedRange === 'custom' && appliedCustomTo && appliedCustomTo < dayjs().format('YYYY-MM-DD')
        ? `Customer and vendor dues are as of ${dayjs(appliedCustomTo).format('D MMM YYYY')}. Cash and stock are as they are today.` : '';

    // ── Data loading ───────────────────────────────────────────────────────────
    useEffect(() => {
        loadData();
        loadAccounts();
    }, [appliedRange, appliedCustomFrom, appliedCustomTo]);

    const loadData = async () => {
        const seq = ++fetchSeqRef.current;
        setLoading(true);
        setError(null);
        try {
            const fmtD = (d) => d.format('YYYY-MM-DD HH:mm:ss');
            let startDate;
            let endDate = dayjs().endOf('day').toISOString();
            if (appliedRange === 'today')
                startDate = fmtD(dayjs().startOf('day'));
            else if (appliedRange === 'week')
                startDate = fmtD(dayjs().subtract(6, 'day').startOf('day'));
            else if (appliedRange === 'month')
                startDate = fmtD(dayjs().subtract(29, 'day').startOf('day'));
            else if (appliedRange === 'year')
                startDate = fmtD(dayjs().startOf('year'));
            else if (appliedRange === 'custom') {
                startDate = appliedCustomFrom ? `${appliedCustomFrom} 00:00:00` : undefined;
                endDate = appliedCustomTo ? `${appliedCustomTo} 23:59:59` : endDate;
            }
            const res = await api.getBalanceSheet({ startDate, endDate });
            if (seq !== fetchSeqRef.current)
                return;
            if (res.success)
                setData(res.data);
            else
                setError(res.error || 'Failed to load balance sheet.');
        }
        catch (e) {
            if (seq === fetchSeqRef.current)
                setError(e?.message || 'Failed to load balance sheet.');
        }
        finally {
            if (seq === fetchSeqRef.current)
                setLoading(false);
        }
    };

    // Bills, payments and stock changed here or on another device
    useReloadOn(['sale', 'sale_item', 'sale_return', 'sale_return_item', 'customer_payment', 'customer_khata', 'customer_khata_payment', 'product', 'purchase', 'purchase_return', 'vendor_payment', 'vendor_khata', 'vendor_khata_payment', 'expense', 'account', 'account_txn'], () => { loadData(); loadAccounts(); });

    const loadAccounts = async () => {
        try {
            const res = await api.getAccounts();
            if (res?.success && Array.isArray(res.data?.accounts))
                setAccounts(res.data.accounts);
        }
        catch { /* non-critical */ }
    };

    const fetchZakatData = async () => {
        if (zakatFrom && zakatTo && zakatFrom > zakatTo) {
            addNotification('Date Range', 'Start date cannot be after end date.', 'warning');
            return;
        }
        setZakatLoading(true);
        try {
            const res = await api.getBalanceSheet({
                startDate: `${zakatFrom} 00:00:00`,
                endDate: `${zakatTo} 23:59:59`,
            });
            if (res.success)
                setZakatData(res.data);
        }
        finally {
            setZakatLoading(false);
        }
    };

    useEffect(() => { if (showZakat && !zakatData)
        fetchZakatData(); }, [showZakat]);

    // Prefill the seller's tax profile (STRN/NTN/rate) from settings.
    useEffect(() => {
        (async () => {
            try {
                const res = await api.getSettings();
                const s = res?.data || {};
                setShop(s.store_name || '');
                if (s.sales_tax_rate != null && !Number.isNaN(Number(s.sales_tax_rate)))
                    setTaxRate(Number(s.sales_tax_rate));
                if (s.prices_include_tax != null)
                    setPricesIncludeTax(!!Number(s.prices_include_tax));
                if (s.tax_strn)
                    setTaxStrn(String(s.tax_strn));
                if (s.tax_ntn)
                    setTaxNtn(String(s.tax_ntn));
            }
            catch { /* non-critical */ }
        })();
    }, []);

    // ── Excel Export ───────────────────────────────────────────────────────────
    const exportExcel = async () => {
        if (!data)
            return;
        const XLSX = await import('xlsx');
        const r2 = (n) => Math.round(Number(n) * 100) / 100;
        const wb = XLSX.utils.book_new();

        // Balance Sheet sheet
        const bsRows = [
            [`${shop || 'OsaTech POS'}: Balance Sheet`],
            ['Period:', periodLabel],
            ['Generated:', dayjs().format('D MMM YYYY, HH:mm')],
            [],
            ['ASSETS', 'Amount (Rs.)'],
            ['Current Assets', ''],
            ['  Cash & Bank Accounts', cashTotal],
            ['  Accounts Receivable (Customer Dues)', data.receivables],
            ['  Inventory / Stock Value', data.inventoryValue],
            ['  ─────────────────────────────', ''],
            ['  Total Current Assets', totalCurrentAssets],
            [],
            ['TOTAL ASSETS', totalCurrentAssets],
            [],
            ['LIABILITIES & EQUITY', ''],
            ['Current Liabilities', ''],
            ['  Accounts Payable (Vendor Dues)', data.payables],
            ['  ─────────────────────────────', ''],
            ['  Total Liabilities', totalLiabilities],
            [],
            ["Owner's Equity", ''],
            ['  Net Profit / (Loss) for Period', retainedEarnings],
            [`  ${capitalLabel}`, ownersCapital],
            ['  ─────────────────────────────', ''],
            ['  Total Equity', totalEquity],
            [],
            ['TOTAL LIABILITIES + EQUITY', totalLiabilities + totalEquity],
            [],
            isBalanced ? ['What you own covers what you owe', ''] : ['You owe more than you own by', -totalEquity],
            [],
            ['INCOME STATEMENT', ''],
            ['Sales (after returns)', data.revenue],
            ['Cost of Goods Sold (COGS)', data.cogs],
            ['Gross Profit', grossProfit],
            ['Operating Expenses', data.expenses],
            ['Net Profit / (Loss)', data.netProfit],
            [],
            ['FINANCIAL RATIOS', ''],
            ['Current Ratio', currentRatio !== null ? +currentRatio.toFixed(2) : 'N/A'],
            ['Profit Margin (%)', profitMargin !== null ? +(profitMargin.toFixed(1)) : 'N/A'],
            ['Working Capital', workingCapital],
            ['Debt-to-Equity Ratio', debtToEquity !== null ? +debtToEquity.toFixed(2) : 'N/A'],
        ];

        const ws = XLSX.utils.aoa_to_sheet(bsRows.map((r) => r.map((v) => (typeof v === 'number' ? r2(v) : v))));
        ws['!cols'] = [{ wch: 42 }, { wch: 22 }];

        XLSX.utils.book_append_sheet(wb, ws, 'Balance Sheet');

        // Payment Methods sheet
        if (data.paymentStats.length > 0) {
            const paidTotal = data.paymentStats.reduce((t, s) => t + s.revenue, 0);
            const pmRows = [
                ['Payment Methods Breakdown'],
                ['Period:', periodLabel],
                [],
                ['Method', 'Revenue (Rs.)', 'Transactions', '% of Total'],
                ...data.paymentStats.map(s => [
                    s.payment_method,
                    r2(s.revenue),
                    s.count,
                    paidTotal > 0 ? +((s.revenue / paidTotal) * 100).toFixed(1) : 0,
                ]),
            ];
            const ws2 = XLSX.utils.aoa_to_sheet(pmRows);
            ws2['!cols'] = [{ wch: 20 }, { wch: 18 }, { wch: 16 }, { wch: 14 }];
            XLSX.utils.book_append_sheet(wb, ws2, 'Payment Methods');
        }

        // Accounts / Cash sheet
        if (accounts.length > 0) {
            const acRows = [
                ['Cash & Bank Accounts'],
                [],
                ['Account Name', 'Type', 'Balance (Rs.)'],
                ...accounts.map(a => [a.name, a.type, r2(a.current_balance)]),
                [],
                ['TOTAL', '', r2(cashTotal)],
            ];
            const ws3 = XLSX.utils.aoa_to_sheet(acRows);
            ws3['!cols'] = [{ wch: 28 }, { wch: 15 }, { wch: 18 }];
            XLSX.utils.book_append_sheet(wb, ws3, 'Cash & Bank');
        }

        download(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }), `balance-sheet-${dayjs().format('YYYY-MM-DD')}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        addNotification('Balance sheet', 'Excel file downloaded.', 'success');
    };

    const paper = () => balancePaper({
        shop: shop || 'Balance sheet', period: periodLabel, printed: dayjs().format('D MMM YYYY, h:mm A'), note: pastNote, accounts, cash: cashTotal, data,
        assets: totalCurrentAssets, equity: totalEquity, capital: ownersCapital, capitalLabel, gross: grossProfit,
    });
    const savePdf = async () => {
        const res = await api.saveInvoicePdf(paper());
        addNotification('Balance sheet', res?.success ? 'PDF downloaded.' : res?.error || 'Could not make the PDF.', res?.success ? 'success' : 'error');
    };

    // ── Error state ────────────────────────────────────────────────────────────
    if (!loading && error && !data) {
        return (<div className="flex flex-col items-center justify-center h-[60vh] gap-3 text-center px-6">
        <AlertCircle size={32} className="text-rose-500"/>
        <p className="text-[15px] font-semibold text-foreground">Couldn't load the balance sheet</p>
        <p className="text-[13px] text-muted-foreground max-w-md break-words">{error}</p>
        <button type="button" className="mt-2 h-10 rounded-full border border-border/70 px-5 text-[13.5px] font-medium hover:bg-muted" onClick={loadData}>Try again</button>
      </div>);
    }

    // ── Sales-Tax (FBR Annex-C) Export ───────────────────────────────────────────
    const exportSalesTax = async () => {
        if (taxFrom && taxTo && taxFrom > taxTo) {
            addNotification('Date Range', 'Start date cannot be after end date.', 'warning');
            return;
        }
        setTaxExporting(true);
        try {
            const res = await api.getSalesTaxExport({
                startDate: `${taxFrom} 00:00:00`,
                endDate: `${taxTo} 23:59:59`,
            });
            if (!res?.success || !res.data) {
                addNotification('Export Failed', res?.error || 'Could not load sales data.', 'error');
                return;
            }
            const rows = res.data.rows || [];
            const earlier = res.data.earlier || []; // goods returned now from bills of an earlier period
            const seller = res.data.seller || {};
            if (rows.length === 0 && earlier.length === 0) {
                addNotification('No Sales', 'No taxable sales found in the selected period.', 'warning');
                return;
            }

            // Persist the seller tax profile so it's remembered next time.
            const profile = { tax_strn: taxStrn, tax_ntn: taxNtn, sales_tax_rate: taxRate, prices_include_tax: Number(pricesIncludeTax) };
            const saved = (await api.getSettings())?.data || {};
            if (Object.entries(profile).some(([k, v]) => String(saved[k] ?? '') !== String(v)))
                api.updateSettings(profile);

            const rate = Number(taxRate) || 0;
            const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

            let sr = 0;
            let tValExcl = 0, tTax = 0, tFurther = 0, tIncl = 0;
            const invoiceSet = new Set();

            const dataRows = rows.map((row) => {
                sr++;
                invoiceSet.add(row.sale_id);
                const qty = Number(row.quantity) || 0;
                const unitPrice = Number(row.price) || 0;
                const gross = Number(row.amount) || 0; // what the customer paid for this line: bill discount and returned goods taken off
                let valueExcl, salesTax, rateExcl;
                if (pricesIncludeTax) {
                    valueExcl = gross / (1 + rate / 100);
                    salesTax = gross - valueExcl;
                    rateExcl = unitPrice / (1 + rate / 100);
                }
                else {
                    valueExcl = gross;
                    salesTax = gross * (rate / 100);
                    rateExcl = unitPrice;
                }
                const furtherTax = applyFurtherTax ? valueExcl * 0.04 : 0;
                const valueIncl = valueExcl + salesTax + furtherTax;

                tValExcl += valueExcl;
                tTax += salesTax;
                tFurther += furtherTax;
                tIncl += valueIncl;

                const invDate = dayjs(row.date).format('DD-MM-YYYY');
                const invNo = row.invoice; // same number as the bill and the Invoices page
                const buyerType = row.customer_name === 'Walk-in Customer' ? 'Unregistered' : '';

                return [
                    sr, invNo, invDate, row.customer_name, buyerType,
                    '', '', '', // Buyer STRN/NTN, Buyer CNIC, HS Code — fill if applicable
                    row.product_name, row.unit || '', qty,
                    r2(rateExcl), r2(valueExcl), rate, r2(salesTax), r2(furtherTax), r2(valueIncl),
                ];
            });

            // Tax to take back on goods returned in this period from bills that an earlier report already covered.
            const split = (gross) => { const excl = pricesIncludeTax ? gross / (1 + rate / 100) : gross; const st = pricesIncludeTax ? gross - excl : gross * (rate / 100); return { excl, st }; };
            let backExcl = 0, backTax = 0;
            const earlierRows = earlier.map((x, i) => {
                const { excl, st } = split(Number(x.amount) || 0); backExcl += excl; backTax += st;
                return [i + 1, x.invoice, dayjs(x.date).format('DD-MM-YYYY'), dayjs(x.returned_on).format('DD-MM-YYYY'), x.customer_name, x.product_name, x.unit || '', Number(x.quantity) || 0, r2(excl), r2(st), r2(excl + st)];
            });

            const header = [
                ['Sales Tax Report — FBR Annex-C (Sales) Format'],
                ['Seller', seller.store_name || ''],
                ['Address', seller.store_address || ''],
                ['STRN', taxStrn || seller.tax_strn || '', '', 'NTN', taxNtn || seller.tax_ntn || ''],
                ['Period', `${dayjs(taxFrom).format('DD-MM-YYYY')} to ${dayjs(taxTo).format('DD-MM-YYYY')}`],
                ['Sales Tax Rate', `${rate}%`, '', 'Prices include tax', pricesIncludeTax ? 'Yes' : 'No'],
                ['Further Tax (4%)', applyFurtherTax ? 'Applied to unregistered buyers' : 'Not applied'],
                ['Generated', dayjs().format('DD-MM-YYYY HH:mm')],
                [],
                [
                    'Sr.', 'Invoice No', 'Invoice Date', 'Buyer Name', 'Buyer Type',
                    'Buyer STRN/NTN', 'Buyer CNIC', 'HS Code', 'Product Description', 'UoM', 'Quantity',
                    'Rate (excl. tax)', 'Value Excl. Tax (Rs.)', 'Sales Tax Rate (%)',
                    'Sales Tax (Rs.)', 'Further Tax (Rs.)', 'Value Incl. Tax (Rs.)',
                ],
            ];

            const totalsRow = [
                '', '', '', '', '', '', '', '', 'TOTAL', '', '',
                '', r2(tValExcl), '', r2(tTax), r2(tFurther), r2(tIncl),
            ];

            const columnHeader = header[header.length - 1]; // the table column-title row

            // Large datasets (e.g. several years) overflow SheetJS's xlsx writer
            // ("Invalid array length"). Fall back to CSV — handles any size AND is the
            // exact format FBR IRIS bulk-upload expects (DD-MM-YYYY, no thousands sep).
            const MAX_XLSX_ROWS = 50000;
            if (dataRows.length > MAX_XLSX_ROWS) {
                const esc = (v) => { const s = String(v ?? ''); return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
                const csv = [columnHeader, ...dataRows, totalsRow].map(r => r.map(esc).join(',')).join('\r\n');
                download(`\uFEFF${csv}`, `sales-tax-${taxFrom}_to_${taxTo}.csv`, 'text/csv;charset=utf-8');
                addNotification('Export Ready (CSV)', `${dataRows.length.toLocaleString()} line items across ${invoiceSet.size.toLocaleString()} invoice(s) — exported as CSV (FBR-compatible) due to size.`, 'success');
                setShowTaxExport(false);
                return;
            }

            const XLSX = await import('xlsx');
            const aoa = [...header, ...dataRows, [], totalsRow];
            const ws = XLSX.utils.aoa_to_sheet(aoa);
            ws['!cols'] = [
                { wch: 5 }, { wch: 22 }, { wch: 13 }, { wch: 24 }, { wch: 13 },
                { wch: 16 }, { wch: 16 }, { wch: 12 }, { wch: 30 }, { wch: 8 }, { wch: 9 },
                { wch: 14 }, { wch: 18 }, { wch: 13 }, { wch: 14 }, { wch: 14 }, { wch: 18 },
            ];

            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, 'Annex-C (Sales)');

            // Summary sheet
            const summary = [
                ['Sales Tax Summary'],
                ['Period', `${dayjs(taxFrom).format('DD-MM-YYYY')} to ${dayjs(taxTo).format('DD-MM-YYYY')}`],
                [],
                ['Total Invoices', invoiceSet.size],
                ['Total Line Items', dataRows.length],
                ['Total Taxable Value (Excl. Tax)', r2(tValExcl)],
                [`Output Sales Tax (${rate}%)`, r2(tTax)],
                ['Further Tax (4%)', r2(tFurther)],
                ['Total Value (Incl. Tax)', r2(tIncl)],
                [],
                ['Already taken off: discounts given on bills', r2(Number(res.data.discounts) || 0)],
                ['Already taken off: goods returned from these bills', r2(Number(res.data.returns) || 0)],
                ...(earlierRows.length ? [
                  ['Goods returned from earlier bills (excl. tax)', r2(-backExcl)],
                  [`Sales tax on those returns (${rate}%)`, r2(-backTax)],
                  ['Output Sales Tax after those returns', r2(tTax - backTax)],
                ] : []),
                [],
                ['Note', 'HS Code, Buyer STRN/NTN and CNIC are blank where the POS does not capture them — fill before filing on IRIS.'],
                ['Note', 'Dates use DD-MM-YYYY and amounts carry no thousands separators, per FBR upload requirements.'],
            ];
            const ws2 = XLSX.utils.aoa_to_sheet(summary);
            ws2['!cols'] = [{ wch: 36 }, { wch: 60 }];
            XLSX.utils.book_append_sheet(wb, ws2, 'Summary');
            if (earlierRows.length) {
              const ws3 = XLSX.utils.aoa_to_sheet([
                ['Goods returned in this period from bills made before it'], ['The sheet of sales does not include these. Report them as credit notes.'], [],
                ['Sr.', 'Invoice No', 'Invoice Date', 'Returned On', 'Buyer Name', 'Product Description', 'UoM', 'Quantity', 'Value Excl. Tax (Rs.)', 'Sales Tax (Rs.)', 'Value Incl. Tax (Rs.)'],
                ...earlierRows,
              ]);
              ws3['!cols'] = [{ wch: 5 }, { wch: 22 }, { wch: 13 }, { wch: 13 }, { wch: 24 }, { wch: 30 }, { wch: 8 }, { wch: 9 }, { wch: 18 }, { wch: 14 }, { wch: 18 }];
              XLSX.utils.book_append_sheet(wb, ws3, 'Returns of earlier bills');
            }

            download(XLSX.write(wb, { bookType: 'xlsx', type: 'array' }), `sales-tax-${taxFrom}_to_${taxTo}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');

            addNotification('Export Ready', `Sales-tax workbook for ${invoiceSet.size} invoice(s) downloaded.`, 'success');
            setShowTaxExport(false);
        }
        catch (e) {
            addNotification('Export Failed', e?.message || 'Something went wrong.', 'error');
        }
        finally {
            setTaxExporting(false);
        }
    };

    // ── Loading state ──────────────────────────────────────────────────────────
    if (!data) {
        return (<div className="mx-auto w-full max-w-[1180px] space-y-8 pb-16 pt-2 animate-pulse">
        <div className="space-y-3"><div className="h-3 w-40 rounded bg-muted"/><div className="h-14 w-80 rounded-lg bg-muted"/><div className="h-3 w-64 rounded bg-muted"/></div>
        <div className="h-3 w-full rounded-full bg-muted"/>
        <div className="grid gap-5 lg:grid-cols-2">{[0, 1].map(i => <div key={i} className="h-80 rounded-[24px] bg-muted"/>)}</div>
        <div className="h-64 rounded-[24px] bg-muted"/>
      </div>);
    }

    // ── Render ─────────────────────────────────────────────────────────────────
    const assets = totalCurrentAssets;
    const comp = [
        { key: 'cash', label: 'Cash & bank', value: cashTotal, cls: 'bg-foreground' },
        { key: 'recv', label: 'Customer dues', value: data.receivables, cls: 'bg-foreground/55' },
        { key: 'stock', label: 'Stock at cost', value: data.inventoryValue, cls: 'bg-foreground/25' },
    ];
    const compTotal = comp.reduce((s, c) => s + Math.max(0, c.value), 0) || 1;
    const owePct = assets > 0 ? Math.min(100, (totalLiabilities / assets) * 100) : (totalLiabilities > 0 ? 100 : 0);
    const grossMargin = data.revenue > 0 ? (grossProfit / data.revenue) * 100 : null;
    const wfMax = Math.max(data.revenue, data.cogs, Math.abs(grossProfit), data.expenses, Math.abs(data.netProfit), 1);
    const PERIODS = [
        { key: 'today', label: 'Today' }, { key: 'week', label: '7 days' }, { key: 'month', label: '30 days' },
        { key: 'year', label: 'This year' }, { key: 'custom', label: 'Custom' },
    ];
    const pickPeriod = (r) => {
        setRange(r);
        if (r !== 'custom') {
            setAppliedRange(r);
        }
    };
    const recalc = async () => {
        setRecalculating(true);
        try {
            await api.clearReportCache();
            await Promise.all([loadData(), loadAccounts()]);
            addNotification('Recalculated', 'Up to date with the counter PC.', 'success');
        }
        finally {
            setRecalculating(false);
        }
    };
    const health = [
        {
            label: 'Current ratio', value: currentRatio !== null ? `${currentRatio.toFixed(2)}×` : '—',
            text: currentRatio === null ? 'You owe vendors nothing right now.' : currentRatio >= 2 ? 'Healthy — you own over twice what you owe.' : currentRatio >= 1 ? 'Adequate — what you own covers what you owe.' : 'Tight — you owe more than you can quickly pay.',
            tone: currentRatio === null || currentRatio >= 2 ? 'good' : currentRatio >= 1 ? 'warn' : 'bad',
        },
        {
            label: 'Net margin', value: profitMargin !== null ? `${profitMargin.toFixed(1)}%` : '—',
            text: profitMargin === null ? 'No sales in this period.' : profitMargin >= 20 ? 'Excellent — strong profit on every sale.' : profitMargin >= 10 ? 'Good profit on sales.' : profitMargin >= 0 ? 'Thin — little profit left after costs.' : 'Loss — costs are above sales.',
            tone: profitMargin === null ? 'neutral' : profitMargin >= 10 ? 'good' : profitMargin >= 0 ? 'warn' : 'bad',
        },
        {
            label: 'Working capital', value: `${workingCapital < 0 ? '−' : ''}Rs ${money(workingCapital)}`,
            text: workingCapital >= 0 ? 'Room to pay bills and restock.' : 'Short — cash is tight.',
            tone: workingCapital >= 0 ? 'good' : 'bad',
        },
        {
            label: 'Debt to equity', value: debtToEquity !== null ? debtToEquity.toFixed(2) : '—',
            text: debtToEquity === null ? (totalEquity < 0 ? 'What you owe is more than what you own.' : 'No equity to compare yet.') : debtToEquity <= 1 ? 'Low risk — mostly your own money.' : debtToEquity <= 2 ? 'Moderate borrowing.' : 'High — a lot is owed to vendors.',
            tone: debtToEquity === null ? (totalEquity < 0 ? 'bad' : 'neutral') : debtToEquity <= 1 ? 'good' : debtToEquity <= 2 ? 'warn' : 'bad',
        },
    ];
    const toneDot = { good: 'bg-emerald-500', warn: 'bg-amber-500', bad: 'bg-rose-500', neutral: 'bg-muted-foreground/40' };
    const methodShade = ['bg-foreground', 'bg-foreground/60', 'bg-foreground/35', 'bg-foreground/20', 'bg-foreground/10'];
    const zakatEligible = zakatNet >= nisab;
    const payTotal = data.paymentStats.reduce((sum, x) => sum + Math.max(0, Number(x.revenue) || 0), 0);

    return (<div className="mx-auto flex w-full max-w-[1180px] flex-col gap-10 pb-16 pt-2">

      {/* ── Headline ── */}
      <motion.section variants={rise} initial="hidden" animate="show" custom={0}>
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="min-w-0">
            <p className="text-[13px] font-medium text-muted-foreground">Balance sheet · {periodLabel}</p>
            <p className="mt-4 text-[13px] text-muted-foreground">Net worth</p>
            <h1 className={cn('mt-1 text-[44px] font-semibold leading-none tracking-[-0.035em] sm:text-[58px]', totalEquity < 0 && 'text-rose-600 dark:text-rose-400')}>
              <Money value={totalEquity} small="text-[26px] sm:text-[30px]"/>
            </h1>
            <p className="mt-3 text-[13.5px] text-muted-foreground">
              You own <span className="font-semibold text-foreground tabular-nums">Rs {money(assets)}</span>
              <span className="mx-2 opacity-40">·</span>
              you owe <span className="font-semibold text-foreground tabular-nums">Rs {money(totalLiabilities)}</span>
            </p>
          </div>

          <div className="flex w-full flex-col items-start gap-3 sm:ml-auto sm:w-auto sm:items-end">
            <div className="flex max-w-full flex-wrap items-center gap-2">
              <button type="button" onClick={() => setShowZakat(true)} className="h-10 whitespace-nowrap rounded-full border border-border/70 px-4 text-[13.5px] font-medium hover:bg-muted inline-flex items-center gap-2">
                <Moon size={15}/> Zakat
              </button>
              {fbrEnabled && (<button type="button" onClick={() => setShowTaxExport(true)} className="h-10 whitespace-nowrap rounded-full border border-border/70 px-4 text-[13.5px] font-medium hover:bg-muted inline-flex items-center gap-2">
                  <ReceiptText size={15}/> Sales tax
                </button>)}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="h-10 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background inline-flex items-center gap-2 shadow-[0_8px_20px_-10px_rgba(0,0,0,0.5)]">
                    Export <ChevronDown size={15}/>
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-52 rounded-xl">
                  <DropdownMenuItem onClick={exportExcel}><FileSpreadsheet size={14} className="mr-2"/>Excel workbook</DropdownMenuItem>
                  <DropdownMenuItem onClick={savePdf}><FileText size={14} className="mr-2"/>PDF</DropdownMenuItem>
                  <DropdownMenuItem onClick={() => api.printViaElectronDialog(paper())}><Printer size={14} className="mr-2"/>Print</DropdownMenuItem>
                  {fbrEnabled && <><DropdownMenuSeparator /><DropdownMenuItem onClick={() => setShowTaxExport(true)}><ReceiptText size={14} className="mr-2"/>FBR sales tax (Annex-C)</DropdownMenuItem></>}
                </DropdownMenuContent>
              </DropdownMenu>
              <button type="button" onClick={recalc} disabled={recalculating} aria-label="Recalculate" title="Recalculate from live data" className="h-10 w-10 rounded-full border border-border/70 flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
                <RefreshCw size={15} className={cn(recalculating && 'animate-spin')}/>
              </button>
            </div>
            <div className="flex max-w-full flex-wrap items-center gap-2 sm:justify-end">
              {range === 'custom' && (<>
                  <DatePickerInput className="h-8 w-[150px] rounded-full text-[12.5px]" value={customFrom} max={customTo || undefined} onChange={setCustomFrom} placeholder="From" clearable={false}/>
                  <DatePickerInput className="h-8 w-[150px] rounded-full text-[12.5px]" value={customTo} min={customFrom || undefined} onChange={setCustomTo} placeholder="To" clearable={false} align="end"/>
                  <button type="button" disabled={!customFrom || !customTo} onClick={() => { setAppliedRange('custom'); setAppliedCustomFrom(customFrom); setAppliedCustomTo(customTo); }} className="h-8 rounded-full bg-foreground px-3.5 text-[12.5px] font-semibold text-background disabled:opacity-40">Apply</button>
                </>)}
              <div className="inline-flex max-w-full overflow-x-auto rounded-full [scrollbar-width:none] bg-muted/70 p-0.5">
                {PERIODS.map(p => (<button key={p.key} type="button" onClick={() => pickPeriod(p.key)} className={cn('h-8 shrink-0 rounded-full px-3 text-[12.5px] font-medium transition-all sm:px-3.5', range === p.key ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>
                    {p.label}
                  </button>))}
              </div>
            </div>
          </div>
        </div>

        {/* composition */}
        <div className="mt-8">
          <div className="flex h-3 w-full gap-[3px] overflow-hidden rounded-full">
            {comp.map(c => (<motion.div key={c.key} className={cn('h-full first:rounded-l-full last:rounded-r-full', c.cls)} initial={{ width: 0 }} animate={{ width: `${(Math.max(0, c.value) / compTotal) * 100}%` }} transition={{ duration: 0.9, ease: EASE }}/>))}
          </div>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-transparent">
            <motion.div className="h-full rounded-full bg-rose-500/70" initial={{ width: 0 }} animate={{ width: `${owePct}%` }} transition={{ duration: 0.9, ease: EASE, delay: 0.1 }}/>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px]">
            {comp.map(c => (<span key={c.key} className="flex items-center gap-2 text-muted-foreground">
                <span className={cn('h-2 w-2 rounded-full', c.cls)}/> {c.label}
                <span className="font-semibold text-foreground tabular-nums">{c.value < 0 && '−'}Rs {money(c.value)}</span>
              </span>))}
            <span className="flex items-center gap-2 text-muted-foreground">
              <span className="h-2 w-2 rounded-full bg-rose-500/70"/> Owed to vendors
              <span className="font-semibold text-foreground tabular-nums">Rs {money(totalLiabilities)}</span>
            </span>
            <span className={cn('ml-auto inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px] font-medium', isBalanced ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300' : 'bg-amber-500/12 text-amber-700 dark:text-amber-300')}>
              {isBalanced ? 'What you own covers what you owe' : 'You owe more than you own — review accounts'}
            </span>
          </div>
          {pastNote && <p className="mt-3 text-[12.5px] text-muted-foreground">{pastNote}</p>}
        </div>
      </motion.section>

      {/* ── Statement ── */}
      <section className="grid gap-5 lg:grid-cols-2">
        <motion.div variants={rise} initial="hidden" animate="show" custom={1} className="flex flex-col rounded-[24px] border border-border/60 bg-card">
          <div className="px-6 pt-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Assets</p>
            <p className="mt-1 text-[17px] font-semibold tracking-tight">What you own</p>
          </div>
          <div className="flex-1 divide-y divide-border/50 px-6 pt-2">
            <div>
              <Line label="Cash & bank" caption={`${accounts.length} account${accounts.length === 1 ? '' : 's'}`} value={cashTotal} share={pct(cashTotal, assets)}/>
              {accounts.length > 0 && (<div className="-mt-1 pb-2">
                  {accounts.map(a => <Line key={a.id} sub label={a.name} value={Number(a.current_balance) || 0}/>)}
                </div>)}
            </div>
            <Line label="Customer dues" caption="Money customers still owe you" value={data.receivables} share={pct(data.receivables, assets)}/>
            <Line label="Stock" caption="Goods on the shelf, at what you paid" value={data.inventoryValue} share={pct(data.inventoryValue, assets)}/>
          </div>
          <div className="mx-6 mb-6 mt-2 flex items-baseline justify-between rounded-2xl bg-muted/50 px-5 py-4">
            <p className="text-[14px] font-semibold">Total assets</p>
            <p className="text-[22px] font-semibold tracking-tight"><Money value={assets} small="text-[14px]"/></p>
          </div>
        </motion.div>

        <motion.div variants={rise} initial="hidden" animate="show" custom={2} className="flex flex-col rounded-[24px] border border-border/60 bg-card">
          <div className="px-6 pt-6">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Liabilities &amp; equity</p>
            <p className="mt-1 text-[17px] font-semibold tracking-tight">What you owe, and what's yours</p>
          </div>
          <div className="flex-1 divide-y divide-border/50 px-6 pt-2">
            <Line label="Vendor dues" caption="Unpaid purchase bills" value={data.payables} share={pct(data.payables, assets)} tone={data.payables > 0 ? 'owe' : 'neutral'}/>
            <div className="pt-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Owner's equity</p>
              <Line label="Profit this period" caption={periodLabel} value={retainedEarnings} tone={retainedEarnings >= 0 ? 'good' : 'bad'}/>
            </div>
            <Line label={capitalLabel} caption={ownersCapital < -0.5 ? 'More left the business than was put in' : 'Everything else that is yours'} value={ownersCapital}/>
            <div className="flex items-baseline justify-between py-3">
              <p className="text-[14px] font-medium">Total equity</p>
              <p className={cn('text-[15px] font-semibold tabular-nums', totalEquity < 0 && 'text-rose-600 dark:text-rose-400')}>{totalEquity < 0 && '−'}Rs {money(totalEquity)}</p>
            </div>
          </div>
          <div className="mx-6 mb-6 mt-2 flex items-baseline justify-between rounded-2xl bg-muted/50 px-5 py-4">
            <div>
              <p className="text-[14px] font-semibold">Liabilities + equity</p>
              <p className="text-[11.5px] text-muted-foreground">Always equals total assets</p>
            </div>
            <p className="text-[22px] font-semibold tracking-tight"><Money value={totalLiabilities + totalEquity} small="text-[14px]"/></p>
          </div>
        </motion.div>
      </section>

      {/* ── Profit & loss ── */}
      <motion.section variants={rise} initial="hidden" animate="show" custom={3} className="rounded-[24px] border border-border/60 bg-card p-6 sm:p-7">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">Profit &amp; loss</p>
            <p className="mt-1 text-[17px] font-semibold tracking-tight">How sales turned into profit</p>
          </div>
          <div className="flex items-center gap-2 text-[12.5px]">
            {grossMargin !== null && <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">Gross margin <span className="font-semibold text-foreground">{grossMargin.toFixed(1)}%</span></span>}
            {profitMargin !== null && <span className="rounded-full bg-muted px-3 py-1 text-muted-foreground">Net margin <span className="font-semibold text-foreground">{profitMargin.toFixed(1)}%</span></span>}
          </div>
        </div>
        <div className="mt-6 space-y-3">
          {[
            { label: 'Sales', value: data.revenue, sign: '', cls: 'bg-foreground' },
            { label: 'Cost of goods sold', value: data.cogs, sign: '−', cls: 'bg-muted-foreground/35' },
            { label: 'Gross profit', value: grossProfit, sign: '', cls: grossProfit >= 0 ? 'bg-foreground/70' : 'bg-rose-500/70', strong: true },
            { label: 'Running expenses', value: data.expenses, sign: '−', cls: 'bg-muted-foreground/35' },
        ].map((r, i) => (<div key={r.label} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1.5 sm:grid-cols-[190px_1fr_150px]">
              <p className={cn('text-[13.5px]', r.strong ? 'font-semibold' : 'text-muted-foreground')}>{r.label}</p>
              <div className="order-last col-span-2 h-3 overflow-hidden rounded-full bg-muted/40 sm:order-none sm:col-span-1 sm:h-7 sm:rounded-lg">
                <motion.div className={cn('h-full rounded-lg', r.cls)} initial={{ width: 0 }} animate={{ width: `${Math.max(0.6, (Math.abs(r.value) / wfMax) * 100)}%` }} transition={{ duration: 0.8, ease: EASE, delay: i * 0.06 }}/>
              </div>
              <p className={cn('text-right text-[14px] tabular-nums', r.strong ? 'font-semibold' : 'text-muted-foreground')}>
                {r.sign}{r.value < 0 ? '−' : ''}Rs {money(r.value)}
              </p>
            </div>))}
        </div>
        <div className="mt-5 flex items-baseline justify-between border-t border-border/60 pt-5">
          <div>
            <p className="text-[15px] font-semibold">{data.netProfit >= 0 ? 'Net profit' : 'Net loss'}</p>
            <p className="text-[12px] text-muted-foreground">{periodLabel}</p>
          </div>
          <p className={cn('text-[34px] font-semibold tracking-tight', data.netProfit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400')}>
            <Money value={data.netProfit} small="text-[18px]"/>
          </p>
        </div>
      </motion.section>

      {/* ── Health + payment mix ── */}
      <section className="grid gap-5 lg:grid-cols-5">
        <motion.div variants={rise} initial="hidden" animate="show" custom={4} className="lg:col-span-3 grid gap-3 sm:grid-cols-2">
          {health.map(h => (<div key={h.label} className="rounded-[20px] border border-border/60 bg-card p-5">
              <div className="flex items-center justify-between">
                <p className="text-[12.5px] font-medium text-muted-foreground">{h.label}</p>
                <span className={cn('h-2 w-2 rounded-full', toneDot[h.tone])}/>
              </div>
              <p className="mt-2 text-[24px] font-semibold tracking-tight tabular-nums">{h.value}</p>
              <p className="mt-1 text-[12.5px] leading-relaxed text-muted-foreground">{h.text}</p>
            </div>))}
        </motion.div>
        <motion.div variants={rise} initial="hidden" animate="show" custom={5} className="lg:col-span-2 rounded-[20px] border border-border/60 bg-card p-6">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">How customers paid</p>
          {data.paymentStats.length === 0 ? (<p className="mt-6 text-[13px] text-muted-foreground">No sales in this period.</p>) : (<>
              <div className="mt-5 flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full">
                {data.paymentStats.map((s, i) => (<motion.div key={s.payment_method} className={cn('h-full', methodShade[i % methodShade.length])} initial={{ width: 0 }} animate={{ width: `${payTotal > 0 ? (Math.max(0, s.revenue) / payTotal) * 100 : 0}%` }} transition={{ duration: 0.8, ease: EASE }}/>))}
              </div>
              <div className="mt-5 space-y-3">
                {data.paymentStats.map((s, i) => (<div key={s.payment_method} className="flex items-center gap-3">
                    <span className={cn('h-2.5 w-2.5 shrink-0 rounded-full', methodShade[i % methodShade.length])}/>
                    <span className="flex-1 truncate text-[13.5px] font-medium">{s.payment_method || 'Other'}</span>
                    <span className="text-[12px] text-muted-foreground tabular-nums">{s.count} · {pct(s.revenue, payTotal)}%</span>
                    <span className="w-28 text-right text-[13.5px] font-semibold tabular-nums">Rs {money(s.revenue)}</span>
                  </div>))}
              </div>
            </>)}
        </motion.div>
      </section>

      {/* ── Zakat ── */}
      <Sheet open={showZakat} onClose={() => setShowZakat(false)} eyebrow="Zakat" title="Zakat on business wealth" subtitle={`${Math.round(zakatRate * 1000) / 10}% of net zakatable wealth, when it is above Nisab`} footer={<button type="button" className={primaryBtn} onClick={() => setShowZakat(false)}>Done</button>}>
        <div className="space-y-6">
          <div className="space-y-2">
            <p className={fieldLabel}>Period</p>
            <div className="flex items-center gap-2">
              <DatePickerInput className="h-11 flex-1 rounded-xl" value={zakatFrom} max={zakatTo || undefined} onChange={setZakatFrom} clearable={false}/>
              <span className="text-muted-foreground">→</span>
              <DatePickerInput className="h-11 flex-1 rounded-xl" value={zakatTo} min={zakatFrom || undefined} onChange={setZakatTo} clearable={false} align="end"/>
              <button type="button" onClick={fetchZakatData} disabled={zakatLoading} aria-label="Recalculate" className="h-11 w-11 shrink-0 rounded-xl border border-border/70 flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50">
                {zakatLoading ? <Loader2 size={15} className="animate-spin"/> : <RefreshCw size={15}/>}
              </button>
            </div>
          </div>
          <div className="space-y-2">
            <p className={fieldLabel}>Nisab threshold</p>
            <div className="relative">
              <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[14px] text-muted-foreground">Rs</span>
              <input inputMode="numeric" className={cn(fieldInput, 'pl-10 font-semibold tabular-nums')} value={nisab ? nisab.toLocaleString('en-PK') : ''} onChange={e => setNisab(Number(e.target.value.replace(/[^0-9]/g, '')) || 0)}/>
            </div>
          </div>
          <div className="divide-y divide-border/50 rounded-2xl border border-border/60 px-5">
            {[
            { label: 'Stock (at what you paid)', value: zSource?.inventoryValue || 0 },
            { label: 'Customer dues', value: zSource?.receivables || 0 },
            { label: 'Less: vendor dues', value: -(zSource?.payables || 0) },
        ].map(r => (<div key={r.label} className="flex items-baseline justify-between py-3">
                <p className="text-[13.5px] text-muted-foreground">{r.label}</p>
                <p className={cn('text-[14px] font-medium tabular-nums', r.value < 0 && 'text-rose-600 dark:text-rose-400')}>{r.value < 0 ? '−' : ''}Rs {money(r.value)}</p>
              </div>))}
            <div className="flex items-baseline justify-between py-3.5">
              <p className="text-[14px] font-semibold">Net zakatable wealth</p>
              <p className="text-[16px] font-semibold tabular-nums">Rs {money(zakatNet)}</p>
            </div>
          </div>
          <div className={cn('rounded-[22px] p-6 text-center', zakatEligible ? 'bg-foreground text-background' : 'bg-muted')}>
            <p className={cn('text-[12px] font-medium', zakatEligible ? 'text-background/60' : 'text-muted-foreground')}>
              {zakatEligible ? `Zakat due · ${Math.round(zakatRate * 1000) / 10}%` : 'Below Nisab'}
            </p>
            <p className="mt-1 text-[36px] font-semibold tracking-tight tabular-nums">{zakatEligible ? `Rs ${money(zakatDue)}` : 'No zakat due'}</p>
            <p className={cn('mt-2 text-[12.5px] leading-relaxed', zakatEligible ? 'text-background/60' : 'text-muted-foreground')}>
              {zakatEligible
            ? 'Due once a lunar year on wealth held for the full year.'
            : `Net wealth (Rs ${money(zakatNet)}) is below Nisab (Rs ${money(nisab)}).`}
            </p>
          </div>
          <p className="flex gap-2 text-[12px] text-muted-foreground"><Info size={14} className="mt-0.5 shrink-0"/> Stock is counted at purchase cost. Cash in hand and bank are not included here — add them yourself if you hold them as business wealth for the year.</p>
        </div>
      </Sheet>

      {/* ── Sales tax (FBR) ── */}
      <Sheet open={showTaxExport} onClose={() => setShowTaxExport(false)} eyebrow="FBR · Annex-C" title="Sales tax export" subtitle="One line per item sold, ready for your monthly return" footer={<>
          <button type="button" className={ghostBtn} onClick={() => setShowTaxExport(false)}>Cancel</button>
          <button type="button" className={primaryBtn} onClick={exportSalesTax} disabled={taxExporting}>
            {taxExporting ? <Loader2 size={15} className="animate-spin"/> : <FileSpreadsheet size={15}/>} {taxExporting ? 'Exporting…' : 'Export Excel'}
          </button>
        </>}>
        <div className="space-y-5">
          <div className="space-y-2">
            <p className={fieldLabel}>Filing period</p>
            <div className="flex items-center gap-2">
              <DatePickerInput className="h-11 flex-1 rounded-xl" value={taxFrom} max={taxTo || undefined} onChange={setTaxFrom} clearable={false}/>
              <span className="text-muted-foreground">→</span>
              <DatePickerInput className="h-11 flex-1 rounded-xl" value={taxTo} min={taxFrom || undefined} onChange={setTaxTo} clearable={false} align="end"/>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><p className={fieldLabel}>Seller STRN</p><input className={cn(fieldInput, 'tabular-nums')} value={taxStrn} onChange={e => setTaxStrn(e.target.value)} placeholder="1234567890123"/></div>
            <div className="space-y-2"><p className={fieldLabel}>Seller NTN</p><input className={cn(fieldInput, 'tabular-nums')} value={taxNtn} onChange={e => setTaxNtn(e.target.value)} placeholder="1234567-8"/></div>
          </div>
          <div className="space-y-2">
            <p className={fieldLabel}>Sales tax rate</p>
            <div className="flex items-center gap-3">
              <div className="relative w-32">
                <input type="number" min={0} max={100} step={0.5} className={cn(fieldInput, 'pr-8 font-semibold tabular-nums')} value={taxRate} onChange={e => setTaxRate(Number(e.target.value))}/>
                <span className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[14px] text-muted-foreground">%</span>
              </div>
              <p className="text-[12.5px] text-muted-foreground">Pakistan's standard rate is 18%</p>
            </div>
          </div>
          <div className="space-y-2">
            <Toggle checked={pricesIncludeTax} onChange={setPricesIncludeTax} title="Prices already include sales tax" text="Tax is worked out from the selling price. Turn off if your prices are before tax."/>
            <Toggle checked={applyFurtherTax} onChange={setApplyFurtherTax} title="Add 4% further tax for unregistered buyers" text="Only if you are liable for further tax on these sales."/>
          </div>
          <p className="flex gap-2 text-[12px] text-muted-foreground"><Info size={14} className="mt-0.5 shrink-0"/> HS code, buyer STRN/NTN and CNIC are left blank where the POS doesn't record them — fill those in before filing on IRIS.</p>
        </div>
      </Sheet>
    </div>);
}
