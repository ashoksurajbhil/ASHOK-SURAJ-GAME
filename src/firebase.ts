import { initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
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

let authInitPromise: Promise<boolean> | null = null;

/**
 * Attempts to establish a Firebase Anonymous Auth session if enabled on the
 * Firebase project. Silently no-ops if Anonymous sign-in is disabled so custom
 * mobile+password login still works when rules allow schema-validated access.
 */
export function ensureFirebaseAuthSession(): Promise<boolean> {
  if (auth.currentUser) return Promise.resolve(true);
  if (!authInitPromise) {
    authInitPromise = signInAnonymously(auth)
      .then(() => true)
      .catch(() => false);
  }
  return authInitPromise;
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
  reason?: string;
}> {
  await ensureFirebaseAuthSession();
  try {
    await getDocFromServer(doc(db, 'settings', 'global'));
    return { ok: true };
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.includes('the client is offline')) {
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
