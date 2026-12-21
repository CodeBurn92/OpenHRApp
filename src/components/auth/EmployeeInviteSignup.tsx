import React, { useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, Building2, KeyRound, UserRound } from 'lucide-react';
import { hrService } from '../../services/hrService';
import { useToast } from '../../context/ToastContext';
import { isValidUsername, normalizeUsername } from '../../utils/username';

interface SignupOrganization {
  id: string;
  name: string;
  country: string;
}

interface Props {
  inviteToken?: string;
  onBack: () => void;
  onLoginSuccess: (user: any) => void;
}

const EmployeeInviteSignup: React.FC<Props> = ({ inviteToken, onBack, onLoginSuccess }) => {
  const { showToast } = useToast();
  const [organizations, setOrganizations] = useState<SignupOrganization[]>([]);
  const [isLoadingOrganizations, setIsLoadingOrganizations] = useState(!inviteToken);
  const [organizationId, setOrganizationId] = useState('');
  const [submittedOrganizationName, setSubmittedOrganizationName] = useState('');
  const [name, setName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSubmitted, setIsSubmitted] = useState(false);

  useEffect(() => {
    if (inviteToken) return;

    let active = true;
    hrService.getSignupOrganizations()
      .then(items => {
        if (active) setOrganizations(items);
      })
      .catch(err => {
        if (active) setError(err instanceof Error ? err.message : 'Could not load organizations.');
      })
      .finally(() => {
        if (active) setIsLoadingOrganizations(false);
      });

    return () => { active = false; };
  }, [inviteToken]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalizedUsername = normalizeUsername(username);
    setError('');

    if (!inviteToken && !organizationId) {
      setError('Choose your organization.');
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
      if (inviteToken) {
        const created = await hrService.acceptEmployeeInvite({
          token: inviteToken,
          name: name.trim(),
          username: normalizedUsername,
          password,
        });
        if (!created.success) {
          setError(created.error || 'Could not create employee account.');
          return;
        }

        const login = await hrService.loginByUsername(normalizedUsername, password);
        if (!login.user) {
          setError(`Account created, but automatic sign-in failed. Sign in with username ${normalizedUsername}.`);
          return;
        }
        showToast('Employee account created.', 'success');
        onLoginSuccess(login.user);
      } else {
        const created = await hrService.createEmployeeSignup({
          organizationId,
          name: name.trim(),
          username: normalizedUsername,
          password,
        });
        if (!created.success) {
          setError(created.error || 'Could not submit your account request.');
          return;
        }
        setSubmittedOrganizationName(organizations.find(org => org.id === organizationId)?.name || 'your organization');
        setPassword('');
        setConfirmPassword('');
        setIsSubmitted(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create employee account.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isSubmitted) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-[#f8fafc] p-4">
        <div className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-8 text-center shadow-xl md:p-10">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
            <UserRound size={25} />
          </div>
          <p className="mt-6 text-xs font-bold uppercase tracking-[0.18em] text-primary">Request submitted</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Waiting for approval</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-500">
            Your request to join {submittedOrganizationName} is with its Admin/HR. After approval, sign in with username <span className="font-semibold text-slate-700">{normalizeUsername(username)}</span> and your password.
          </p>
          <button type="button" onClick={onBack} className="mt-8 inline-flex items-center gap-2 rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-white hover:bg-primary-hover">
            <ArrowLeft size={16} />
            Back to sign in
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#f8fafc] p-4">
      <div className="w-full max-w-lg rounded-2xl border border-slate-100 bg-white p-8 shadow-xl md:p-10">
        <button type="button" onClick={onBack} className="mb-8 inline-flex items-center gap-2 text-sm font-semibold text-slate-500 hover:text-primary">
          <ArrowLeft size={16} />
          Back to sign in
        </button>
        <div className="mb-8">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-primary">{inviteToken ? 'Employee invitation' : 'Employee account'}</p>
          <h1 className="mt-2 text-2xl font-semibold text-slate-900">Create your account</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-500">
            {inviteToken
              ? 'Choose a username and password to finish setting up your account.'
              : 'Choose your organization and create a username and password. Admin/HR approval is required before you can sign in.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {!inviteToken && (
            <div className="space-y-1.5">
              <label htmlFor="employee-account-organization" className="text-xs font-semibold text-slate-600">Organization</label>
              <div className="relative">
                <Building2 size={17} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <select
                  id="employee-account-organization"
                  required
                  value={organizationId}
                  onChange={event => setOrganizationId(event.target.value)}
                  disabled={isLoadingOrganizations || organizations.length === 0}
                  className="w-full appearance-none rounded-xl border border-slate-200 bg-slate-50 py-3 pl-11 pr-4 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light disabled:opacity-60"
                >
                  <option value="">
                    {isLoadingOrganizations ? 'Loading organizations...' : 'Select your organization'}
                  </option>
                  {organizations.map(org => (
                    <option key={org.id} value={org.id}>{org.name}{org.country ? ` (${org.country})` : ''}</option>
                  ))}
                </select>
              </div>
              {!isLoadingOrganizations && organizations.length === 0 && !error && (
                <p className="text-xs text-amber-700">No organizations are currently available for signup.</p>
              )}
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
                maxLength={120}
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
            <p className="text-[11px] text-slate-500">Usernames are unique across all organizations.</p>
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
                maxLength={128}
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
              maxLength={128}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm outline-none focus:border-primary focus:ring-4 focus:ring-primary-light"
            />
          </div>

          {error && <p role="alert" className="rounded-xl border border-rose-100 bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}

          <button
            type="submit"
            disabled={isSubmitting || (!inviteToken && (isLoadingOrganizations || organizations.length === 0))}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-primary py-4 text-sm font-semibold text-white hover:bg-primary-hover disabled:opacity-60"
          >
            {isSubmitting ? 'Submitting...' : inviteToken ? 'Create account' : 'Request account'}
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
