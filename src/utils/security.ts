/**
 * Production security utilities for ASHOK SURAJ GAME:
 * - Native Web Crypto API SHA-256 password hashing (zero plaintext storage)
 * - Timing-safe hash comparison
 * - Persistent 5-attempt / 60-second login brute-force rate limiter
 */

export const SHA256_PREFIX = 'sha256:';

export const DEFAULT_ADMIN_MOBILE = '9571157445';
export const ADMIN_MOBILES: readonly string[] = ['9571157445'];

export function isConfiguredAdminMobile(mobile?: string | null): boolean {
  if (!mobile) return false;
  const clean = mobile.replace(/\D/g, '').slice(-10);
  return ADMIN_MOBILES.includes(clean);
}

// Pre-computed SHA-256 digests (no plaintext admin credentials in source bundle)
export const DEFAULT_ADMIN_PASSWORD_HASH =
  'sha256:caa36e8928d8390500ad68f18a2f70aa0cc00d5a5c5f0ae412467acc99b8f83d';
export const LEGACY_ADMIN_PASSWORD_HASH =
  'sha256:240be518fabd2724ddb6f04eeb1da5967448d7e831c08c8fa822809f74c720a9';

export function matchesConfiguredAdminPasswordHash(inputHash: string): boolean {
  return constantTimeEqual(inputHash, DEFAULT_ADMIN_PASSWORD_HASH);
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

// ============================================================================
// PERSISTENT DEVICE ID (ANTI-FRAUD & MULTI-ACCOUNT BONUS PROTECTION)
// ============================================================================
const DEVICE_ID_STORAGE_KEY = 'asg_device_id_v1';
const SAFE_DEVICE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;

export function sanitizeDeviceId(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  return SAFE_DEVICE_ID_RE.test(trimmed) ? trimmed : '';
}

function generateFreshDeviceId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `dev_${crypto.randomUUID().replace(/-/g, '')}`;
    }
    if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
      const bytes = new Uint8Array(16);
      crypto.getRandomValues(bytes);
      let hex = '';
      for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return `dev_${hex}`;
    }
  } catch {
    // Fallback below if Web Crypto is unavailable
  }
  return `dev_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
}

let inMemoryDeviceId = '';

/**
 * Generates and persists a unique `deviceId` in localStorage on first visit.
 * Falls back cleanly to an in-memory ID if storage is restricted.
 */
export function getOrCreateDeviceId(): string {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const stored = sanitizeDeviceId(window.localStorage.getItem(DEVICE_ID_STORAGE_KEY));
      if (stored) {
        inMemoryDeviceId = stored;
        return stored;
      }
      const created = generateFreshDeviceId();
      window.localStorage.setItem(DEVICE_ID_STORAGE_KEY, created);
      inMemoryDeviceId = created;
      return created;
    }
  } catch {
    // Ignore storage quota/privacy mode errors
  }
  if (!inMemoryDeviceId) {
    inMemoryDeviceId = generateFreshDeviceId();
  }
  return inMemoryDeviceId;
}

// ============================================================================
// SAFE QR IMAGE URL / BASE64 VALIDATION (BLOCKS XSS & SVG/SCRIPT SCHEMES)
// ============================================================================
const SAFE_RASTER_DATA_URI_RE =
  /^data:image\/(jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_QR_DATA_URI_LENGTH = 200_000;

export function sanitizeSafeQrImageUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Allow compressed raster data URIs (JPEG/PNG/WebP only — never SVG or HTML)
  if (trimmed.startsWith('data:')) {
    if (
      trimmed.length <= MAX_QR_DATA_URI_LENGTH &&
      SAFE_RASTER_DATA_URI_RE.test(trimmed)
    ) {
      return trimmed;
    }
    return '';
  }

  // Allow safe root-relative paths
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }

  // Allow only http(s) URLs
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '';
}

// ============================================================================
// SAFE CUSTOMER SUPPORT CONTACT URL SANITIZERS (WHATSAPP & TELEGRAM)
// ============================================================================
export function sanitizeSupportWhatsapp(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Allow direct wa.me / api.whatsapp.com HTTPS links or clean numeric phone numbers
  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        (parsed.hostname === 'wa.me' ||
          parsed.hostname.endsWith('.whatsapp.com') ||
          parsed.hostname === 'whatsapp.com')
      ) {
        return parsed.toString();
      }
    } catch {
      return '';
    }
    return '';
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 15) return '';
  return digits;
}

export function buildWhatsAppSupportUrl(
  rawWhatsapp?: string | null,
  prefillMessage?: string
): string {
  const sanitized = sanitizeSupportWhatsapp(rawWhatsapp);
  if (!sanitized) return '';
  if (/^https?:\/\//i.test(sanitized)) {
    return sanitized;
  }
  const fullDigits = sanitized.length === 10 ? `91${sanitized}` : sanitized;
  const base = `https://wa.me/${fullDigits}`;
  if (prefillMessage && prefillMessage.trim()) {
    return `${base}?text=${encodeURIComponent(prefillMessage.trim())}`;
  }
  return base;
}

export function sanitizeSupportTelegramUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';

  // Support `@username` shorthand
  if (trimmed.startsWith('@')) {
    const handle = trimmed.slice(1).trim();
    if (/^[a-zA-Z0-9_]{3,64}$/.test(handle)) {
      return `https://t.me/${handle}`;
    }
    return '';
  }

  // Support `t.me/...` without scheme
  const candidate = /^(t\.me|telegram\.me|telegram\.dog)\//i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed;

  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Allow plain Telegram handle without @ if alphanumeric/underscore
    if (/^[a-zA-Z0-9_]{4,64}$/.test(trimmed)) {
      return `https://t.me/${trimmed}`;
    }
  }
  return '';
}

export function sanitizeWebsiteUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (
      (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
      parsed.hostname.includes('.')
    ) {
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    // Invalid URL
  }
  return '';
}



