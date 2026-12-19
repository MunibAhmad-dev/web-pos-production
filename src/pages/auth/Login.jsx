import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  AuthShell, Field, PasswordToggle, ErrorBox, SubmitButton,
} from './AuthShell';
import { usePasswordToggle, authErrorMessage, isValidMobile, waLink } from './authUtils';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const pw = usePasswordToggle();
  const [form, setForm] = useState({ mobile: '', password: '' });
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
      <p className="au-lead">Use the mobile number and password you registered with.</p>

      <form onSubmit={handleSubmit} noValidate>
        <Field
          id="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel"
          placeholder="03001234567" value={form.mobile} required
          onChange={e => setForm(f => ({ ...f, mobile: e.target.value }))}
          onBlur={() => setTouched(t => ({ ...t, mobile: true }))}
          error={mobileError}
        />
        <Field
          id="password" label="Password" type={pw.type} autoComplete="current-password"
          value={form.password} required
          onChange={e => setForm(f => ({ ...f, password: e.target.value }))}
          trailing={<PasswordToggle shown={pw.shown} onToggle={pw.toggle} />}
          aside={<a href={waLink('Hi, I forgot the password for my OsaTech store.')} target="_blank" rel="noopener noreferrer">Forgot password?</a>}
        />
        <ErrorBox>{error}</ErrorBox>
        <SubmitButton loading={loading} loadingText="Signing in…">Sign in</SubmitButton>
      </form>

      <p className="au-foot">New to OsaTech? <Link to="/register">Register your store</Link></p>
    </AuthShell>
  );
}
