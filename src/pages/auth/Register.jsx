import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  AuthShell, Field, PasswordToggle, ErrorBox, SubmitButton,
} from './AuthShell';
import { usePasswordToggle, authErrorMessage, isValidMobile } from './authUtils';

function passwordStrength(pw) {
  if (!pw) return null;
  let s = 0;
  if (pw.length >= 6) s++;
  if (pw.length >= 10) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  if (pw.length < 6) return { level: 0, label: 'Too short' };
  return [{ level: 1, label: 'Okay' }, { level: 1, label: 'Okay' }, { level: 2, label: 'Good' }, { level: 3, label: 'Strong' }, { level: 3, label: 'Strong' }][s];
}

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const pw = usePasswordToggle();
  const [form, setForm] = useState({ ownerName: '', businessName: '', mobile: '', address: '', password: '' });
  const [touched, setTouched] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = field => e => setForm(f => ({ ...f, [field]: e.target.value }));
  const blur = field => () => setTouched(t => ({ ...t, [field]: true }));

  const errors = {
    ownerName: !form.ownerName.trim() ? 'Enter your name.' : '',
    businessName: !form.businessName.trim() ? 'Enter your shop’s name.' : '',
    mobile: !isValidMobile(form.mobile) ? 'Enter a valid mobile number (10–15 digits).' : '',
    password: form.password.length < 6 ? 'Use at least 6 characters.' : '',
  };
  const show = (f) => (touched[f] ? errors[f] : '');
  const strength = passwordStrength(form.password);

  async function handleSubmit(e) {
    e.preventDefault();
    setTouched({ ownerName: true, businessName: true, mobile: true, password: true });
    if (Object.values(errors).some(Boolean)) { setError(''); return; }
    setError('');
    setLoading(true);
    try {
      await register({ ...form, mobile: form.mobile.trim(), ownerName: form.ownerName.trim(), businessName: form.businessName.trim(), address: form.address.trim() });
      navigate('/pending-approval');
    } catch (err) {
      setError(authErrorMessage(err, 'Unable to create your account. Please try again.'));
    } finally {
      setLoading(false);
    }
  }

  // The bill in the scene is the visitor's own: it carries their shop's name and prints a
  // little further with every field they complete.
  const done = ['ownerName', 'mobile', 'businessName', 'password'].filter(f => !errors[f]).length;
  const shop = {
    name: form.businessName.trim() || 'Your shop',
    address: form.address.trim() || 'Your address',
    number: 'INV-0001',
    customer: 'Bilal Ahmed',
  };

  return (
    <AuthShell
      tone="blue" view="printer" shop={shop} paper={0.22 + done * 0.195}
      caption="That’s your first bill. Fill in the form and watch it print."
    >
      <h1>Register your store</h1>
      <p className="au-lead">Takes about a minute. Already registered? <Link to="/login">Sign in</Link></p>

      <form onSubmit={handleSubmit} noValidate>
        <Field id="businessName" label="Shop name" autoComplete="organization" placeholder="Khan Dry Fruit Store" maxLength={80}
          value={form.businessName} onChange={set('businessName')} onBlur={blur('businessName')} error={show('businessName')} required />
        <Field id="address" label="Shop address" autoComplete="street-address" placeholder="Main Market, Lahore" maxLength={160}
          value={form.address} onChange={set('address')} hint="Optional. It’s printed on your receipts." />
        <Field id="ownerName" label="Your name" autoComplete="name" placeholder="Ahmed Khan"
          value={form.ownerName} onChange={set('ownerName')} onBlur={blur('ownerName')} error={show('ownerName')} required />
        <Field id="mobile" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="03001234567"
          value={form.mobile} onChange={set('mobile')} onBlur={blur('mobile')} error={show('mobile')} required
          hint="You’ll sign in with this." />
        <div>
          <Field id="password" label="Password" type={pw.type} autoComplete="new-password"
            value={form.password} onChange={set('password')} onBlur={blur('password')} error={show('password')} required
            hint={strength ? '' : 'At least 6 characters.'}
            trailing={<PasswordToggle shown={pw.shown} onToggle={pw.toggle} />} />
          {strength && !show('password') && (
            <div className="au-strength">
              {[1, 2, 3].map(n => <i key={n} className={strength.level >= n ? (strength.level === 1 ? 'on weak' : 'on') : ''} />)}
              <span>{strength.label}</span>
            </div>
          )}
        </div>

        <ErrorBox>{error}</ErrorBox>
        <SubmitButton loading={loading} loadingText="Creating your account…">Register store</SubmitButton>
      </form>

      <p className="au-foot">OsaTech checks each new store before switching on cloud access. Your data is private to your store.</p>
    </AuthShell>
  );
}
