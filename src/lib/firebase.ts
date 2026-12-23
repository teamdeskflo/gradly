import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import rawAppletConfig from '../../firebase-applet-config.json';

const BLOCKED_LEGACY_PROJECT_ID = 'gen-lang-client-0251191558';

const env = import.meta.env;
const envHasConfig = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);
const appletConfig = rawAppletConfig as {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  firestoreDatabaseId?: string;
};

const resolvedSource = envHasConfig
  ? {
      apiKey: env.VITE_FIREBASE_API_KEY,
      authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || `${env.VITE_FIREBASE_PROJECT_ID}.firebaseapp.com`,
      projectId: env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || `${env.VITE_FIREBASE_PROJECT_ID}.firebasestorage.app`,
      messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || '284316249736',
      appId: env.VITE_FIREBASE_APP_ID || '1:284316249736:web:8beb212a836ac1243b793d',
      firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID || 'ai-studio-ff4d8365-afe4-42cb-ac7d-7f41f01611ab',
    }
  : appletConfig;

export const firebaseConfigError: string | null =
  resolvedSource.projectId === BLOCKED_LEGACY_PROJECT_ID
    ? 'Gradly is blocked from connecting to the legacy Deskflo Firebase project (gen-lang-client-0251191558). Add your trygradly web app config via VITE_FIREBASE_* environment variables (or update firebase-applet-config.json) and redeploy.'
    : !resolvedSource.apiKey || !resolvedSource.projectId || !resolvedSource.appId
      ? 'Gradly Firebase configuration for project "trygradly" is incomplete. Set VITE_FIREBASE_API_KEY, VITE_FIREBASE_PROJECT_ID, and VITE_FIREBASE_APP_ID.'
      : null;

const firebaseConfig = firebaseConfigError
  ? {
      apiKey: 'unconfigured-trygradly-key',
      authDomain: 'trygradly.firebaseapp.com',
      projectId: 'trygradly',
      storageBucket: 'trygradly.firebasestorage.app',
      messagingSenderId: '284316249736',
      appId: '1:284316249736:web:8beb212a836ac1243b793d',
      firestoreDatabaseId: 'ai-studio-ff4d8365-afe4-42cb-ac7d-7f41f01611ab',
    }
  : resolvedSource;

const app = initializeApp(firebaseConfig);

export const db =
  firebaseConfig.firestoreDatabaseId && firebaseConfig.firestoreDatabaseId !== '(default)'
    ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
    : getFirestore(app);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function getUserFriendlyErrorMessage(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const rawFromObj =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  let message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  // Unwrap legacy JSON error envelopes without ever exposing internal auth metadata.
  if (message.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(message) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        message = parsed.error.trim();
      }
    } catch {
      // Keep original text handling below
    }
  }

  const lower = `${rawFromObj} ${message}`.toLowerCase();

  if (lower.includes('permission-denied') || lower.includes('missing or insufficient permissions')) {
    if (auth.currentUser && !auth.currentUser.emailVerified) {
      return 'Your email address is not verified yet. Please sign out and sign in again with a verified Google account.';
    }
    return 'You do not have permission to complete this action. Please refresh the page or sign in again and try once more.';
  }
  if (lower.includes('unauthenticated')) {
    return 'Your session expired. Please sign in again to continue.';
  }
  if (lower.includes('unavailable') || lower.includes('network') || lower.includes('offline')) {
    return 'Unable to reach Gradly right now. Check your internet connection and try again.';
  }
  if (lower.includes('resource-exhausted') || lower.includes('quota')) {
    return 'Too many changes were made at once. Please wait a moment and try again.';
  }
  if (lower.includes('deadline-exceeded') || lower.includes('timeout')) {
    return 'This request took too long. Please try again.';
  }
  if (lower.includes('not-found')) {
    return 'That item could not be found. It may have been removed in another tab.';
  }

  // Never leak raw JSON blobs, Firebase error prefixes, or user IDs into the UI.
  const cleaned = message
    .replace(/^FirebaseError:\s*/i, '')
    .replace(/\(auth\/[^)]+\)\.?/gi, '')
    .trim();

  if (!cleaned || cleaned.startsWith('{') || cleaned.includes('"authInfo"')) {
    return fallback;
  }

  return cleaned;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errCode = (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string')
    ? (error as { code: string }).code
    : '';
  const errInfo = {
    code: errCode,
    error: error instanceof Error ? error.message : String(error),
    operation: operationType,
    path,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
  };
  console.error('Firestore Error [Code:', errCode || 'unknown', '| Operation:', operationType, '| Path:', path || 'unknown', ']:', JSON.stringify(errInfo));
  throw new Error(getUserFriendlyErrorMessage(error, 'Could not save changes. Please try again.'));
}

let connectionTested = false;

export async function testConnection(): Promise<{ ok: boolean; offline?: boolean }> {
  if (firebaseConfigError) return { ok: false };
  if (connectionTested) return { ok: true };
  connectionTested = true;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message.toLowerCase().includes('offline')) {
      console.error('Firestore client is offline. Please verify Firebase configuration.');
      return { ok: false, offline: true };
    }
    // Permission denied on default-deny test doc confirms server reachability
    return { ok: true };
  }
}

export function getFirebaseProjectInfo() {
  return {
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    authDomain: firebaseConfig.authDomain,
  };
}

export interface PasswordStrengthResult {
  score: 0 | 1 | 2 | 3 | 4;
  label: 'Too short' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  hint: string;
  checks: {
    minLen: boolean;
    upperLower: boolean;
    number: boolean;
    symbol: boolean;
  };
}

export function getPasswordStrength(password: string): PasswordStrengthResult {
  const minLen = password.length >= 8;
  const upperLower = /[a-z]/.test(password) && /[A-Z]/.test(password);
  const number = /\d/.test(password);
  const symbol = /[^a-zA-Z0-9]/.test(password);

  if (password.length < 6) {
    return {
      score: 0,
      label: 'Too short',
      hint: 'Use at least 6 characters (8+ with mixed case, digits, and symbols recommended).',
      checks: { minLen, upperLower, number, symbol },
    };
  }

  let raw = 1;
  if (minLen) raw += 1;
  if (upperLower) raw += 1;
  if (number) raw += 0.5;
  if (symbol) raw += 0.5;
  const score = Math.min(4, Math.max(1, Math.round(raw))) as 1 | 2 | 3 | 4;

  const labels: Record<1 | 2 | 3 | 4, PasswordStrengthResult['label']> = {
    1: 'Weak',
    2: 'Fair',
    3: 'Good',
    4: 'Strong',
  };

  const missing: string[] = [];
  if (!minLen) missing.push('8+ characters');
  if (!upperLower) missing.push('upper & lowercase');
  if (!number) missing.push('a number');
  if (!symbol) missing.push('a symbol');

  const hint =
    missing.length === 0
      ? 'Strong password — meets all recommended strength checks.'
      : `Add ${missing.join(', ')} to strengthen your password.`;

  return {
    score,
    label: labels[score],
    hint,
    checks: { minLen, upperLower, number, symbol },
  };
}

export function extractFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }
  const msg = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const m = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return m ? m[1].toLowerCase() : '';
}

export function formatAuthError(
  error: unknown,
  fallback = 'Authentication could not be completed. Please try again.'
): string {
  const code = extractFirebaseErrorCode(error);
  const rawMsg = error instanceof Error ? error.message : typeof error === 'string' ? error : '';

  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Double-check your details, or use Continue with Google if you registered via Google.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Sign in with your password or continue with Google so your data stays in one account.';
    case 'auth/weak-password':
      return 'This password is too weak. Use at least 6 characters (8+ with uppercase, numbers, and symbols is recommended).';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'Google sign-in popup was closed before finishing. Click Continue with Google whenever you are ready.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again.';
    case 'auth/network-request-failed':
      return 'Network failure while contacting Gradly authentication. Check your connection and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts in a short time. Please wait a minute before trying again.';
    case 'auth/account-exists-with-different-credential':
      return 'An account with this email already exists under another sign-in method. Sign in with your existing method first so Gradly can link them safely.';
    case 'auth/credential-already-in-use':
      return 'That sign-in credential is already linked to another Gradly account.';
    case 'auth/provider-already-linked':
      return 'That sign-in method is already connected to your account.';
    case 'auth/requires-recent-login':
      return 'Please sign in again before changing or linking sign-in methods.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not yet enabled in Firebase Authentication (Console > Sign-in method). Enable Email/Password or use Continue with Google.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Contact support if this is unexpected.';
    default: {
      if (rawMsg.toLowerCase().includes('network')) {
        return 'Network failure while contacting Gradly authentication. Check your connection and try again.';
      }
      return getUserFriendlyErrorMessage(error, fallback);
    }
  }
}

