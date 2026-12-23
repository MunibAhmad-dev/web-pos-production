import { useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  AuthShell, CapsNote, Field, PasswordToggle, ErrorBox, SubmitButton,
} from './AuthShell';
import { usePasswordToggle, useCapsLock, authErrorMessage, isValidMobile, lastMobile, rememberMobile, waLink } from './authUtils';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const pw = usePasswordToggle();
  const caps = useCapsLock();
  const [saved] = useState(lastMobile);
  const [remember, setRemember] = useState(true);
  const [form, setForm] = useState({ mobile: saved, password: '' });
  const [touched, setTouched] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const mobileError = touched.mobile && form.mobile && !isValidMobile(form.mobile) ? 'Enter the mobile number you registered with (10–15 digits).' : '';

  async function handleSubmit(e) {
    e.preventDefault();
    setTouched({ mobile: true, password: true });
    if (!isValidMobile(form.mobile) || !form.password) {
      setError(!form.password ? 'Enter your password.' : 'Enter a valid mobile number.');
      return;
    }
    setError('');
    setLoading(true);
    try {
      await login(form.mobile.trim(), form.password);
      rememberMobile(remember ? form.mobile.trim() : '');
      navigate('/dashboard');
    } catch (err) {
      setError(authErrorMessage(err, 'Unable to sign in. Please try again.'));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthShell tone="sky" view="phone" refused={error}>
      <h1>Sign in to your shop</h1>
      <p className="au-lead">{saved ? 'Welcome back. Enter your password to open your shop.' : 'Use the mobile number and password you registered with.'}</p>

      <form onSubmit={handleSubmit} noValidate>
        <Field
          id="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel"
          placeholder="03001234567" value={form.mobile} required autoFocus={!saved}
          onChange={e => setForm(f => ({ ...f, mobile: e.target.value }))}
          onBlur={() => setTouched(t => ({ ...t, mobile: true }))}
          error={mobileError}
        />
        <div>
        <Field
          id="password" label="Password" type={pw.type} autoComplete="current-password"
          value={form.password} required autoFocus={!!saved} {...caps.watch}
          onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          trailing={<PasswordToggle shown={pw.shown} onToggle={pw.toggle} />}
        />
        <CapsNote on={caps.on} />
        </div>
        <label className="au-check"><input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} /> Remember my mobile number on this device</label>
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton loading={loading} loadingText="Signing in…">Sign in</SubmitButton>
      </form>

      <div className="au-doors">
        <Link to="/register" className="au-door"><strong>Register your store</strong><span>New to OsaTech? It takes about a minute.</span></Link>
        <a className="au-door" target="_blank" rel="noopener noreferrer"
          href={waLink(`Assalam o Alaikum, I forgot the password for my OsaTech store.${isValidMobile(form.mobile) ? ` My mobile number is ${form.mobile.trim()}.` : ''}`)}>
          <strong><MessageCircle size={17} aria-hidden="true" /> Forgot your password?</strong><span>Message us on WhatsApp and we’ll set a new one.</span></a>
      </div>
      <p className="au-note">Working at the counter? Sign in with the shop’s number, then pick your own name.</p>
    </AuthShell>
  );
}
