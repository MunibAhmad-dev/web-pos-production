import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import {
  AuthShell, CapsNote, Field, PasswordToggle, ErrorBox, SubmitButton,
} from './AuthShell';
import { usePasswordToggle, useCapsLock, authErrorMessage, rememberMobile, waLink, isValidMobile, passwordProblem } from './authUtils';

function passwordStrength(pw) {
  if (!pw) return null;
  let s = 1;
  if (pw.length >= 12) s++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) s++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) s++;
  return [{ level: 1, label: 'Okay' }, { level: 1, label: 'Okay' }, { level: 2, label: 'Good' }, { level: 3, label: 'Strong' }, { level: 3, label: 'Strong' }][s];
}

export default function Register() {
  const { register } = useAuth();
  const navigate = useNavigate();
  const pw = usePasswordToggle();
  const caps = useCapsLock();
  const [form, setForm] = useState({ ownerName: '', businessName: '', mobile: '', address: '', password: '', again: '' });
  const [touched, setTouched] = useState({});
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const set = field => e => setForm(f => ({ ...f, [field]: e.target.value }));
  const blur = field => () => setTouched(t => ({ ...t, [field]: true }));

  const errors = {
    ownerName: !form.ownerName.trim() ? 'Enter your name.' : '',
    businessName: !form.businessName.trim() ? 'Enter your shop’s name.' : '',
    mobile: !isValidMobile(form.mobile) ? 'Enter a valid mobile number (10–15 digits).' : '',
    password: passwordProblem(form.password, form.mobile),
    again: form.again !== form.password ? 'The two passwords don’t match.' : '',
  };
  const show = (f) => (touched[f] ? errors[f] : '');
  const strength = passwordStrength(form.password);

  async function handleSubmit(e) {
    e.preventDefault();
    setTouched({ ownerName: true, businessName: true, mobile: true, password: true, again: true });
    const wrong = ['businessName', 'ownerName', 'mobile', 'password', 'again'].find(f => errors[f]);
    if (wrong) { setError(''); document.getElementById(wrong)?.focus(); return; }
    setError('');
    setLoading(true);
    try {
      const { again: _again, ...details } = form;
      await register({ ...details, mobile: form.mobile.trim(), ownerName: form.ownerName.trim(), businessName: form.businessName.trim(), address: form.address.trim() });
      rememberMobile(form.mobile.trim());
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
      tone="blue" view="printer" wide shop={shop} paper={0.22 + done * 0.195}
      caption="That’s your first bill. Fill in the form and watch it print."
    >
      <h1>Register your store</h1>
      <p className="au-lead">Takes about a minute. Already registered? <Link to="/login">Sign in</Link></p>

      <form onSubmit={handleSubmit} noValidate>
        <fieldset className="au-set">
        <legend>Your shop</legend>
        <Field id="businessName" label="Shop name" autoComplete="organization" placeholder="Khan Dry Fruit Store" maxLength={80}
          value={form.businessName} onChange={set('businessName')} onBlur={blur('businessName')} error={show('businessName')} required />
        <Field id="ownerName" label="Your name" autoComplete="name" placeholder="Ahmed Khan"
          value={form.ownerName} onChange={set('ownerName')} onBlur={blur('ownerName')} error={show('ownerName')} required />
        <Field id="address" className="full" label="Shop address (optional)" autoComplete="street-address" placeholder="Main Market, Lahore" maxLength={160}
          value={form.address} onChange={set('address')} hint="Printed on your bills. You can add it later." />
        </fieldset>

        <fieldset className="au-set">
        <legend>How you’ll sign in</legend>
        <Field id="mobile" className="full" label="Mobile number" type="tel" inputMode="tel" autoComplete="tel" placeholder="03001234567"
          value={form.mobile} onChange={set('mobile')} onBlur={blur('mobile')} error={show('mobile')} required
          hint="You’ll sign in with this." />
        <div>
          <Field id="password" label="Password" type={pw.type} autoComplete="new-password"
            value={form.password} onChange={set('password')} onBlur={blur('password')} error={show('password')} required {...caps.watch}
            hint={strength ? '' : 'At least 8 characters.'}
            trailing={<PasswordToggle shown={pw.shown} onToggle={pw.toggle} />} />
          {strength && !errors.password && (
            <div className="au-strength">
              {[1, 2, 3].map(n => <i key={n} className={strength.level >= n ? (strength.level === 1 ? 'on weak' : 'on') : ''} />)}
              <span>{strength.label}</span>
            </div>
          )}
        </div>
        <Field id="again" label="Type the password again" type={pw.type} autoComplete="new-password"
          value={form.again} onChange={set('again')} onBlur={blur('again')} error={show('again')} required
          hint={form.again && form.again === form.password ? 'They match.' : ''} />
        </fieldset>
        <CapsNote on={caps.on} />

        <ErrorBox>{error}</ErrorBox>
        <SubmitButton loading={loading} loadingText="Creating your account…">Register store</SubmitButton>
      </form>

      <p className="au-foot">OsaTech checks each new store before switching on cloud access. Your data is private to your store. Stuck? <a href={waLink('Assalam o Alaikum, I need help registering my store on OsaTech.')} target="_blank" rel="noopener noreferrer">Ask us on WhatsApp</a>.</p>
    </AuthShell>
  );
}
