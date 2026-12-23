import { useState } from 'react';
import {
  ShoppingCart, Package, Users, Truck, BarChart3, Receipt, CreditCard, Wallet, ArrowLeftRight, ClipboardList,
  FileText, Settings, Pill, Cloud, WifiOff, ShieldCheck, HardDrive, ChevronDown, Building2, MessageCircle,
} from 'lucide-react';
import { Mark } from '../components/brand/Logo';
import CopyButton from '@/components/CopyButton';
import { waLink } from './auth/authUtils';
import { cn } from '@/lib/utils';

// The desktop's About screen (src/renderer/pages/About.tsx), with what holds for the web POS.
const CONTACT = { whatsapp: '0329-8748232', email: 'munibahmad4735@gmail.com' };
const MODULES = [
  [ShoppingCart, 'Point of sale', 'Barcode scanning, discounts, khata sales, thermal and A4 bills.'],
  [Package, 'Inventory', 'Stock levels, cost, low-stock alerts and adjustments.'],
  [Pill, 'Pharmacy', 'Batch numbers, expiry dates and nearest-expiry-first selling.'],
  [Users, 'Customer khata', 'Credit, payments, special prices and WhatsApp statements.'],
  [Truck, 'Vendors & purchases', 'Purchase bills, vendor payments, returns and statements.'],
  [Wallet, 'Accounts & cash', 'Cash and bank accounts, transfers and running balances.'],
  [CreditCard, 'Cash register', 'Opening and closing counts, and what the drawer should hold.'],
  [BarChart3, 'Balance sheet', 'Net worth, profit and loss, Zakat and the sales-tax export.'],
  [Receipt, 'Expenses & payroll', 'Expense categories, staff records and salaries.'],
  [ArrowLeftRight, 'Returns', 'Full and partial sale and purchase returns.'],
  [ClipboardList, 'Reports', 'Sales, profit, payments and any dates you choose.'],
  [Building2, 'Distribution', 'Order booking, route recovery and partner profit sharing.'],
  [Cloud, 'Cloud sync', 'The same records here and on every counter PC.'],
  [FileText, 'Invoices', 'Your logo and footer, PDF save and WhatsApp share.'],
  [Settings, 'Backup & settings', 'Excel and JSON export, imports, modules and staff.'],
];
const DATA = [
  [Cloud, 'One set of records', 'This web POS and your counter PCs work on the same shop. A bill made in one place shows in the others.'],
  [WifiOff, 'The counter PC works offline', 'It keeps selling without internet and sends its changes later. The web POS needs internet to save.'],
  [ShieldCheck, 'Private to your shop', 'Only people with your shop’s sign-in can open it. Signing out clears this browser’s copy.'],
];
const SHORTCUTS = [
  ['Anywhere', [[['Ctrl', 'K'], 'Search pages, products and customers'], [['Esc'], 'Close a window or the calculator']]],
  ['Selling and settings', [[['/'], 'Search products in New sale'], [['F12'], 'Checkout'], [['Ctrl', 'Enter'], 'Checkout'], [['Enter'], 'Complete the sale'], [['Ctrl', 'S'], 'Save settings']]],
];
const DMS_STEPS = [
  { title: 'Register principal companies', desc: 'Add the brands you distribute. Every order and product links to its company so you can track each one separately.' },
  { title: 'Book advance orders', desc: 'Salesmen record bulk orders by customer, company, product and carton. Stock is not touched until delivery. Print booking slips for the van.' },
  { title: 'Convert to sale in one click', desc: 'On delivery, the booking becomes a real invoice, stock is deducted and credit goes to the customer’s khata. It can’t be converted twice.' },
  { title: 'Collect on recovery routes', desc: 'Look up any customer’s balance, record cash, bank or wallet payments and print a receipt on the spot.' },
  { title: 'Share partner profit', desc: 'Gross and net profit after expenses, each partner’s share by percentage, minus their drawings for the month.' },
];
const CLAUSES = [
  { title: 'Software license', body: 'OsaTech grants the Client a non-exclusive, non-transferable license to use OsaTech Retailer POS on a single registered device for as long as the subscription is paid.' },
  { title: 'Monthly charges', body: 'A monthly software subscription fee is payable as agreed at onboarding and covers all updates and bug fixes. A separate monthly cloud server charge applies for cloud sync, backup and the admin portal.' },
  { title: 'Data ownership & privacy', body: 'Business data is stored on the Client’s device. OsaTech does not sell or share Client data. Cloud sync is optional and used only for backup, the web POS and monitoring with the Client’s consent.' },
  { title: 'Support & updates', body: `Support is available on WhatsApp (${CONTACT.whatsapp}) during business hours. Updates are delivered automatically through the app at no extra cost.` },
  { title: 'Limitation of liability', body: 'OsaTech is not liable for data loss from hardware failure, power surges or accidental deletion. The Client keeps regular backups using Export / Backup in Settings.' },
  { title: 'Termination', body: 'Either party may end this agreement with 30 days’ written notice. The Client keeps full ownership of their data in exported form.' },
];
const TERMS = `1. LICENSE GRANT — OsaTech grants the Client a limited, non-exclusive, non-transferable, revocable license to install and use OsaTech Retailer POS software ("Software") on one (1) registered Windows device per paid activation key. Use on multiple devices requires additional licenses.

2. SUBSCRIPTION & PAYMENT — Access to the Software requires payment of the monthly Software Subscription Fee as agreed at onboarding. Cloud Sync and Admin Portal services require payment of a separate monthly Server Charge. Both fees are billed monthly in advance. Failure to pay within 7 days of the due date may result in suspension of service.

3. INTELLECTUAL PROPERTY — The Software and all associated code, designs, databases, and documentation are the exclusive intellectual property of Munib Ahmad and Talha Habib (OsaTech). This agreement grants usage rights only. No ownership is transferred to the Client.

4. DATA PRIVACY — The Client's business data is stored locally on the Client's device. OsaTech does not sell, share, or access Client data without explicit permission. Cloud Sync, when enabled, transmits encrypted data to OsaTech's secure servers solely for backup and monitoring purposes agreed upon by the Client.

5. SUPPORT — Technical support is provided via WhatsApp and email during business hours (Mon–Sat, 9am–6pm PKT). Emergency support for critical issues is available outside hours at OsaTech's discretion. Updates are deployed automatically; the Client must maintain internet access for update delivery.

6. DISCLAIMER OF WARRANTIES — The Software is provided "as is." OsaTech makes no warranty of uninterrupted service, fitness for a particular purpose, or freedom from errors. The Client accepts responsibility for regular data backups.

7. LIMITATION OF LIABILITY — OsaTech's total liability under this agreement shall not exceed the total fees paid by the Client in the three (3) months preceding the claim. OsaTech is not liable for lost profits, lost data (beyond what is recoverable from the last known-good backup), or indirect damages.

8. TERMINATION — Either party may terminate with 30 days' written notice. OsaTech may terminate immediately for non-payment, unauthorized use, or breach of these terms. Upon termination, the Client retains their data in exported format.

9. GOVERNING LAW — This agreement is governed by the laws of the Islamic Republic of Pakistan. Disputes shall first be addressed through mediation; unresolved disputes shall be referred to the courts of Lahore, Punjab.

10. ENTIRE AGREEMENT — This document constitutes the entire agreement between the parties and supersedes all prior negotiations or representations.`;

const Head = ({ title, sub }) => <div className="mb-5"><h2 className="text-[20px] font-semibold tracking-tight">{title}</h2>{sub && <p className="mt-1 text-[13.5px] text-muted-foreground">{sub}</p>}</div>;

function Fold({ icon: Icon, title, sub, children }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-[22px] border border-border/60 bg-card">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex w-full items-center justify-between gap-4 px-6 py-5 text-left transition-colors hover:bg-muted/30">
        <span className="flex items-center gap-4"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/75"><Icon size={17} /></span>
          <span><span className="block text-[15px] font-semibold">{title}</span><span className="block text-[13px] text-muted-foreground">{sub}</span></span></span>
        <ChevronDown size={18} className={cn('shrink-0 text-muted-foreground transition-transform', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-border/50 px-6 py-5">{children}</div>}
    </div>
  );
}

function Agreement() {
  return (
    <article className="mx-auto w-full max-w-[780px] overflow-hidden rounded-[28px] border border-border/60 bg-card">
      <header className="px-6 pb-6 pt-8 sm:px-12">
        <h2 className="text-[30px] font-semibold tracking-[-0.02em]">Service agreement</h2>
        <p className="mt-1 text-[13.5px] text-muted-foreground">Between your shop and OsaTech (Munib Ahmad and Talha Habib). It is signed in the desktop app, under About.</p>
      </header>
      <ol className="space-y-6 border-t border-border/60 px-6 py-8 sm:px-12">
        {CLAUSES.map((c, i) => (
          <li key={c.title} className="grid grid-cols-[24px_1fr] gap-3"><span className="text-[14px] tabular-nums text-muted-foreground">{i + 1}.</span>
            <div><p className="text-[14.5px] font-semibold">{c.title}</p><p className="mt-1 text-[13.5px] leading-[1.7] text-muted-foreground">{c.body}</p></div></li>
        ))}
      </ol>
      <details className="border-t border-border/60 px-6 py-6 sm:px-12">
        <summary className="cursor-pointer text-[13.5px] font-semibold">Read the full terms of service</summary>
        <p className="mt-4 whitespace-pre-line text-[13px] leading-[1.75] text-muted-foreground">{TERMS}</p>
      </details>
    </article>
  );
}

export default function AboutPage() {
  const [tab, setTab] = useState('about');
  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col pb-16 pt-2">
      <div className="mb-10 inline-flex self-start rounded-full bg-muted/70 p-0.5">
        {[['about', 'About'], ['agreement', 'Service agreement']].map(([k, l]) => (
          <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)} className={cn('h-9 rounded-full px-4 text-[13px] font-medium transition-colors', tab === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.08)]' : 'text-muted-foreground hover:text-foreground')}>{l}</button>
        ))}
      </div>
      {tab === 'agreement' ? <Agreement /> : (
        <div className="flex flex-col gap-16">
          <section className="flex flex-col items-start">
            <div className="flex items-center gap-4">
              <span className="flex h-16 w-16 items-center justify-center rounded-[20px] bg-foreground text-background"><Mark size={34} /></span>
              <div><p className="text-[15px] font-semibold">OsaTech POS</p><p className="text-[13px] text-muted-foreground">Web POS, for your shop’s browser and phone</p></div>
            </div>
            <h1 className="mt-10 max-w-[760px] text-balance text-[38px] font-semibold leading-[1.06] tracking-[-0.035em] sm:text-[54px]">Your whole shop, in one calm place.</h1>
            <p className="mt-5 max-w-[580px] text-[15px] leading-relaxed text-muted-foreground">Sales, stock, khata, vendors and accounts for Pakistani retailers, wholesalers, pharmacies and distributors. Open it from anywhere; it shares its records with the OsaTech app on your counter PC.</p>
            <div className="mt-8 flex flex-wrap items-center gap-2.5">
              <a href={waLink('Assalam o Alaikum, I need help with OsaTech POS.')} target="_blank" rel="noopener noreferrer" className="inline-flex h-11 items-center gap-2 rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background"><MessageCircle size={15} /> WhatsApp {CONTACT.whatsapp}</a>
              <CopyButton value={CONTACT.email} label={CONTACT.email} className="h-11 px-5 text-[13.5px]" />
            </div>
          </section>
          <section>
            <Head title="What’s inside" sub="Turn the parts your kind of shop needs on in Settings, under Modules." />
            <div className="grid gap-px overflow-hidden rounded-[24px] border border-border/60 bg-border/60 sm:grid-cols-2 lg:grid-cols-3">
              {MODULES.map(([Icon, label, desc]) => (
                <div key={label} className="flex gap-4 bg-card p-5"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-muted text-foreground/75"><Icon size={17} /></span>
                  <div className="min-w-0"><p className="text-[14px] font-semibold">{label}</p><p className="mt-0.5 text-[13px] leading-relaxed text-muted-foreground">{desc}</p></div></div>
              ))}
            </div>
          </section>
          <section>
            <Head title="Your data" sub="Where it lives, and how to keep it safe." />
            <div className="grid gap-x-10 gap-y-7 md:grid-cols-3">
              {DATA.map(([Icon, title, body]) => <div key={title} className="border-t border-border pt-5"><Icon size={20} className="text-foreground/70" /><p className="mt-4 text-[15px] font-semibold">{title}</p><p className="mt-1.5 text-[13.5px] leading-relaxed text-muted-foreground">{body}</p></div>)}
            </div>
            <div className="mt-8 flex gap-4 rounded-[22px] border border-amber-500/25 bg-amber-500/[0.06] p-6"><HardDrive size={20} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <div><p className="text-[14.5px] font-semibold">Keep a backup</p><p className="mt-1 max-w-[720px] text-[13.5px] leading-relaxed text-muted-foreground">Download one now and then from Settings, under Backup & import, and keep it on another drive. On the counter PC, turn on auto-export or Google Drive backup too.</p></div></div>
          </section>
          <section>
            <Fold icon={Truck} title="Distribution guide" sub="Five steps from booking to partner profit.">
              <ol className="space-y-4">{DMS_STEPS.map((s, i) => <li key={s.title} className="flex gap-4"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-border text-[12px] font-semibold tabular-nums">{i + 1}</span><div><p className="text-[14px] font-semibold">{s.title}</p><p className="mt-0.5 max-w-[680px] text-[13.5px] leading-relaxed text-muted-foreground">{s.desc}</p></div></li>)}</ol>
            </Fold>
          </section>
          <section>
            <Head title="Keyboard shortcuts" sub="Faster at the counter." />
            <div className="grid gap-x-12 gap-y-8 md:grid-cols-2">
              {SHORTCUTS.map(([group, items]) => (
                <div key={group}><p className="mb-1 text-[13.5px] font-semibold">{group}</p>
                  <div className="divide-y divide-border/50">{items.map(([keys, desc]) => <div key={keys.join()} className="flex items-center justify-between gap-4 py-2.5"><span className="text-[13.5px] text-muted-foreground">{desc}</span><span className="flex items-center gap-1">{keys.map((k) => <kbd key={k} className="inline-flex h-6 min-w-[26px] items-center justify-center rounded-md border border-border/80 bg-muted/60 px-1.5 font-sans text-[12px] font-semibold">{k}</kbd>)}</span></div>)}</div></div>
              ))}
            </div>
          </section>
          <p className="text-center text-[12.5px] text-muted-foreground">© {new Date().getFullYear()} Munib Ahmad, OsaTech. All rights reserved.</p>
        </div>
      )}
    </div>
  );
}
