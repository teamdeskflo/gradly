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
  ShieldCheck,
  Sun,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type { ThemePreference } from '../types/kmax';
import { getPasswordStrength } from '../lib/firebase';
import { GradlyLogo } from './GradlyLogo';

export interface AuthFormSuccess {
  title: string;
  detail: string;
}

interface AuthGateProps {
  pendingVerificationUser: User | null;
  pendingLinkEmail: string | null;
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
type AuthMode = 'tabs' | 'forgot';
type BusyAction = 'google' | 'signin' | 'signup' | 'forgot' | 'check_verify' | 'resend_verify' | 'signout' | null;

function GoogleIcon() {
  return (
    <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="currentColor"
        d="M21.35 11.1h-9.18v2.73h5.51c-.24 1.28-.96 2.36-2.04 3.09v2.56h3.3c1.93-1.78 3.04-4.4 3.04-7.5 0-.62-.06-1.22-.16-1.8z"
      />
      <path
        fill="currentColor"
        d="M12.17 22c2.75 0 5.06-.91 6.74-2.46l-3.3-2.56c-.91.61-2.08.97-3.44.97-2.64 0-4.88-1.78-5.68-4.18H3.08v2.64C4.75 19.72 8.19 22 12.17 22z"
      />
      <path
        fill="currentColor"
        d="M6.49 13.77A5.95 5.95 0 0 1 6.18 12c0-.61.11-1.21.31-1.77V7.59H3.08A9.97 9.97 0 0 0 2.17 12c0 1.61.39 3.14 1.08 4.41l3.24-2.64z"
      />
      <path
        fill="currentColor"
        d="M12.17 6.05c1.5 0 2.84.51 3.9 1.52l2.92-2.92C17.22 2.99 14.92 2 12.17 2 8.19 2 4.75 4.28 3.08 7.59l3.41 2.64c.8-2.4 3.04-4.18 5.68-4.18z"
      />
    </svg>
  );
}

function AnimatedBrandMark() {
  return (
    <div className="relative inline-flex items-center gap-3.5 select-none">
      <div className="relative w-14 h-12 flex items-center justify-center shrink-0">
        <span
          aria-hidden="true"
          className="gradly-auth-halo absolute inset-0 rounded-2xl bg-[#FF6A00]/20 blur-md pointer-events-none"
        />
        <svg
          className="relative w-12 h-11 overflow-visible"
          viewBox="0 0 1296 1108"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
        >
          <path
            className="gradly-auth-piece-top fill-[#FF6A00]"
            d="M528.6,4.6Q540.8,0.8 647.4,0.4Q754.0,0.0 764.6,2.4Q775.2,4.8 779.4,7.6Q783.6,10.4 787.0,17.0Q790.4,23.6 791.2,127.8Q792.0,232.0 788.2,248.2Q784.4,264.4 775.6,285.6Q766.8,306.8 751.2,330.2Q735.6,353.6 705.6,385.6Q675.6,417.6 667.2,423.2Q658.8,428.8 652.8,430.0Q646.8,431.2 636.6,426.4Q626.4,421.6 601.4,396.6Q576.4,371.6 556.8,345.2Q537.2,318.8 525.4,293.6Q513.6,268.4 508.8,246.2Q504.0,224.0 504.0,130.0Q504.0,36.0 505.6,28.6Q507.2,21.2 511.8,14.8Q516.4,8.4 528.6,4.6Z"
          />
          <path
            className="gradly-auth-piece-left fill-[#292723] dark:fill-[#F5F0E6]"
            d="M212.6,197.6Q226.8,190.8 236.8,192.0Q246.8,193.2 259.2,201.8Q271.6,210.4 396.6,322.4Q521.6,434.4 535.2,452.8Q548.8,471.2 555.6,485.4Q562.4,499.6 566.2,518.8Q570.0,538.0 569.0,553.0Q568.0,568.0 565.2,580.2Q562.4,592.4 554.6,609.6Q546.8,626.8 537.2,640.2Q527.6,653.6 511.6,669.6Q495.6,685.6 332.6,828.6Q169.6,971.6 160.0,977.0Q150.4,982.4 141.2,983.2Q132.0,984.0 120.6,980.4Q109.2,976.8 94.8,966.2Q80.4,955.6 60.4,936.6Q40.4,917.6 27.8,901.2Q15.2,884.8 9.4,871.6Q3.6,858.4 1.8,843.2Q0.0,828.0 2.8,815.8Q5.6,803.6 12.4,789.4Q19.2,775.2 44.8,743.8Q70.4,712.4 96.8,691.8Q123.2,671.2 257.0,618.4Q390.8,565.6 386.8,561.4Q382.8,557.2 268.0,510.0Q153.2,462.8 142.8,455.2Q132.4,447.6 123.8,434.2Q115.2,420.8 110.6,405.4Q106.0,390.0 105.0,374.0Q104.0,358.0 111.6,330.6Q119.2,303.2 139.8,272.8Q160.4,242.4 179.4,223.4Q198.4,204.4 212.6,197.6Z"
          />
          <path
            className="gradly-auth-piece-right fill-[#292723] dark:fill-[#F5F0E6]"
            d="M1045.6,197.6Q1058.8,190.8 1071.8,193.0Q1084.8,195.2 1094.2,201.8Q1103.6,208.4 1123.6,229.4Q1143.6,250.4 1158.2,271.8Q1172.8,293.2 1182.4,321.6Q1192.0,350.0 1192.0,367.0Q1192.0,384.0 1187.4,401.4Q1182.8,418.8 1176.2,430.2Q1169.6,441.6 1153.2,454.2Q1136.8,466.8 1021.4,515.4Q906.0,564.0 1038.4,616.6Q1170.8,669.2 1191.2,683.8Q1211.6,698.4 1227.6,714.4Q1243.6,730.4 1260.2,751.8Q1276.8,773.2 1286.4,797.6Q1296.0,822.0 1295.0,839.0Q1294.0,856.0 1288.4,869.4Q1282.8,882.8 1273.2,896.2Q1263.6,909.6 1236.6,935.6Q1209.6,961.6 1196.2,970.2Q1182.8,978.8 1173.4,981.4Q1164.0,984.0 1152.6,982.4Q1141.2,980.8 1132.8,975.2Q1124.4,969.6 958.4,823.6Q792.4,677.6 770.8,651.2Q749.2,624.8 743.4,612.6Q737.6,600.4 732.8,581.2Q728.0,562.0 728.0,544.0Q728.0,526.0 731.8,511.8Q735.6,497.6 742.4,483.4Q749.2,469.2 759.8,454.8Q770.4,440.4 880.4,340.4Q990.4,240.4 1011.4,222.4Q1032.4,204.4 1045.6,197.6Z"
          />
          <path
            className="gradly-auth-piece-bottom fill-[#FF6A00]"
            d="M633.6,701.6Q646.8,694.8 659.2,699.6Q671.6,704.4 714.6,743.4Q757.6,782.4 769.6,794.4Q781.6,806.4 791.0,823.0Q800.4,839.6 804.2,857.8Q808.0,876.0 808.0,977.0Q808.0,1078.0 803.8,1087.8Q799.6,1097.6 794.0,1101.0Q788.4,1104.4 781.2,1106.2Q774.0,1108.0 649.0,1108.0Q524.0,1108.0 514.6,1105.4Q505.2,1102.8 498.2,1094.8Q491.2,1086.8 489.6,991.4Q488.0,896.0 490.0,876.0Q492.0,856.0 495.6,844.6Q499.2,833.2 514.8,811.8Q530.4,790.4 575.4,749.4Q620.4,708.4 633.6,701.6Z"
          />
        </svg>
      </div>
      <div>
        <span className="font-display text-[28px] font-bold tracking-[-0.03em] text-[#292723] dark:text-[#F5F0E6] leading-none block">
          Gradly
        </span>
        <span className="text-[12px] font-medium text-[#665F54] dark:text-[#A9A193] tracking-wide">
          Personal Academic Workspace
        </span>
      </div>
    </div>
  );
}

export function AuthGate({
  pendingVerificationUser,
  pendingLinkEmail,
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
  const [tab, setTab] = useState<AuthTab>('signin');
  const [mode, setMode] = useState<AuthMode>('tabs');

  // Shared & Sign-In fields
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showSignInPass, setShowSignInPass] = useState(false);

  // Sign-Up fields
  const [fullName, setFullName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showSignUpPass, setShowSignUpPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Forgot password field
  const [resetEmail, setResetEmail] = useState('');

  // Status & duplicate-submit protection
  const [busyAction, setBusyAction] = useState<BusyAction>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<AuthFormSuccess | null>(null);
  const submitGuardRef = useRef(false);

  const isBusy = busyAction !== null;
  const displayedError = localError || error;
  const strength = useMemo(() => getPasswordStrength(password), [password]);

  const switchTab = (next: AuthTab) => {
    if (isBusy) return;
    setTab(next);
    setMode('tabs');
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
      setLocalError('Please enter your full name (at least 2 characters).');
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
    if (password !== confirmPassword) {
      setLocalError('Passwords do not match. Re-enter both fields identically.');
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
        title: 'Password reset link sent',
        detail: `If an account exists for ${cleanEmail}, check your inbox (and spam folder) for the reset link.`,
      });
    });
  };

  const handleCheckVerify = () =>
    runGuarded('check_verify', async () => {
      const verified = await onCheckVerification();
      if (!verified) {
        setLocalError(
          'Your email is still marked unverified. Open the verification link in your inbox, then click Check again.'
        );
      }
    });

  const handleResendVerify = () =>
    runGuarded('resend_verify', async () => {
      await onResendVerification();
      setNotice({
        title: 'Verification email sent',
        detail: `We sent a fresh confirmation link to ${pendingVerificationUser?.email ?? 'your email'}.`,
      });
    });

  const handleSignOutPending = () =>
    runGuarded('signout', async () => {
      setNotice(null);
      await onSignOutPending();
    });

  const inputClass =
    'w-full px-3.5 py-2.5 text-[15px] bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] placeholder:text-[#8E8577] dark:placeholder:text-[#787166] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]/60 focus:border-[#FF6A00] transition-colors';

  const strengthColors = [
    'bg-[#DDD4C3] dark:bg-[#2F2C27]',
    'bg-[#DC2626]',
    'bg-[#D97706]',
    'bg-[#FF6A00]',
    'bg-[#15803D]',
  ];

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F0E6] dark:bg-[#10100E] text-[#292723] dark:text-[#F5F0E6] transition-colors">
      <header className="flex items-center justify-between px-6 sm:px-10 py-4 border-b border-[#DDD4C3] dark:border-[#2F2C27]">
        <GradlyLogo heightClass="h-8" />
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
          className="inline-flex items-center gap-2 px-3.5 py-2 text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-xl hover:bg-[#EAE2D3] dark:hover:bg-[#24221E] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] transition-colors whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 text-[#FF6A00]" />
          ) : (
            <Moon className="w-3.5 h-3.5 text-[#FF6A00]" />
          )}
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Panel: Brand, Animated Symbol, Tagline & Overview */}
          <section className="lg:col-span-6 flex flex-col justify-center space-y-6">
            <AnimatedBrandMark />

            <div className="space-y-3">
              <p className="text-[13px] font-semibold uppercase tracking-[0.08em] text-[#FF6A00]">
                Your Personal Academic Operating System
              </p>
              <h1 className="font-display text-[30px] sm:text-[36px] font-bold leading-[1.14] tracking-[-0.025em] text-[#292723] dark:text-[#F5F0E6] [text-wrap:balance]">
                Plan every syllabus unit, track real mastery, and study with zero noise.
              </h1>
              <p className="text-[15px] text-[#665F54] dark:text-[#A9A193] leading-relaxed max-w-lg">
                Organise subjects, chapters, notes libraries, and A4 study sheets in one private workspace synced seamlessly across Google and Email sign-in.
              </p>
            </div>

            <div className="pt-2 border-t border-[#DDD4C3] dark:border-[#2F2C27] grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13px]">
              <div>
                <p className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Subject → Topic Tree
                </p>
                <p className="text-[#665F54] dark:text-[#A9A193] mt-0.5 leading-relaxed">
                  Real progress computed from your own milestones and checklists.
                </p>
              </div>
              <div>
                <p className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  Notes Studio & A4 PDF
                </p>
                <p className="text-[#665F54] dark:text-[#A9A193] mt-0.5 leading-relaxed">
                  Write, format, and export clean multi-page notes with optional Gemini help.
                </p>
              </div>
              <div>
                <p className="font-display font-semibold text-[#292723] dark:text-[#F5F0E6]">
                  One Unified Account
                </p>
                <p className="text-[#665F54] dark:text-[#A9A193] mt-0.5 leading-relaxed">
                  Same email via Google or password links safely without losing records.
                </p>
              </div>
            </div>
          </section>

          {/* Right Panel: Interactive Auth Card */}
          <section className="lg:col-span-6 w-full max-w-md mx-auto lg:max-w-none">
            <div className="bg-[#FCF9F4] dark:bg-[#191815] border border-[#DDD4C3] dark:border-[#2F2C27] rounded-2xl p-6 sm:p-8 shadow-[0_12px_36px_-18px_rgba(41,39,35,0.28)] dark:shadow-[0_16px_40px_-18px_rgba(0,0,0,0.65)] space-y-5">
              {pendingVerificationUser ? (
                /* Email Verification Gate */
                <div className="space-y-5">
                  <div className="flex items-start gap-3.5">
                    <div className="w-10 h-10 rounded-xl bg-[#FF6A00]/15 text-[#FF6A00] flex items-center justify-center shrink-0">
                      <MailCheck className="w-5 h-5" />
                    </div>
                    <div>
                      <h2 className="font-display text-[22px] font-bold leading-[1.2] text-[#292723] dark:text-[#F5F0E6]">
                        Verify your email address
                      </h2>
                      <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1 leading-relaxed">
                        We sent a confirmation link to{' '}
                        <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                          {pendingVerificationUser.email}
                        </span>
                        . Verify your inbox to unlock your private workspace.
                      </p>
                    </div>
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-xl leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{displayedError}</span>
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-xl leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">{notice.title}</p>
                        <p className="mt-0.5 opacity-90">{notice.detail}</p>
                      </div>
                    </div>
                  )}

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={handleCheckVerify}
                      disabled={isBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                    >
                      {busyAction === 'check_verify' ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <RefreshCw className="w-4 h-4" />
                      )}
                      {busyAction === 'check_verify'
                        ? 'Checking status…'
                        : "I've verified — Continue"}
                    </button>

                    <button
                      type="button"
                      onClick={handleResendVerify}
                      disabled={isBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-[14px] font-medium text-[#292723] dark:text-[#F5F0E6] bg-[#EAE2D3] dark:bg-[#24221E] hover:bg-[#DDD4C3] dark:hover:bg-[#2F2C27] rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                    >
                      {busyAction === 'resend_verify' ? 'Sending…' : 'Resend verification email'}
                    </button>
                  </div>

                  <div className="pt-3 border-t border-[#DDD4C3] dark:border-[#2F2C27] flex items-center justify-between gap-3 text-[13px]">
                    <span className="text-[#665F54] dark:text-[#A9A193]">
                      Using a Google email?
                    </span>
                    <button
                      type="button"
                      onClick={handleSignOutPending}
                      disabled={isBusy}
                      className="inline-flex items-center gap-1.5 font-medium text-[#FF6A00] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      Use another account
                    </button>
                  </div>
                </div>
              ) : mode === 'forgot' ? (
                /* Forgot Password Flow */
                <div className="space-y-5">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('tabs');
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

                  <div>
                    <h2 className="font-display text-[22px] font-bold leading-[1.2] text-[#292723] dark:text-[#F5F0E6]">
                      Reset your password
                    </h2>
                    <p className="text-[14px] text-[#665F54] dark:text-[#A9A193] mt-1 leading-relaxed">
                      Enter your email address and Gradly will send a password reset link.
                    </p>
                  </div>

                  {displayedError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-xl leading-relaxed"
                    >
                      <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{displayedError}</span>
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-xl leading-relaxed"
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
                      <label
                        htmlFor="auth-reset-email"
                        className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                      >
                        Email address
                      </label>
                      <input
                        id="auth-reset-email"
                        type="email"
                        autoComplete="email"
                        required
                        value={resetEmail}
                        onChange={(e) => setResetEmail(e.target.value)}
                        placeholder="you@example.com"
                        className={inputClass}
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={isBusy}
                      className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                    >
                      {busyAction === 'forgot' && <Loader2 className="w-4 h-4 animate-spin" />}
                      {busyAction === 'forgot' ? 'Sending reset link…' : 'Send reset link'}
                    </button>
                  </form>
                </div>
              ) : (
                /* Main Sign In / Sign Up Tabs */
                <>
                  <div
                    role="tablist"
                    aria-label="Authentication mode"
                    className="grid grid-cols-2 gap-1 p-1 bg-[#EAE2D3] dark:bg-[#10100E] rounded-xl border border-[#DDD4C3] dark:border-[#2F2C27]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'signin'}
                      onClick={() => switchTab('signin')}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowRight') switchTab('signup');
                      }}
                      className={`py-2 text-[14px] font-semibold rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${
                        tab === 'signin'
                          ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                          : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                      }`}
                    >
                      Sign in
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={tab === 'signup'}
                      onClick={() => switchTab('signup')}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') switchTab('signin');
                      }}
                      className={`py-2 text-[14px] font-semibold rounded-lg transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] ${
                        tab === 'signup'
                          ? 'bg-[#292723] text-[#F5F0E6] dark:bg-[#FF6A00] dark:text-[#292723]'
                          : 'text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6]'
                      }`}
                    >
                      Sign up
                    </button>
                  </div>

                  {pendingLinkEmail && (
                    <div
                      role="status"
                      className="px-3.5 py-2.5 text-[13px] bg-[#FFF4EB] dark:bg-[#2B1B10] border border-[#FF6A00]/60 rounded-xl space-y-1"
                    >
                      <p className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                        Link Google to {pendingLinkEmail}
                      </p>
                      <p className="text-[#665F54] dark:text-[#A9A193] leading-relaxed">
                        Sign in with your password below to automatically link Google to your existing Gradly account without creating a duplicate.
                      </p>
                      <button
                        type="button"
                        onClick={onClearPendingLink}
                        className="text-[12px] font-medium text-[#FF6A00] hover:underline"
                      >
                        Cancel linking
                      </button>
                    </div>
                  )}

                  {displayedError && (
                    <div
                      role="alert"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#991B1B] dark:text-[#FCA5A5] bg-[#FEF2F2] dark:bg-[#2A1515] border border-[#FECACA] dark:border-[#7F1D1D] rounded-xl leading-relaxed"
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
                              Switch to Sign in →
                            </button>
                          )}
                      </div>
                    </div>
                  )}

                  {notice && (
                    <div
                      role="status"
                      className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] text-[#166534] dark:text-[#86EFAC] bg-[#F0FDF4] dark:bg-[#112418] border border-[#BBF7D0] dark:border-[#166534] rounded-xl leading-relaxed"
                    >
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold">{notice.title}</p>
                        <p className="mt-0.5 opacity-90">{notice.detail}</p>
                      </div>
                    </div>
                  )}

                  {tab === 'signin' ? (
                    <form onSubmit={handleSignInSubmit} className="space-y-4" noValidate>
                      <div>
                        <label
                          htmlFor="auth-signin-email"
                          className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                        >
                          Email
                        </label>
                        <input
                          id="auth-signin-email"
                          type="email"
                          autoComplete="email"
                          required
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
                            className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6]"
                          >
                            Password
                          </label>
                          <button
                            type="button"
                            onClick={openForgotMode}
                            disabled={isBusy}
                            className="text-[12px] font-medium text-[#FF6A00] hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] rounded"
                          >
                            Forgot password?
                          </button>
                        </div>
                        <div className="relative">
                          <input
                            id="auth-signin-password"
                            type={showSignInPass ? 'text' : 'password'}
                            autoComplete="current-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="Enter your password"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSignInPass((v) => !v)}
                            aria-label={showSignInPass ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                          >
                            {showSignInPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                      </div>

                      <label className="inline-flex items-center gap-2.5 cursor-pointer select-none text-[13px] text-[#665F54] dark:text-[#A9A193]">
                        <input
                          type="checkbox"
                          checked={rememberMe}
                          onChange={(e) => setRememberMe(e.target.checked)}
                          className="w-4 h-4 rounded accent-[#FF6A00] border-[#DDD4C3] dark:border-[#2F2C27]"
                        />
                        <span>Stay signed in on this device</span>
                      </label>

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                      >
                        {busyAction === 'signin' && <Loader2 className="w-4 h-4 animate-spin" />}
                        {busyAction === 'signin' ? 'Signing in…' : 'Sign in'}
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleSignUpSubmit} className="space-y-3.5" noValidate>
                      <div>
                        <label
                          htmlFor="auth-signup-name"
                          className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                        >
                          Full name
                        </label>
                        <input
                          id="auth-signup-name"
                          type="text"
                          autoComplete="name"
                          required
                          maxLength={100}
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Your full name"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-signup-email"
                          className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                        >
                          Email
                        </label>
                        <input
                          id="auth-signup-email"
                          type="email"
                          autoComplete="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="you@example.com"
                          className={inputClass}
                        />
                      </div>

                      <div>
                        <label
                          htmlFor="auth-signup-password"
                          className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                        >
                          Password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-signup-password"
                            type={showSignUpPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            value={password}
                            onChange={(e) => setPassword(e.target.value)}
                            placeholder="At least 6 characters"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowSignUpPass((v) => !v)}
                            aria-label={showSignUpPass ? 'Hide password' : 'Show password'}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                          >
                            {showSignUpPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>

                        {password.length > 0 && (
                          <div className="mt-2 space-y-1">
                            <div className="grid grid-cols-4 gap-1" aria-hidden="true">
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
                            <p className="text-[12px] text-[#665F54] dark:text-[#A9A193]">
                              <span className="font-semibold text-[#292723] dark:text-[#F5F0E6]">
                                {strength.label}:
                              </span>{' '}
                              {strength.hint}
                            </p>
                          </div>
                        )}
                      </div>

                      <div>
                        <label
                          htmlFor="auth-signup-confirm"
                          className="block text-[13px] font-medium text-[#292723] dark:text-[#F5F0E6] mb-1.5"
                        >
                          Confirm password
                        </label>
                        <div className="relative">
                          <input
                            id="auth-signup-confirm"
                            type={showConfirmPass ? 'text' : 'password'}
                            autoComplete="new-password"
                            required
                            value={confirmPassword}
                            onChange={(e) => setConfirmPassword(e.target.value)}
                            placeholder="Re-enter your password"
                            className={`${inputClass} pr-10`}
                          />
                          <button
                            type="button"
                            onClick={() => setShowConfirmPass((v) => !v)}
                            aria-label={
                              showConfirmPass ? 'Hide confirm password' : 'Show confirm password'
                            }
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#665F54] dark:text-[#A9A193] hover:text-[#292723] dark:hover:text-[#F5F0E6] rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                          >
                            {showConfirmPass ? (
                              <EyeOff className="w-4 h-4" />
                            ) : (
                              <Eye className="w-4 h-4" />
                            )}
                          </button>
                        </div>
                        {confirmPassword.length > 0 && confirmPassword !== password && (
                          <p className="mt-1 text-[12px] text-[#DC2626] dark:text-[#FCA5A5]">
                            Passwords do not match yet.
                          </p>
                        )}
                      </div>

                      <button
                        type="submit"
                        disabled={isBusy}
                        className="w-full inline-flex items-center justify-center gap-2 px-5 py-2.5 text-[15px] font-semibold text-[#292723] bg-[#FF6A00] hover:bg-[#e55f00] rounded-xl transition-colors disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                      >
                        {busyAction === 'signup' && <Loader2 className="w-4 h-4 animate-spin" />}
                        {busyAction === 'signup' ? 'Creating account…' : 'Create account'}
                      </button>
                    </form>
                  )}

                  <div className="relative flex items-center py-0.5">
                    <div className="flex-grow border-t border-[#DDD4C3] dark:border-[#2F2C27]" />
                    <span className="px-3 text-[12px] font-medium uppercase tracking-wider text-[#8E8577] dark:text-[#787166]">
                      or
                    </span>
                    <div className="flex-grow border-t border-[#DDD4C3] dark:border-[#2F2C27]" />
                  </div>

                  <button
                    type="button"
                    onClick={handleGoogleClick}
                    disabled={isBusy}
                    className="w-full inline-flex items-center justify-center gap-2.5 px-5 py-2.5 text-[14px] font-semibold text-[#F5F0E6] dark:text-[#292723] bg-[#292723] dark:bg-[#F5F0E6] hover:bg-[#3A3732] dark:hover:bg-[#EAE2D3] rounded-xl transition-colors disabled:opacity-60 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00]"
                  >
                    {busyAction === 'google' ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <GoogleIcon />
                    )}
                    {busyAction === 'google' ? 'Opening Google Sign-In…' : 'Continue with Google'}
                  </button>

                  <div className="pt-2 border-t border-[#DDD4C3]/70 dark:border-[#2F2C27] flex items-center gap-2 text-[12px] text-[#665F54] dark:text-[#A9A193]">
                    <ShieldCheck className="w-4 h-4 text-[#FF6A00] shrink-0" />
                    <span>Owner-isolated cloud database · Google & Email stay linked to one account</span>
                  </div>
                </>
              )}
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
