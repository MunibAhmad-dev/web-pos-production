/**
 * What the shop's license says, worked out in one place so every page gives the same answer.
 * The server sends the plan and its end date, never the days left.
 */
export function licenseOf(user) {
  const plan = String(user?.license_plan || '').toLowerCase();
  const lifetime = plan === 'lifetime';
  const ends = user?.license_expiry ? new Date(user.license_expiry) : null;
  const expiry = ends && !isNaN(ends) ? ends : null;
  const ms = expiry ? expiry.getTime() - Date.now() : null;
  const days = lifetime ? null : ms != null ? Math.max(0, Math.ceil(ms / 864e5)) : null;
  const label = lifetime ? 'Lifetime license' : plan && plan !== 'none' && plan !== 'free' ? `${plan[0].toUpperCase()}${plan.slice(1)} plan` : 'No license yet';
  return {
    plan, lifetime, label, days, expiry: lifetime ? null : expiry,
    ended: !lifetime && ms != null && ms <= 0, none: !lifetime && !expiry, revoked: !!user?.license_revoked,
  };
}
