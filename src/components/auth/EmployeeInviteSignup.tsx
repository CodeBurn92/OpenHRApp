import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, KeyRound, UserRound } from 'lucide-react';
import { hrService } from '../../services/hrService';
import { useToast } from '../../context/ToastContext';
import { isValidUsername, normalizeUsername } from '../../utils/username';

interface Props {
  inviteToken?: string;
  organizationCode?: string;
  onBack: () => void;
  onLoginSuccess: (user: any) => void;
}

function extractInviteToken(value: string): string {
  const trimmed = value.trim();
  try {
    return new URL(trimmed).searchParams.get('employeeInvite') || trimmed;
  } catch {
    return trimmed;
  }
}

const EmployeeInviteSignup: React.FC<Props> = ({ inviteToken, organizationCode, onBack, onLoginSuccess }) => {
  const { showToast } = useToast();
  const [tokenInput, setTokenInput] = useState(inviteToken || '');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const token = extractInviteToken(tokenInput);
    const normalizedUsername = normalizeUsername(username);
    setError('');

    if (!token) {
      setError('Enter the invitation link provided by your organization.');
      return;
    }
    if (!isValidUsername(normalizedUsername)) {
      setError('Username must be 3-30 characters, start and end with a letter or number, and use only letters, numbers, dots, underscores, or hyphens.');
      return;
    }
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsSubmitting(true);
    try {
      const created = await hrService.acceptEmployeeInvite({
        token,
        name: name.trim(),
        username: normalizedUsername,
        password,
      });
      if (!created.success || !created.orgCode) {
        setError(created.error || 'Could not create employee account.');
        return;
      }

      const login = await hrService.loginByUsername(created.orgCode, normalizedUsername, password);
      if (!login.user) {
        setError(`Account created, but automatic sign-in failed. Sign in with organization code ${created.orgCode} and username ${normalizedUsername}.`);
        return;
      }
      showToast('Employee account created.', 'success');
      onLoginSuccess(login.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create employee account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f8fafc] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-8 shadow-xl md:p-10">
        <button type="button" onClick={onBack} className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-primary">
          <ArrowLeft size={16} />
          Back to sign in
        </button>
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">Employee invitation</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Create your account</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            Choose a username and password. You do not need an organization email address.
          </p>
          {organizationCode && (
            <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-slate-600">
              Organization code: <span className="font-mono text-slate-900">{organizationCode}</span>
            </p>
          )}
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {!inviteToken && (
            <div className="space-y-1.5">
              <label htmlFor="employee-invite-token" className="text-xs font-semibold text-slate-600">Invitation link or code</label>
              <input
                id="employee-invite-token"
                required
                autoComplete="off"
                value={tokenInput}
                onChange={event => setTokenInput(event.target.value)}
                placeholder="Paste the link from Admin/HR"
                className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label htmlFor="employee-account-name" className="text-xs font-semibold text-slate-600">Full name</label>
            <div className="relative">
              <UserRound size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="employee-account-name"
                required
                autoComplete="name"
                value={name}
                onChange={event => setName(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="employee-account-username" className="text-xs font-semibold text-slate-600">Username</label>
            <input
              id="employee-account-username"
              required
              autoComplete="username"
              minLength={3}
              maxLength={30}
              pattern="[A-Za-z0-9][A-Za-z0-9._-]{1,28}[A-Za-z0-9]"
              value={username}
              onChange={event => setUsername(event.target.value)}
              placeholder="Choose a username"
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
            />
            <p className="text-[11px] text-slate-500">Username must be unique within your organization.</p>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="employee-account-password" className="text-xs font-semibold text-slate-600">Password</label>
            <div className="relative">
              <KeyRound size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                id="employee-account-password"
                type="password"
                required
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="employee-account-confirm-password" className="text-xs font-semibold text-slate-600">Confirm password</label>
            <input
              id="employee-account-confirm-password"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
            />
          </div>

          {error && <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {isSubmitting ? 'Creating account...' : 'Create account'}
            {!isSubmitting && <ArrowRight size={16} />}
          </button>
        </form>

        <p className="mt-6 text-center text-xs text-slate-500">
          Lost your password? Contact your organization Admin/HR to reset it.
        </p>
      </div>
    </div>
  );
};

export default EmployeeInviteSignup;
