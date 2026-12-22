import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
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
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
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
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(getUserFriendlyErrorMessage(error, 'Could not save changes. Please try again.'));
}

let connectionTested = false;

export async function testConnection(): Promise<{ ok: boolean; offline?: boolean }> {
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
