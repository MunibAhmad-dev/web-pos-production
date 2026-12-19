import { useState, useEffect } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import BlockedScreen from '../../components/cloud/BlockedScreen';
import { AuthShell } from './AuthShell';
import { waLink } from './authUtils';

export default function PendingApproval() {
  const { user, logout, refreshStatus } = useAuth();
  const [checking, setChecking] = useState(false);
  const [countdown, setCountdown] = useState(15);

  /* Auto-poll every 15 s */
  useEffect(() => {
    if (!user || user.approval_status === 'approved') return;
    const tick = setInterval(() => {
      setCountdown(c => {
        if (c <= 1) {
          refreshStatus().catch(() => {});
          return 15;
        }
        return c - 1;
      });
    }, 1000);
    return () => clearInterval(tick);
  }, [user, refreshStatus]);

  if (!user) return <Navigate to="/login" replace />;
  if (user.approval_status === 'approved' && !user.cloud_blocked) return <Navigate to="/dashboard" replace />;

  const blocked = user.cloud_blocked || user.approval_status === 'blocked';

  if (blocked) {
    return (
      <BlockedScreen
        storeName={user.store_name}
        reason={user.block_reason}
        cloudOnly={Boolean(user.cloud_blocked) && user.approval_status !== 'blocked'}
        onCheck={refreshStatus}
        onSignOut={logout}
      />
    );
  }

  async function handleCheck() {
    setChecking(true);
    setCountdown(15);
    try { await refreshStatus(); } finally { setChecking(false); }
  }

  return (
    <AuthShell
      tone="blue" view="printer" paper={0.5}
      shop={{ name: user.store_name || 'Your shop', address: 'Waiting for approval', number: 'INV-0001', customer: 'Bilal Ahmed' }}
    >
      <h1>We’re checking your store</h1>
      <p className="au-lead">
        <strong>{user.store_name || 'Your store'}</strong> is registered. OsaTech approves each new store by hand.
        Leave this page open and your dashboard appears as soon as it’s approved.
      </p>
      <div className="au-row">
        <button type="button" className="au-button" onClick={handleCheck} disabled={checking}>{checking ? 'Checking…' : 'Check now'}</button>
        <a className="au-button quiet" target="_blank" rel="noopener noreferrer"
          href={waLink(`Assalam o Alaikum, I registered ${user.store_name || 'my store'} on OsaTech. Please approve it.`)}>Message OsaTech</a>
      </div>
      <p className="au-note">Checks again by itself in {countdown} seconds.</p>
      <p className="au-foot">Wrong account? <button type="button" className="au-link" onClick={logout}>Sign out</button></p>
    </AuthShell>
  );
}
