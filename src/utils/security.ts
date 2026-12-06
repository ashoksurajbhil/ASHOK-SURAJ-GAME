/**
 * Production security utilities for ASHOK SURAJ GAME:
 * - Native Web Crypto API SHA-256 password hashing (zero plaintext storage)
 * - Timing-safe hash comparison
 * - Persistent 5-attempt / 60-second login brute-force rate limiter
 */

export const SHA256_PREFIX = 'sha256:';

export const DEFAULT_ADMIN_MOBILE = '9571157545';
export const ADMIN_MOBILES: readonly string[] = ['9571157545', '9571157445'];

export function isConfiguredAdminMobile(mobile?: string | null): boolean {
  if (!mobile) return false;
  const clean = mobile.replace(/\D/g, '').slice(0, 10);
  return ADMIN_MOBILES.includes(clean);
}

// Pre-computed SHA-256 digests (no plaintext admin credentials in source bundle)
export const DEFAULT_ADMIN_PASSWORD_HASH =
  'sha256:caa36e8928d8390500ad68f18a2f70aa0cc00d5a5c5f0ae412467acc99b8f83d';
export const SECONDARY_ADMIN_PASSWORD_HASH =
  'sha256:0c1d2bcce6a0a95713e464c47fce130806dbfda7ed29adc8f32c1e419e7f4d34';
export const LEGACY_ADMIN_PASSWORD_HASH =
  'sha256:240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';

export function matchesConfiguredAdminPasswordHash(inputHash: string): boolean {
  return (
    constantTimeEqual(inputHash, DEFAULT_ADMIN_PASSWORD_HASH) ||
    constantTimeEqual(inputHash, SECONDARY_ADMIN_PASSWORD_HASH)
  );
}

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 60_000; // 60 seconds
const RATE_LIMIT_STORAGE_KEY = 'asg_login_ratelimit_v1';

export function isSha256Hash(value: string): boolean {
  return /^sha256:[0-9a-f]{64}$/.test(value);
}

/**
 * Hashes a password with the browser's native Web Crypto API (SHA-256).
 */
export async function hashPasswordSHA256(plainPassword: string): Promise<string> {
  const data = new TextEncoder().encode(plainPassword);
  const digestBuffer = await crypto.subtle.digest('SHA-256', data);
  const bytes = new Uint8Array(digestBuffer);
  let hex = '';
  for (let i = 0; i < bytes.length; i++) {
    hex += bytes[i].toString(16).padStart(2, '0');
  }
  return `${SHA256_PREFIX}${hex}`;
}

/**
 * Constant-time string comparison for cryptographic digests.
 */
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export interface LoginRateLimitState {
  attempts: number;
  lockedUntil: number;
  remainingSeconds: number;
}

function readStoredRateLimit(): { attempts: number; lockedUntil: number } {
  try {
    const raw = localStorage.getItem(RATE_LIMIT_STORAGE_KEY);
    if (!raw) return { attempts: 0, lockedUntil: 0 };
    const parsed = JSON.parse(raw) as { attempts?: unknown; lockedUntil?: unknown };
    const attempts =
      typeof parsed.attempts === 'number' && Number.isFinite(parsed.attempts)
        ? Math.max(0, Math.floor(parsed.attempts))
        : 0;
    const lockedUntil =
      typeof parsed.lockedUntil === 'number' && Number.isFinite(parsed.lockedUntil)
        ? Math.max(0, parsed.lockedUntil)
        : 0;
    return { attempts, lockedUntil };
  } catch {
    return { attempts: 0, lockedUntil: 0 };
  }
}

function saveStoredRateLimit(attempts: number, lockedUntil: number): void {
  try {
    localStorage.setItem(
      RATE_LIMIT_STORAGE_KEY,
      JSON.stringify({ attempts, lockedUntil })
    );
  } catch {
    // Ignore storage errors
  }
}

export function getLoginRateLimitState(nowMs = Date.now()): LoginRateLimitState {
  const { attempts, lockedUntil } = readStoredRateLimit();
  if (lockedUntil > nowMs) {
    const remainingSeconds = Math.ceil((lockedUntil - nowMs) / 1000);
    return { attempts, lockedUntil, remainingSeconds };
  }
  // Lockout expired — reset attempts cleanly
  if (lockedUntil > 0 && lockedUntil <= nowMs) {
    saveStoredRateLimit(0, 0);
    return { attempts: 0, lockedUntil: 0, remainingSeconds: 0 };
  }
  return { attempts, lockedUntil: 0, remainingSeconds: 0 };
}

export function recordFailedLoginAttempt(nowMs = Date.now()): LoginRateLimitState {
  const current = getLoginRateLimitState(nowMs);
  if (current.remainingSeconds > 0) return current;

  const nextAttempts = current.attempts + 1;
  if (nextAttempts >= MAX_LOGIN_ATTEMPTS) {
    const lockedUntil = nowMs + LOCKOUT_DURATION_MS;
    saveStoredRateLimit(nextAttempts, lockedUntil);
    return {
      attempts: nextAttempts,
      lockedUntil,
      remainingSeconds: Math.ceil(LOCKOUT_DURATION_MS / 1000),
    };
  }

  saveStoredRateLimit(nextAttempts, 0);
  return { attempts: nextAttempts, lockedUntil: 0, remainingSeconds: 0 };
}

export function resetLoginRateLimit(): void {
  saveStoredRateLimit(0, 0);
}
