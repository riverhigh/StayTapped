import React, { useState } from 'react';
import { ArrowLeft, KeyRound, Lock, ShieldAlert } from 'lucide-react';
import type { AuthStatusResponse, AuthUser } from '../shared/types.ts';
import { api, setAuthToken } from '../lib/api.ts';

interface AuthGateProps {
  status: AuthStatusResponse | null;
  targetPath: string;
  onAuthenticated: (user: AuthUser) => void;
  onNavigateHome: () => void;
}

export function AuthGate({
  status,
  targetPath,
  onAuthenticated,
  onNavigateHome,
}: AuthGateProps) {
  const isSetup = Boolean(status?.setup_required);
  const [email, setEmail] = useState(isSetup ? 'superadmin@korastay.ng' : '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  React.useEffect(() => {
    if (isSetup && !email) {
      setEmail('superadmin@korastay.ng');
    }
  }, [isSetup, email]);

  async function handleSetup(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.setupSuperAdmin({
        email: email.trim(),
        password,
      });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim Super Admin account.');
    } finally {
      setBusy(false);
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await api.login({ email: email.trim(), password });
      setAuthToken(res.token);
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invalid credentials.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#E5E7EB] bg-white p-7 shadow-sm">
        <button
          type="button"
          onClick={onNavigateHome}
          className="mb-6 flex items-center gap-1.5 text-xs font-medium text-[#64748B] hover:text-[#111827]"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to KoraStay directory
        </button>

        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EBF4F2] text-[#0F5C52]">
            {isSetup ? <KeyRound className="h-5 w-5" /> : <Lock className="h-5 w-5" />}
          </div>
          <div>
            <h1 className="font-display text-xl font-semibold text-[#111827]">
              {isSetup ? 'Claim Platform Super Admin' : 'Staff Sign In'}
            </h1>
            <p className="text-xs text-[#64748B]">
              {isSetup
                ? 'One-time setup — locks automatically once claimed.'
                : `Protected route: ${targetPath === '/login' ? 'Staff Dashboard' : targetPath}`}
            </p>
          </div>
        </div>

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] p-3 text-xs text-[#991B1B]">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {isSetup ? (
          <form onSubmit={handleSetup} className="mt-5 space-y-3.5">
            <label className="block text-xs font-medium text-[#475569]">
              Super Admin Email
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#475569]">
              Choose Password (min 8 chars)
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Create a strong password"
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#475569]">
              Confirm Password
              <input
                required
                type="password"
                minLength={8}
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter password"
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
            >
              {busy ? 'Securing account…' : 'Set Super Admin Password & Sign In'}
            </button>
            <p className="text-center text-[11px] leading-relaxed text-[#64748B]">
              After signing in, manage plans, tenant modules, websites, and Owner logins inside <span className="font-mono">/super-admin</span>.
            </p>
          </form>
        ) : (
          <form onSubmit={handleLogin} className="mt-5 space-y-3.5">
            <label className="block text-xs font-medium text-[#475569]">
              Staff Email
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="desk@thepalm.ng"
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
              />
            </label>

            <label className="block text-xs font-medium text-[#475569]">
              Password
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="mt-1 h-11 w-full rounded-lg border border-[#D1D5DB] px-3 text-sm text-[#111827] focus:border-[#0F5C52] focus:outline-none"
              />
            </label>

            <button
              type="submit"
              disabled={busy}
              className="mt-2 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F] disabled:opacity-50"
            >
              {busy ? 'Verifying…' : 'Sign In'}
            </button>
            <p className="text-center text-[11px] text-[#64748B]">
              Passwords and sessions are verified strictly on the server and never stored in browser storage.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}

interface ForbiddenViewProps {
  user: AuthUser;
  attemptedPath: string;
  onGoHomeRole: () => void;
  onSignOut: () => void;
}

export function ForbiddenView({
  user,
  attemptedPath,
  onGoHomeRole,
  onSignOut,
}: ForbiddenViewProps) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F8] px-4 py-10">
      <div className="w-full max-w-md rounded-2xl border border-[#FECACA] bg-white p-7 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#FEF2F2] text-[#B91C1C]">
          <ShieldAlert className="h-6 w-6" />
        </div>
        <h1 className="mt-4 font-display text-xl font-semibold text-[#111827]">
          Access Restricted
        </h1>
        <p className="mt-2 text-sm text-[#475569]">
          Your account (<span className="font-semibold text-[#111827]">{user.email}</span>) has the{' '}
          <span className="font-semibold capitalize text-[#0F5C52]">{user.role}</span> role and cannot open{' '}
          <span className="font-mono text-xs">{attemptedPath}</span>.
        </p>
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onGoHomeRole}
            className="flex-1 min-h-[42px] rounded-xl bg-[#0F5C52] text-sm font-semibold text-white hover:bg-[#0B473F]"
          >
            Open My Dashboard
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="min-h-[42px] rounded-xl border border-[#D1D5DB] px-4 text-sm font-medium text-[#334155] hover:bg-[#F8FAFC]"
          >
            Sign Out
          </button>
        </div>
      </div>
    </div>
  );
}
