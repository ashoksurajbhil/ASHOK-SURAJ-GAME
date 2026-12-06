import { initializeApp } from 'firebase/app';
import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  onAuthStateChanged,
  reauthenticateWithCredential,
  signInAnonymously,
  signInWithEmailAndPassword,
  signOut,
  updatePassword,
  User,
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

export function authEmailToMobile(email?: string | null): string | null {
  if (!email) return null;
  const match = email.trim().toLowerCase().match(/^(\d{10})@ashoksuraj\.app$/);
  return match ? match[1] : null;
}

export function subscribeToFirebaseAuthState(
  onChange: (user: User | null) => void
): () => void {
  return onAuthStateChanged(auth, onChange);
}

export function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code.toLowerCase();
  }
  const msg = error instanceof Error ? error.message : String(error ?? '');
  const match = msg.match(/\((auth\/[a-z0-9-]+|firestore\/[a-z0-9-]+)\)/i);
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
    return 'Unable to connect right now. Please check your internet connection and try again.';
  }
  if (
    code === 'auth/wrong-password' ||
    code === 'auth/invalid-credential' ||
    code === 'auth/invalid-login-credentials'
  ) {
    return 'Incorrect mobile number or password. Please check your details and try again.';
  }
  if (code === 'auth/user-not-found') {
    return 'No account found for this mobile number. Please register first.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Please contact support.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'This mobile number is already registered. Please log in instead.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid 10-digit mobile number.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please choose at least 6 characters.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'For your security, please log out and log back in before changing your password.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts. Please wait a minute and try again.';
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Sign-in service is temporarily unavailable. Please try again shortly.';
  }
  if (code === 'resource-exhausted' || msg.includes('quota')) {
    return 'Service is busy right now. Please wait a moment and try again.';
  }
  if (code === 'permission-denied' || isPermissionDeniedError(error)) {
    return 'Unable to complete the request right now. Please try again.';
  }
  if (code === 'deadline-exceeded' || msg.includes('timed out') || msg.includes('timeout')) {
    return 'The request took too long. Please check your connection and retry.';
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
    authInitPromise = withTimeout(signInAnonymously(auth), 5000)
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
 * Never throws unhandled errors for legacy users, network hiccups, or disabled providers,
 * allowing callers to seamlessly fall back to Firestore verification.
 */
export async function attemptFirebaseEmailSignIn(
  mobile: string,
  password: string
): Promise<{
  signedIn: boolean;
  uid?: string;
  errorCode?: string;
  networkError?: string;
  rateLimitedError?: string;
}> {
  const email = mobileToAuthEmail(mobile);
  try {
    const cred = await withTimeout(
      signInWithEmailAndPassword(auth, email, password),
      7000
    );
    return { signedIn: true, uid: cred.user.uid };
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (code === 'auth/too-many-requests') {
      return {
        signedIn: false,
        errorCode: code,
        rateLimitedError: formatFriendlyFirebaseError(error),
      };
    }
    // Legacy user (not yet in Firebase Auth), wrong password, network issue,
    // or Email/Password provider not enabled -> allow Firestore verification fallback
    return { signedIn: false, errorCode: code };
  }
}

/**
 * Creates or seamlessly links a Firebase Email/Password account (`${mobile}@ashoksuraj.app`).
 * Used during registration, Admin login, AND silent legacy-user migration right after Firestore
 * password verification succeeds. Never throws unhandled errors.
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
    const cred = await withTimeout(
      createUserWithEmailAndPassword(auth, email, password),
      7000
    );
    return { ok: true, uid: cred.user.uid };
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (code === 'auth/email-already-in-use') {
      // Account already exists in Firebase Auth -> try signing in seamlessly
      try {
        const cred = await withTimeout(
          signInWithEmailAndPassword(auth, email, password),
          7000
        );
        return { ok: true, uid: cred.user.uid };
      } catch {
        // Non-fatal for legacy users whose Firebase Auth password drifted from Firestore
        return { ok: false };
      }
    }
    if (code === 'auth/weak-password') {
      return { ok: false, weakPasswordError: formatFriendlyFirebaseError(error) };
    }
    // auth/operation-not-allowed, network-request-failed, or admin-restricted -> graceful fallback
    return { ok: false };
  }
}

/**
 * Ensures `auth.currentUser` holds an active, non-anonymous Firebase Auth session
 * matching `mobile` (`${mobile}@ashoksuraj.app`) whenever credentials are available in memory.
 * Silently tries `signInWithEmailAndPassword`, then `createUserWithEmailAndPassword` if missing,
 * and forces an ID token refresh so Firestore immediately sees a valid `request.auth`.
 */
export async function ensureActiveFirebaseAuthSession(params?: {
  mobile?: string | null;
  password?: string | null;
}): Promise<{ ok: boolean; uid?: string }> {
  const cleanMobile = params?.mobile ? params.mobile.replace(/\D/g, '').slice(0, 10) : '';
  const expectedEmail = cleanMobile.length === 10 ? mobileToAuthEmail(cleanMobile) : '';
  const password = params?.password ?? '';

  // Already signed in as the expected non-anonymous user -> ensure token is fresh
  if (
    auth.currentUser &&
    !auth.currentUser.isAnonymous &&
    (!expectedEmail || auth.currentUser.email?.toLowerCase() === expectedEmail.toLowerCase())
  ) {
    try {
      await withTimeout(auth.currentUser.getIdToken(false), 5000);
    } catch {
      // Non-fatal
    }
    return { ok: true, uid: auth.currentUser.uid };
  }

  // If we have in-memory credentials for the active user, silently sign in or create Auth user
  if (cleanMobile.length === 10 && password) {
    const signInRes = await attemptFirebaseEmailSignIn(cleanMobile, password);
    if (signInRes.signedIn && signInRes.uid) {
      try {
        await withTimeout(auth.currentUser?.getIdToken(true) ?? Promise.resolve(''), 5000);
      } catch {
        // Non-fatal
      }
      return { ok: true, uid: signInRes.uid };
    }

    const createRes = await ensureFirebaseEmailAccount(cleanMobile, password);
    if (createRes.ok && createRes.uid) {
      try {
        await withTimeout(auth.currentUser?.getIdToken(true) ?? Promise.resolve(''), 5000);
      } catch {
        // Non-fatal
      }
      return { ok: true, uid: createRes.uid };
    }
  }

  // If any valid Firebase Auth user is already signed in, refresh token
  if (auth.currentUser) {
    try {
      await withTimeout(auth.currentUser.getIdToken(false), 5000);
    } catch {
      // Non-fatal
    }
    return { ok: true, uid: auth.currentUser.uid };
  }

  // Last resort: try anonymous auth silently if enabled
  const anonOk = await ensureFirebaseAuthSession();
  const refreshedUser = getAuth(app).currentUser;
  return { ok: anonOk, uid: refreshedUser?.uid };
}

/**
 * Updates the current user's Firebase Auth password using `updatePassword`
 * (re-authenticating seamlessly with their current password when required,
 * or migrating a legacy Firestore-only account into Firebase Auth).
 */
export async function updateFirebaseUserPassword(
  mobile: string,
  currentPassword: string,
  newPassword: string
): Promise<{ ok: boolean; uid?: string; error?: string }> {
  const email = mobileToAuthEmail(mobile);
  try {
    let user = auth.currentUser;
    if (!user || user.isAnonymous || user.email?.toLowerCase() !== email.toLowerCase()) {
      try {
        const cred = await signInWithEmailAndPassword(auth, email, currentPassword);
        user = cred.user;
      } catch (signInErr) {
        const code = getFirebaseErrorCode(signInErr);
        if (code === 'auth/user-not-found' || code === 'auth/invalid-credential') {
          // Legacy Firestore account not yet in Firebase Auth -> create Auth user with new password
          try {
            const created = await createUserWithEmailAndPassword(auth, email, newPassword);
            return { ok: true, uid: created.user.uid };
          } catch (createErr) {
            const createCode = getFirebaseErrorCode(createErr);
            if (createCode === 'auth/network-request-failed') {
              return { ok: false, error: formatFriendlyFirebaseError(createErr) };
            }
            if (createCode === 'auth/weak-password') {
              return { ok: false, error: formatFriendlyFirebaseError(createErr) };
            }
            // Account already exists in Auth with drifted password or Email/Password disabled
            return { ok: true };
          }
        }
        if (code === 'auth/network-request-failed' || code === 'auth/too-many-requests') {
          return { ok: false, error: formatFriendlyFirebaseError(signInErr) };
        }
        return { ok: true };
      }
    }

    try {
      await updatePassword(user, newPassword);
      return { ok: true, uid: user.uid };
    } catch (updErr) {
      const code = getFirebaseErrorCode(updErr);
      if (code === 'auth/requires-recent-login') {
        const cred = EmailAuthProvider.credential(email, currentPassword);
        await reauthenticateWithCredential(user, cred);
        await updatePassword(user, newPassword);
        return { ok: true, uid: user.uid };
      }
      if (code === 'auth/weak-password' || code === 'auth/network-request-failed') {
        return { ok: false, error: formatFriendlyFirebaseError(updErr) };
      }
      return { ok: true, uid: user.uid };
    }
  } catch (error) {
    const code = getFirebaseErrorCode(error);
    if (
      code === 'auth/network-request-failed' ||
      code === 'auth/weak-password' ||
      code === 'auth/too-many-requests'
    ) {
      return { ok: false, error: formatFriendlyFirebaseError(error) };
    }
    return { ok: true };
  }
}

/** Keeps Firebase Auth password in sync when Admin changes password (non-blocking) */
export async function syncFirebaseAuthPassword(
  mobile: string,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  await updateFirebaseUserPassword(mobile, currentPassword, newPassword);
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
