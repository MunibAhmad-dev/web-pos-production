import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Receipt, ArrowLeftRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import TransactionsPage from './TransactionsPage';
import PaymentsPage from './PaymentsPage';

/**
 * One home for money records, like the desktop (pages/TransactionsHub.tsx). "Bills" = what was sold;
 * "Payments in & out" = money that actually moved — customers paying their khata and you paying suppliers
 * (the old Payment Ledger), which bills don't show.
 */
export default function TransactionsHub({ initialTab = 'bills' }) {
  const [params, setParams] = useSearchParams();
  const fromUrl = params.get('tab') === 'payments' ? 'payments' : null;
  const [tab, setTab] = useState(fromUrl || initialTab);
  useEffect(() => { setTab(fromUrl || initialTab); }, [initialTab, fromUrl]);
  const pick = (k) => { setTab(k); setParams(k === 'payments' ? { tab: 'payments' } : {}, { replace: true }); };
  return (
    <div className="flex flex-col gap-2">
      <div className="mx-auto flex w-full max-w-[1240px] items-center">
        <div className="inline-flex rounded-full bg-muted/70 p-0.5">
          {[['bills', 'Bills', Receipt], ['payments', 'Payments in & out', ArrowLeftRight]].map(([k, l, Icon]) => (
            <button key={k} type="button" onClick={() => pick(k)}
              className={cn('inline-flex h-9 items-center gap-2 rounded-full px-4 text-[13px] font-medium transition-all', tab === k ? 'bg-background text-foreground shadow-[0_1px_2px_rgba(0,0,0,0.1)]' : 'text-muted-foreground hover:text-foreground')}>
              <Icon size={14} />{l}
            </button>
          ))}
        </div>
      </div>
      {tab === 'bills' ? <TransactionsPage /> : <PaymentsPage />}
    </div>
  );
}
