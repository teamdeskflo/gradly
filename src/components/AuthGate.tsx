import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  LogOut,
  MailCheck,
  Moon,
  RefreshCw,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ThemePreference } from '../types/kmax';
import { getPasswordStrength } from '../lib/firebase';
import { normalizeInviteCode } from '../lib/sharingService';
import { GradlyLogo } from './GradlyLogo';

export interface AuthFormSuccess {
  title: string;
  detail: string;
}

interface AuthGateProps {
  pendingVerificationUser: User | null;
  pendingLinkEmail: string | null;
  authRole?: 'student' | 'viewer';
  onChangeAuthRole?: (role: 'student' | 'viewer') => void;
  inviteCode?: string;
  onChangeInviteCode?: (code: string) => void;
  onSignInGoogle: (rememberMe: boolean) => Promise<void>;
  onSignInEmail: (email: string, password: string, rememberMe: boolean) => Promise<void>;
  onSignUpEmail: (name: string, email: string, password: string, rememberMe: boolean) => Promise<void>;
  onSendPasswordReset: (email: string) => Promise<void>;
  onCheckVerification: () => Promise<boolean>;
  onResendVerification: () => Promise<void>;
  onSignOutPending: () => Promise<void>;
  onClearPendingLink: () => void;
  error: string | null;
  onClearError: () => void;
  theme: ThemePreference;
  onToggleTheme: () => void;
}

type AuthTab = 'signin' | 'signup';
type AuthMode = 'form' | 'forgot';
type BusyAction = 'google' | 'signin' | 'signup' | 'forgot' | 'check_verify' | 'resend_verify' | 'signout' | null;

const STUDY_SQUAD_ILLUSTRATION = '/assets/aistudio/Collaborative_Study_Squad_Illustration_8b39de1e.png';

function GoogleIcon() {
  return (
    <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      />
      <path
        fill="#34A853"
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      />
      <path
        fill="#FBBC05"
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      />
      <path
        fill="#EA4335"
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      />
    </svg>
  );
}

export function AuthGate({
  pendingVerificationUser,
  pendingLinkEmail,
  authRole = 'student',
  onChangeAuthRole,
  inviteCode = '',
  onChangeInviteCode,
  onSignInGoogle,
  onSignInEmail,
  onSignUpEmail,
  onSendPasswordReset,
  onCheckVerification,
  onResendVerification,
  onSignOutPending,
  onClearPendingLink,
  error,
  onClearError,
  theme,
  onToggleTheme,
}: AuthGateProps) {
  const [tab, setTab] = useState<AuthTab>('signup');
  const [mode, setMode] = useState<AuthMode>('form');

  // Shared form fields (persisted cleanly across Sign up / Sign in switches)
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [resetEmail, setResetEmail] = useState('');

  // Status & duplicate-submit protection
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<AuthFormSuccess | null>(null);
  const submitGuardRef = useRef(false);

  const rememberMe = true;
  const isBusy = busyAction !== null;
  const displayedError = localError || error;
  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const switchTab = (next: AuthTab) => {
    if (isBusy) return;
    setTab(next);
    setMode('form');
    setLocalError(null);
    setNotice(null);
    onClearError();
  };

  const openForgotMode = () => {
    if (isBusy) return;
    setResetEmail(email.trim());
    setMode('forgot');
    setLocalError(null);
    setNotice(null);
    onClearError();
  };

  const runGuarded = async (action: Exclude<BusyAction, null>, fn: () => Promise<void>) => {
    if (submitGuardRef.current || isBusy) return;
    submitGuardRef.current = true;
    setBusyAction(action);
    setLocalError(null);
    onClearError();
    try {
      await fn();
    } finally {
      submitGuardRef.current = false;
      setBusyAction(null);
    }
  };

  const handleGoogleClick = () =>
    runGuarded('google', async () => {
      setNotice(null);
      await onSignInGoogle(rememberMe);
    });

  const handleSignInSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }
    void runGuarded('signin', async () => {
      setNotice(null);
      await onSignInEmail(cleanEmail, password, rememberMe);
    });
  };

  const handleSignUpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = fullName.trim();
    const cleanEmail = email.trim();
    if (cleanName.length < 2) {
      setLocalError('Please enter your name (at least 2 characters).');
      return;
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setLocalError('Choose a password with at least 6 characters.');
      return;
    }
    void runGuarded('signup', async () => {
      setNotice(null);
      await onSignUpEmail(cleanName, cleanEmail, password, rememberMe);
    });
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = resetEmail.trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setLocalError('Enter the email address associated with your Gradly account.');
      return;
    }
    void runGuarded('forgot', async () => {
      await onSendPasswordReset(cleanEmail);
      setNotice({
        title: 'Reset link sent',
        detail: `If an account exists for ${cleanEmail}, check your inbox for the reset link.`,
      });
    });
  };

  const handleCheckVerify = () =>
    runGuarded('check_verify', async () => {
      const verified = await onCheckVerification();
      if (!verified) {
        setLocalError(
          'Your email is still unverified. Open the link in your inbox, then try again.'
        );
      }
    });

  const handleResendVerify = () =>
    runGuarded('resend_verify', async () => {
      await onResendVerification();
      setNotice({
        title: 'Verification email sent',
        detail: `We sent a fresh link to ${pendingVerificationUser?.email ?? 'your email'}.`,
      });
    });

  const handleSignOutPending = () =>
    runGuarded('signout', async () => {
      setNotice(null);
      await onSignOutPending();
    });

  const inputClass =
    'w-full h-12 px-4 text-[15px] font-sans bg-transparent text-[#292723] dark:text-[#F5F0E6] placeholder:text-[#8E8577] dark:placeholder:text-[#787166] border-[1.5px] border-[#292723] dark:border-[#8C8477] rounded-[12px] focus:outline-none focus:border-[#FF6A00] dark:focus:border-[#FF6A00] focus-visible:ring-2 focus-visible:ring-[#FF6A00]/25 disabled:opacity-60 transition-colors';

  const primaryBtnClass =
    'w-full h-12 inline-flex items-center justify-center gap-2 px-5 text-[15px] font-semibold font-sans text-[#292723] bg-[#FF6A00] hover:bg-[#e86000] active:scale-[0.99] rounded-[12px] transition-all disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F0E6] dark:focus-visible:ring-offset-[#10100E] whitespace-nowrap';

  const labelClass =
    'block text-[13px] font-medium font-sans text-[#292723] dark:text-[#F5F0E6] mb-1.5';

  const strengthColors = [
    'bg-[#DDD4C3] dark:bg-[#2F2C27]',
    'bg-[#DC2626]',
    'bg-[#D97706]',
    'bg-[#FF6A00]',
    'bg-[#15803D]',
  ];

  const isDark = theme === 'dark';

  return (
    <div className="min-h-[100dvh] lg:h-[100dvh] lg:overflow-hidden grid grid-cols-1 lg:grid-cols-2 bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] font-sans transition-colors">
      {/* Left Half: Logo + Unboxed Centred Form */}
      <section className="relative flex flex-col min-h-[100dvh] lg:min-h-0 lg:h-full px-6 sm:px-10 py-6 lg:border-r lg:border-[#DDD4C3] dark:lg:border-[#2F2C27]">
        {/* Top Row: Logo at top left; compact theme toggle on mobile top right */}
        <div className="flex items-center justify-between shrink-0">
          <GradlyLogo heightClass="h-8" />
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
            title={isDark ? 'Light mode' : 'Dark mode'}
            className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-[10px] border border-[#292723]/20 dark:border-[#F5F0E6]/20 text-[#292723] dark:text-[#F5F0E6] hover:bg-[#EAE2D3] dark:hover:bg-[#1F1E1A] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] transition-colors shrink-0"
          >
            {isDark ? <Sun className="w-4 h-4 text-[#FF6A00]" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Centred Auth Form (max 380px, no card box) */}
        <div className="flex-1 flex items-center justify-center py-6 lg:py-4">
          <div className="w-full max-w-[380px]">
            {pendingVerificationUser ? (
              /* Email Verification Screen */
              <div className="space-y-5">
                <div className="space-y-2">
                  <div className="w-11 h-11 rounded-[12px] bg-[#FF6A00]/15 text-[#FF6A00] flex items-center justify-center">
                    <MailCheck className="w-5 h-5" />
                  </div>
                  <h1 className="font-display text-[32px] font-bold leading-[1.15] tracking-[-0.025em] text-[#292723] dark:text-[#F5F0E6] [text-wrap:balance]">
                    Check your inbox
                  </h1>
                  <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                    We sent a verification link to{' '}
                    <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                      {pendingVerificationUser.email}
                    </span>
                    . Open it to continue.
                  </p>
                </div>

                {displayedError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-[12px] leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{displayedError}</span>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-[12px] leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{notice.title}</p>
                      <p className="mt-0.5 opacity-90">{notice.detail}</p>
                    </div>
                  </div>
                )}

                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={handleCheckVerify}
                    disabled={isBusy}
                    className={primaryBtnClass}
                  >
                    {busyAction === 'check_verify' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <RefreshCw className="w-4 h-4" />
                    )}
                    {busyAction === 'check_verify' ? 'Checking…' : "I've verified — Continue"}
                  </button>

                  <button
                    type="button"
                    onClick={handleResendVerify}
                    disabled={isBusy}
                    className="w-full h-12 inline-flex items-center justify-center gap-2 px-5 text-[14px] font-semibold text-[#292723] dark:text-[#F5F0E6] bg-transparent hover:bg-[#EAE2D3] dark:hover:bg-[#1F1E1A] border-[1.5px] border-[#292723] dark:border-[#8C8477] rounded-[12px] transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                  >
                    {busyAction === 'resend_verify' ? 'Sending…' : 'Resend verification email'}
                  </button>
                </div>

                <p className="text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
                  Wrong account?{' '}
                  <button
                    type="button"
                    onClick={handleSignOutPending}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1 font-semibold text-[#292723] dark:text-[#F5F0E6] underline underline-offset-4 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign out
                  </button>
                </p>
              </div>
            ) : mode === 'forgot' ? (
              /* Forgot Password Flow */
              <div className="space-y-5">
                <button
                  type="button"
                  onClick={() => {
                    setMode('form');
                    setTab('signin');
                    setLocalError(null);
                    setNotice(null);
                    onClearError();
                  }}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  Back to Sign in
                </button>

                <div className="space-y-1.5">
                  <h1 className="font-display text-[32px] font-bold leading-[1.15] tracking-[-0.025em] text-[#292723] dark:text-[#F5F0E6] [text-wrap:balance]">
                    Reset password
                  </h1>
                  <p className="text-[15px] text-[#665F54] dark:text-[#A9A193]">
                    Enter your email and we&apos;ll send a reset link.
                  </p>
                </div>

                {displayedError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-[12px] leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{displayedError}</span>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-[12px] leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{notice.title}</p>
                      <p className="mt-0.5 opacity-90">{notice.detail}</p>
                    </div>
                  </div>
                )}

                <form onSubmit={handleForgotSubmit} className="space-y-4" noValidate>
                  <div>
                    <label htmlFor="auth-reset-email" className={labelClass}>
                      Email
                    </label>
                    <input
                      id="auth-reset-email"
                      type="email"
                      autoComplete="email"
                      required
                      disabled={isBusy}
                      value={resetEmail}
                      onChange={(e) => setResetEmail(e.target.value)}
                      placeholder="you@example.com"
                      className={inputClass}
                    />
                  </div>

                  <button type="submit" disabled={isBusy} className={primaryBtnClass}>
                    {busyAction === 'forgot' && <Loader2 className="w-4 h-4 animate-spin" />}
                    {busyAction === 'forgot' ? 'Sending reset link…' : 'Send reset link'}
                  </button>
                </form>
              </div>
            ) : (
              /* Main Sign Up / Sign In Form (no card box, no tabs) */
              <div className="space-y-4">
                <div className="space-y-1.5 text-center">
                  <h1 className="font-display text-[32px] sm:text-[34px] font-bold leading-[1.12] tracking-[-0.025em] text-[#292723] dark:text-[#F5F0E6] [text-wrap:balance]">
                    {authRole === 'viewer'
                      ? tab === 'signup'
                        ? 'Parent & teacher access'
                        : 'Viewer sign in'
                      : tab === 'signup'
                        ? 'Hi, welcome!'
                        : 'Welcome back!'}
                  </h1>
                  {authRole === 'viewer' && (
                    <p className="text-[13px] text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                      View read-only progress after the student approves your invite code.
                    </p>
                  )}
                </div>

                {authRole === 'viewer' && (
                  <div className="rounded-[12px] border border-[#FF6A00]/50 bg-[#FFF4EB] px-3.5 py-3 dark:border-[#FF6A00]/40 dark:bg-[#2B1B10]">
                    <div className="flex items-center justify-between gap-2 mb-1.5">
                      <label
                        htmlFor="auth-invite-code"
                        className="text-[12px] font-semibold text-[#292723] dark:text-[#F5F0E6]"
                      >
                        Student invite code
                      </label>
                      {onChangeAuthRole && (
                        <button
                          type="button"
                          onClick={() => onChangeAuthRole('student')}
                          className="text-[11px] font-semibold text-[#665F54] hover:text-[#292723] dark:text-[#CFC8BC] dark:hover:text-[#F5F0E6] underline underline-offset-2"
                        >
                          I&apos;m a student
                        </button>
                      )}
                    </div>
                    <input
                      id="auth-invite-code"
                      type="text"
                      value={inviteCode}
                      onChange={(e) => onChangeInviteCode?.(normalizeInviteCode(e.target.value))}
                      placeholder="Enter invite code (optional now)"
                      autoComplete="off"
                      disabled={isBusy}
                      className="w-full h-10 px-3 font-mono text-[14px] uppercase tracking-[0.12em] bg-[#FCF9F4] dark:bg-[#191815] text-[#292723] dark:text-[#F5F0E6] placeholder:font-sans placeholder:tracking-normal placeholder:text-[#8E8577] border border-[#DDD4C3] dark:border-[#4B443A] rounded-[9px] focus:outline-none focus:border-[#FF6A00]"
                    />
                    <p className="mt-1.5 text-[11px] text-[#665F54] dark:text-[#A9A193]">
                      Saved automatically through email or Google sign-in.
                    </p>
                  </div>
                )}

                {pendingLinkEmail && (
                  <div
                    role="status"
                    className="px-3.5 py-2.5 text-[13px] bg-[#FFF4EB] dark:bg-[#2B1B10] border border-[#FF6A00]/60 rounded-[12px] space-y-1"
                  >
                    <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                      Link Google to {pendingLinkEmail}
                    </p>
                    <p className="text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                      Sign in with your password below to link Google to your existing account.
                    </p>
                    <button
                      type="button"
                      onClick={onClearPendingLink}
                      className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {displayedError && (
                  <div
                    role="alert"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-[12px] leading-relaxed"
                  >
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p>{displayedError}</p>
                      {tab === 'signup' &&
                        displayedError.toLowerCase().includes('already exists') && (
                          <button
                            type="button"
                            onClick={() => switchTab('signin')}
                            className="text-[12px] font-semibold text-[#FF6A00] hover:underline"
                          >
                            Switch to Sign in
                          </button>
                        )}
                    </div>
                  </div>
                )}

                {notice && (
                  <div
                    role="status"
                    className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-[12px] leading-relaxed"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{notice.title}</p>
                      <p className="mt-0.5 opacity-90">{notice.detail}</p>
                    </div>
                  </div>
                )}

                {tab === 'signup' ? (
                  <form onSubmit={handleSignUpSubmit} className="space-y-3.5" noValidate>
                    <div>
                      <label htmlFor="auth-signup-name" className={labelClass}>
                        Name
                      </label>
                      <input
                        id="auth-signup-name"
                        type="text"
                        autoComplete="name"
                        required
                        disabled={isBusy}
                        maxLength={100}
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Your name"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-signup-email" className={labelClass}>
                        Email
                      </label>
                      <input
                        id="auth-signup-email"
                        type="email"
                        autoComplete="email"
                        required
                        disabled={isBusy}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <label htmlFor="auth-signup-password" className={labelClass}>
                        Password
                      </label>
                      <div className="relative">
                        <input
                          id="auth-signup-password"
                          type={showPass ? 'text' : 'password'}
                          autoComplete="new-password"
                          required
                          disabled={isBusy}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="At least 6 characters"
                          className={`${inputClass} pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          aria-label={showPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                      {password.length > 0 && (
                        <div className="mt-2 flex items-center gap-2">
                          <div className="flex-1 grid grid-cols-4 gap-1" aria-hidden="true">
                            {[1, 2, 3, 4].map((step) => (
                              <span
                                key={step}
                                className={`h-1 rounded-full transition-colors ${
                                  strength.score >= step
                                    ? strengthColors[strength.score]
                                    : 'bg-[#DDD4C3] dark:bg-[#2F2C27]'
                                }`}
                              />
                            ))}
                          </div>
                          <span className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] whitespace-nowrap">
                            {strength.label}
                          </span>
                        </div>
                      )}
                    </div>

                    <button type="submit" disabled={isBusy} className={`${primaryBtnClass} mt-1`}>
                      {busyAction === 'signup' && <Loader2 className="w-4 h-4 animate-spin" />}
                      {busyAction === 'signup' ? 'Creating account…' : 'Sign up'}
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleSignInSubmit} className="space-y-3.5" noValidate>
                    <div>
                      <label htmlFor="auth-signin-email" className={labelClass}>
                        Email
                      </label>
                      <input
                        id="auth-signin-email"
                        type="email"
                        autoComplete="email"
                        required
                        disabled={isBusy}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label
                          htmlFor="auth-signin-password"
                          className="text-[13px] font-medium font-sans text-[#292723] dark:text-[#F5F0E6]"
                        >
                          Password
                        </label>
                        <button
                          type="button"
                          onClick={openForgotMode}
                          disabled={isBusy}
                          className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                        >
                          Forgot password?
                        </button>
                      </div>
                      <div className="relative">
                        <input
                          id="auth-signin-password"
                          type={showPass ? 'text' : 'password'}
                          autoComplete="current-password"
                          required
                          disabled={isBusy}
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="Enter your password"
                          className={`${inputClass} pr-11`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowPass((v) => !v)}
                          aria-label={showPass ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                        >
                          {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </div>

                    <button type="submit" disabled={isBusy} className={`${primaryBtnClass} mt-1`}>
                      {busyAction === 'signin' && <Loader2 className="w-4 h-4 animate-spin" />}
                      {busyAction === 'signin' ? 'Signing in…' : 'Sign in'}
                    </button>
                  </form>
                )}

                {/* Switch between Sign up and Sign in */}
                <p className="text-center text-[14px] text-[#665F54] dark:text-[#A9A193]">
                  {tab === 'signup' ? 'Already have an account? ' : 'New to Gradly? '}
                  <button
                    type="button"
                    onClick={() => switchTab(tab === 'signup' ? 'signin' : 'signup')}
                    disabled={isBusy}
                    className="font-semibold text-[#292723] dark:text-[#F5F0E6] underline underline-offset-4 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                  >
                    {tab === 'signup' ? 'Sign in' : 'Sign up'}
                  </button>
                </p>

                {/* Divider */}
                <div className="relative flex items-center" aria-hidden="true">
                  <div className="flex-grow border-t border-[#DDD4C3] dark:border-[#2F2C27]" />
                  <span className="px-3 text-[13px] font-medium text-[#8E8577] dark:text-[#787166]">
                    or
                  </span>
                  <div className="flex-grow border-t border-[#DDD4C3] dark:border-[#2F2C27]" />
                </div>

                {/* Continue with Google */}
                <button
                  type="button"
                  onClick={handleGoogleClick}
                  disabled={isBusy}
                  className="w-full h-12 inline-flex items-center justify-center gap-2.5 px-5 text-[15px] font-semibold font-sans text-[#292723] dark:text-[#F5F0E6] bg-transparent hover:bg-[#EAE2D3] dark:hover:bg-[#1E1C18] border-[1.5px] border-[#292723] dark:border-[#8C8477] rounded-[12px] transition-colors disabled:opacity-60 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] focus-visible:ring-offset-2 focus-visible:ring-offset-[#F5F0E6] dark:focus-visible:ring-offset-[#10100E]"
                >
                  {busyAction === 'google' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <GoogleIcon />
                  )}
                  {busyAction === 'google' ? 'Opening Google…' : 'Continue with Google'}
                </button>

                {onChangeAuthRole && authRole !== 'viewer' && (
                  <p className="text-center text-[13px] text-[#665F54] dark:text-[#A9A193]">
                    <button
                      type="button"
                      onClick={() => onChangeAuthRole('viewer')}
                      disabled={isBusy}
                      className="font-semibold text-[#292723] dark:text-[#F5F0E6] underline underline-offset-4 hover:text-[#FF6A00] dark:hover:text-[#FF6A00] transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                    >
                      I&apos;m a parent or teacher
                    </button>
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Right Half (Desktop): Unaltered illustration on cream panel + theme toggle at top right */}
      <aside className="relative hidden lg:flex flex-col items-center justify-center h-full px-10 py-8 bg-[#FAF1E0]">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
          title={isDark ? 'Light mode' : 'Dark mode'}
          className="absolute top-6 right-6 inline-flex items-center justify-center w-9 h-9 rounded-[10px] border border-[#292723]/18 bg-[#FCF9F4]/80 text-[#292723] hover:bg-[#EAE2D3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] transition-colors"
        >
          {isDark ? <Sun className="w-4 h-4 text-[#FF6A00]" /> : <Moon className="w-4 h-4" />}
        </button>

        <div className="w-full max-w-[540px] flex flex-col items-center justify-center gap-4">
          <img
            src={STUDY_SQUAD_ILLUSTRATION}
            alt="Students studying together with a checklist, laptop, books, and calendar"
            referrerPolicy="no-referrer"
            draggable={false}
            className="w-full max-w-[500px] max-h-[calc(100dvh-148px)] object-contain select-none"
          />
          <p className="font-display text-[22px] font-semibold tracking-[-0.02em] text-[#292723] text-center">
            Study, sorted.
          </p>
        </div>
      </aside>
    </div>
  );
}
