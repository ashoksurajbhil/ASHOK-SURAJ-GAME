import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  getAuth,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
} from 'firebase/auth';
import { getFirestore, doc, getDocFromServer } from 'firebase/firestore';

// User-provided Firebase configuration (wingo-pro-119c1)
const firebaseConfig = {
  apiKey: 'AIzaSyBHUN8WfGTvFeY3aR5CBn4LbTqH14oK2yc',
  authDomain: 'wingo-pro-119c1.firebaseapp.com',
  projectId: 'wingo-pro-119c1',
  storageBucket: 'wingo-pro-119c1.firebasestorage.app',
  messagingSenderId: '518485099760',
  appId: '1:518485099760:web:3d31a1445b5f0f8c9aae35',
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

export function mobileToAuthEmail(mobile: string): string {
  const clean = mobile.replace(/\D/g, '').slice(0, 10);
  return `${clean}@ashoksuraj.app`;
}

export function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\((auth\/[a-z0-9-]+)\)/i);
  return match ? match[1].toLowerCase() : '';
}

export function formatFriendlyFirebaseError(
  error: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  const code = getFirebaseErrorCode(error);
  const msg = (error instanceof Error ? error.message : String(error ?? '')).toLowerCase();

  if (
    code === 'auth/network-request-failed' ||
    code === 'unavailable' ||
    msg.includes('network') ||
    msg.includes('offline') ||
    msg.includes('failed to fetch')
  ) {
    return 'Network error: Please check your internet connection and try again.';
  }
  if (code === 'auth/wrong-password' || code === 'auth/invalid-credential') {
    return 'Incorrect mobile number or password. Please try again.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found for this mobile number. Please register first.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This mobile number is already registered. Please log in.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please use at least 6 characters.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (code === 'permission-denied' || isPermissionDeniedError(error)) {
    return 'Firestore permission denied. Please check your Firebase Security Rules.';
  }
  if (code === 'deadline-exceeded' || msg.includes('timed out') || msg.includes('timeout')) {
    return 'Request timed out. Please check your internet connection and retry.';
  }
  return fallback;
}

/**
 * Guarantees an async Firebase/network call settles within `timeoutMs` so
 * UI buttons and loading spinners can NEVER freeze indefinitely on poor mobile networks.
 */
export function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 12000,
  timeoutMessage = 'Request timed out. Please check your internet connection and retry.'
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, timeoutMs);
    promise
      .then((val) => {
        window.clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        window.clearTimeout(timer);
        reject(err);
      });
  });
}

let authInitPromise: Promise<boolean> | null = null;

/**
 * Establishes a Firebase Anonymous Auth session if no user is currently signed in
 * and Anonymous auth is enabled on the project. Silently no-ops if disabled.
 */
export function ensureFirebaseAuthSession(): Promise<boolean> {
  if (auth.currentUser) return Promise.resolve(true);
  if (!authInitPromise) {
    authInitPromise = signInAnonymously(auth)
      .then(() => true)
      .catch(() => false)
      .finally(() => {
        authInitPromise = null;
      });
  }
  return authInitPromise;
}

/**
 * Attempts Firebase Email/Password sign-in (`${mobile}@ashoksuraj.app`).
 * Never throws unhandled errors for legacy users or disabled providers.
 */
export async function attemptFirebaseEmailSignIn(
  mobile: string,
  password: string
): Promise<{
  signedIn: boolean;
  uid?: string;
  networkError?: string;
  rateLimitedError?: string;
}> {
  const email = mobileToAuthEmail(mobile);
  try {
    const cred = await signInWithEmailAndPassword(auth, email, password);
    return { signedIn: true, uid: cred.user.uid };
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (code === 'auth/network-request-failed') {
      return {
        signedIn: false,
        networkError: formatFriendlyFirebaseError(error),
      };
    }
    if (code === 'auth/too-many-requests') {
      return {
        signedIn: false,
        rateLimitedError: formatFriendlyFirebaseError(error),
      };
    }
    // Legacy user (not yet in Firebase Auth), password changed in Firestore,
    // or Email/Password provider not enabled yet -> allow Firestore verification flow
    return { signedIn: false };
  }
}

/**
 * Creates or seamlessly links a Firebase Email/Password account (`${mobile}@ashoksuraj.app`).
 * Used during registration AND silent legacy-user migration right after Firestore
 * password verification succeeds.
 */
export async function ensureFirebaseEmailAccount(
  mobile: string,
  password: string
): Promise<{
  ok: boolean;
  uid?: string;
  networkError?: string;
  weakPasswordError?: string;
}> {
  const email = mobileToAuthEmail(mobile);
  if (auth.currentUser?.email?.toLowerCase() === email.toLowerCase()) {
    return { ok: true, uid: auth.currentUser.uid };
  }

  try {
    const cred = await createUserWithEmailAndPassword(auth, email, password);
    return { ok: true, uid: cred.user.uid };
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (code === 'auth/email-already-in-use') {
      // Account already exists in Firebase Auth -> try signing in seamlessly
      try {
        const cred = await signInWithEmailAndPassword(auth, email, password);
        return { ok: true, uid: cred.user.uid };
      } catch {
        // Non-fatal for legacy users whose Firebase Auth password drifted from Firestore
        return { ok: false };
      }
    }
    if (code === 'auth/network-request-failed') {
      return { ok: false, networkError: formatFriendlyFirebaseError(error) };
    }
    if (code === 'auth/weak-password') {
      return { ok: false, weakPasswordError: formatFriendlyFirebaseError(error) };
    }
    // auth/operation-not-allowed or admin-restricted -> graceful fallback
    return { ok: false };
  }
}

/** Keeps Firebase Auth password in sync when Admin changes password (non-blocking) */
export async function syncFirebaseAuthPassword(newPassword: string): Promise<void> {
  try {
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      await updatePassword(auth.currentUser, newPassword);
    }
  } catch {
    // Non-fatal if requires-recent-login or provider disabled
  }
}

export async function signOutFirebaseAuth(): Promise<void> {
  try {
    if (auth.currentUser && !auth.currentUser.isAnonymous) {
      await signOut(auth);
    }
  } catch {
    // Non-fatal
  }
}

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
}

export function isPermissionDeniedError(error: unknown): boolean {
  const msg = error instanceof Error ? error.message : String(error);
  return (
    msg.toLowerCase().includes('permission') ||
    msg.includes('PERMISSION_DENIED') ||
    msg.includes('permission-denied')
  );
}

export function reportFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    operationType,
    path,
  };
  if (isPermissionDeniedError(error)) {
    console.warn('Firestore Permission Notice:', JSON.stringify(errInfo));
  } else {
    console.error('Firestore Error:', JSON.stringify(errInfo));
  }
  return errInfo;
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = reportFirestoreError(error, operationType, path);
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<{
  ok: boolean;
  reason?: 'offline' | 'permission-denied';
}> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { ok: false, reason: 'offline' };
  }
  try {
    await withTimeout(ensureFirebaseAuthSession(), 4000);
  } catch {
    // Continue to Firestore check
  }
  try {
    await withTimeout(
      getDocFromServer(doc(db, 'settings', 'global')),
      6000,
      'the client is offline'
    );
    return { ok: true };
  } catch (error) {
    const msg = (error instanceof Error ? error.message : String(error)).toLowerCase();
    if (
      msg.includes('the client is offline') ||
      msg.includes('offline') ||
      msg.includes('unavailable') ||
      msg.includes('timed out') ||
      msg.includes('network')
    ) {
      console.warn(
        'Firestore offline: Please check your Firebase configuration or internet connection.'
      );
      return { ok: false, reason: 'offline' };
    }
    if (isPermissionDeniedError(error)) {
      return { ok: false, reason: 'permission-denied' };
    }
    return { ok: true };
  }
}
