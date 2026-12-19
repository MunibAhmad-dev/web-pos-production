import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { useMfgAuth } from '../../context/ManufacturingAuthContext';
import { AuthShell, Field, PasswordToggle, ErrorBox, SubmitButton } from '../auth/AuthShell';
import { usePasswordToggle, waLink } from '../auth/authUtils';

/** Factory ERP is still being built: existing accounts can sign in, new ones are by request. */
export default function ManufacturingLogin() {
  const { mfgUser, mfgLogin } = useMfgAuth();
  const navigate = useNavigate();
  const pw = usePasswordToggle();
  const [form, setForm] = useState({ mobile: '', password: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Already signed in: skip the form entirely
  if (mfgUser) {
    return <Navigate to={mfgUser.approval_status === 'approved' ? '/manufacturing/dashboard' : '/manufacturing/pending'} replace />;
  }

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await mfgLogin({ mobile: form.mobile.trim(), password: form.password });
      navigate(data.approval_status === 'approved' ? '/manufacturing/dashboard' : '/manufacturing/pending');
    } catch (err) {
      setError(err.message || 'Login failed. Check your mobile and password.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell tone="factory" view="ring" caption="Parts, assemblies and vendor payables for makers. Still being built.">
      <h1>Factory ERP</h1>
      <p className="au-lead">We’re still working on this one. If OsaTech has given you an early account, sign in here.</p>

      <form onSubmit={handleSubmit}>
        <Field id="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="03001234567" required
          value={form.mobile} onChange={e => setForm({ ...form, mobile: e.target.value })} />
        <Field id="password" label="Password" type={pw.type} autoComplete="current-password" required
          value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}
          trailing={<PasswordToggle shown={pw.shown} onToggle={pw.toggle} />} />
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton loading={loading} loadingText="Signing in…">Sign in</SubmitButton>
      </form>

      <p className="au-foot">
        Want it for your factory? <a href={waLink('Hi, please tell me when OsaTech Factory ERP is ready.')} target="_blank" rel="noopener noreferrer">Ask us to tell you when it’s ready</a>.
        {' '}Running a shop? <Link to="/login">Sign in to Retail POS</Link>
      </p>
    </AuthShell>
  );
}
