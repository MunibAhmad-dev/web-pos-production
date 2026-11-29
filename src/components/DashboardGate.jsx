import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { canSeeDashboard, getCurrentStaff, onStaffChange, setCurrentStaff } from '../lib/staff';

/** The dashboard (sales, profit, dues) is for the owner and managers — same rule as the desktop. */
export default function DashboardGate({ children }) {
  const [u, setU] = useState(getCurrentStaff);
  useEffect(() => onStaffChange(setU), []);
  if (canSeeDashboard(u)) return children;
  return (
    <div className="mx-auto mt-16 flex max-w-md flex-col items-center rounded-[28px] border border-border/70 bg-card px-8 py-12 text-center">
      <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted"><Lock size={20} /></span>
      <h1 className="mt-5 text-[20px] font-semibold tracking-tight">The dashboard is for the owner or a manager</h1>
      <p className="mt-2 text-[13.5px] text-muted-foreground">{u?.full_name ? `${u.full_name} is signed in as staff.` : ''} You can make sales, take payments and look up customers.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-2">
        <Link to="/sales" className="inline-flex h-10 items-center rounded-full bg-foreground px-5 text-[13.5px] font-semibold text-background">Go to Sales</Link>
        <button type="button" onClick={() => setCurrentStaff(null)} className="inline-flex h-10 items-center rounded-full border border-border/80 px-5 text-[13.5px] font-medium hover:bg-muted">Switch user</button>
      </div>
    </div>
  );
}
