
declare global {
  interface Window {
    PasswordCredential: typeof PasswordCredential;
  }
  interface PasswordCredentialData {
    id: string;
    password: string;
    name?: string;
    iconURL?: string;
  }
  class PasswordCredential extends Credential {
    constructor(data: PasswordCredentialData);
    readonly password: string;
  }
}

import React, { useState } from 'react';
import { Lock, ArrowRight, AlertCircle, RefreshCw, Eye, EyeOff, UserRound } from 'lucide-react';
import { hrService } from '../services/hrService';
import { isSupabaseConfigured } from '../services/supabase';

interface LoginProps {
  onLoginSuccess: (user: any) => void;
  onRegisterClick: () => void;
  onBackToLanding?: () => void;
  initError?: string;
}

const BrandLogo = () => (
  <div className="flex flex-col items-center justify-center gap-6">
    <div className="relative w-24 h-24 md:w-32 md:h-32">
      <div className="absolute inset-0 bg-primary-light blur-[50px] rounded-full -z-10 opacity-50"></div>
      <div className="relative w-full h-full bg-white rounded-[1.75rem] shadow-xl flex items-center justify-center p-4 border-2 border-primary/20">
        <img
          src="/img/logwintech_pvt_ltd_logo.jpeg?v=20261222"
          className="w-full h-full object-contain"
          alt="PeopleSphere Logo"
        />
      </div>
    </div>
    <div className="text-center">
      <h1 className="text-3xl md:text-4xl font-semibold tracking-tighter flex items-center justify-center">
        <span className="text-primary">Open</span>
        <span className="text-[#f59e0b]">HR</span>
        <span className="text-[#10b981]">App</span>
      </h1>
      <p className="text-slate-400 font-bold text-[10px] uppercase tracking-[0.2em] mt-1">Personnel Gateway</p>
    </div>
  </div>
);

const Login: React.FC<LoginProps> = ({ onLoginSuccess, onBackToLanding, initError }) => {
  const params = new URLSearchParams(window.location.search);
  const hasLegacyInvite = params.has('employeeInvite');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState(
    hasLegacyInvite
      ? 'Employee invitations are no longer available. Ask your organization Admin or HR to create your profile.'
      : initError || '',
  );
  const [isLoading, setIsLoading] = useState(false);

  const isConfigured = isSupabaseConfigured();

  // Trigger iOS Safari / WKWebView "Save Password" via hidden form submission.
  //
  // Why this works:
  //   Safari only triggers the password save dialog on a real form navigation,
  //   not on XHR/fetch-only logins. We create a hidden form targeting a hidden
  //   iframe and submit it. The iframe absorbs the resulting 404.
  //
  // iOS PWA (standalone) specifics:
  //   WKWebView requires the form to be rendered (painted) for at least one
  //   animation frame before submission, otherwise credential detection is skipped.
  //   We also set the iframe src to about:blank first so WKWebView treats it as
  //   a valid navigation target (empty iframes can be ignored in standalone mode).
  //
  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim()) {
      setError('Enter your username.');
      return;
    }
    if (!isConfigured) {
      setError(`CRITICAL: Backend is not configured.`);
      return;
    }
    setIsLoading(true);
    setError('');

    try {
      const result = await hrService.loginByUsername(username, password);
      if (result.user) {
        onLoginSuccess(result.user);
      } else {
        const msg = result.error || 'Verification Failed. Check credentials.';
        setError(msg);
      }
    } catch (err: any) {
      setError(`System Error: ${err.message}`);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col bg-[#f8fafc] items-center justify-center p-4 relative overflow-hidden">
      {/* Dynamic Background */}
      <div className="absolute top-[-10%] right-[-10%] w-[40%] h-[40%] bg-primary-light blur-[100px] rounded-full -z-10"></div>
      <div className="absolute bottom-[-10%] left-[-10%] w-[40%] h-[40%] bg-teal-500/5 blur-[100px] rounded-full -z-10"></div>
      
      <div className="w-full max-w-[400px] animate-in fade-in zoom-in duration-500">
        <div className="bg-white md:shadow-[0_8px_30px_rgb(0,0,0,0.04)] md:border border-slate-100 rounded-xl overflow-hidden">
          
          <div className="p-8 md:p-12 space-y-10">
            {/* Brand Header */}
            <BrandLogo />

            <form onSubmit={handleLogin} className="space-y-6" autoComplete="on" method="post" action=".">
              <div className="space-y-5">
                <div className="space-y-1.5">
                  <label htmlFor="login-username" className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest px-1">Username</label>
                  <div className="relative group">
                    <UserRound className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors z-10" size={18} />
                    <input
                      id="login-username"
                      name="username"
                      autoComplete="username"
                      required
                      className="w-full pl-14 pr-5 py-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold text-slate-900 outline-none transition-all focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary-light placeholder:text-slate-300"
                      value={username}
                      onChange={e => setUsername(e.target.value)}
                      placeholder="Your username"
                    />
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label htmlFor="login-password" className="text-[9px] font-semibold text-slate-400 uppercase tracking-widest px-1">Password</label>
                  <div className="relative group">
                    <Lock className="absolute left-5 top-1/2 -translate-y-1/2 text-slate-400 group-focus-within:text-primary transition-colors z-10" size={18} />
                    <input
                      id="login-password"
                      type={showPassword ? "text" : "password"}
                      name="password"
                      autoComplete="current-password"
                      required
                      className="w-full pl-14 pr-12 py-4 bg-slate-50 border border-slate-100 rounded-2xl text-sm font-bold text-slate-900 outline-none transition-all focus:bg-white focus:border-primary focus:ring-4 focus:ring-primary-light placeholder:text-slate-300"
                      value={password}
                      onChange={e => setPassword(e.target.value)}
                      placeholder="Password"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-300 hover:text-primary transition-colors z-10 p-1"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {error && (
                <div className="p-3.5 bg-rose-50 text-rose-600 rounded-xl border border-rose-100 animate-in shake flex items-center gap-3 text-[10px] font-semibold uppercase tracking-wider">
                  <AlertCircle size={14} className="flex-shrink-0" />
                  <span>{error}</span>
                </div>
              )}

              <div className="space-y-4">
                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full py-4 bg-primary text-white rounded-xl font-semibold text-xs uppercase tracking-[0.2em] shadow-sm hover:bg-primary-hover active:scale-[0.97] transition-all flex items-center justify-center gap-3 disabled:opacity-70 mt-2"
                >
                  {isLoading ? <RefreshCw className="animate-spin" size={18} /> : <>Sign in <ArrowRight size={16} /></>}
                </button>
                {onBackToLanding && (
                  <button type="button" onClick={onBackToLanding} className="w-full text-center text-xs font-medium text-slate-400 hover:text-slate-600">
                    Back to home
                  </button>
                )}
              </div>
            </form>
          </div>
        </div>

        {/* System Version */}
        <p className="text-center mt-6 text-[8px] font-semibold text-slate-300 uppercase tracking-[0.4em]">v3.0 Multi-Tenant</p>
      </div>

      {/* Database Connection Indicator */}
      <div className="fixed top-6 right-6 hidden md:flex items-center gap-2 bg-white/80 backdrop-blur-md px-4 py-1.5 rounded-full border border-slate-100 shadow-sm">
        <div className={`w-1.5 h-1.5 rounded-full ${isConfigured ? 'bg-emerald-500' : 'bg-rose-500'} animate-pulse`}></div>
        <span className="text-[8px] font-semibold uppercase text-slate-500 tracking-[0.2em]">{isConfigured ? 'Node Connected' : 'No Connection'}</span>
      </div>
    </div>
  );
};

export default Login;
