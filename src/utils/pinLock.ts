export type PinAutoLockMinutes = 0 | 1 | 5 | 15;

export interface StoredPinConfig {
  hash: string;
  salt: string;
  autoLockMinutes: PinAutoLockMinutes;
  updatedAt: number;
}

const PIN_KEY_PREFIX = 'caudal_pin_lock_v1_';

function storageKey(userId: string): string {
  return `${PIN_KEY_PREFIX}${userId}`;
}

async function hashPinWithSalt(pin: string, salt: string): Promise<string> {
  const input = `${salt}:${pin}:caudal-pin-v1`;
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const data = new TextEncoder().encode(input);
    const digest = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Safe deterministic fallback if subtle crypto is unavailable in an insecure context
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `fnv-${(h >>> 0).toString(16)}`;
}

function generateSalt(): string {
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint8Array(12);
    crypto.getRandomValues(arr);
    return Array.from(arr)
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function getPinConfig(userId: string): StoredPinConfig | null {
  if (typeof window === 'undefined' || !userId) return null;
  try {
    const raw = window.localStorage.getItem(storageKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredPinConfig>;
    if (!parsed.hash || !parsed.salt) return null;
    const mins = parsed.autoLockMinutes;
    const autoLockMinutes: PinAutoLockMinutes =
      mins === 0 || mins === 1 || mins === 5 || mins === 15 ? mins : 5;
    return {
      hash: parsed.hash,
      salt: parsed.salt,
      autoLockMinutes,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function hasPinEnabled(userId: string): boolean {
  return getPinConfig(userId) !== null;
}

export async function savePinCode(
  userId: string,
  pin: string,
  autoLockMinutes: PinAutoLockMinutes = 5,
): Promise<void> {
  if (!/^\d{4}$/.test(pin)) {
    throw new Error('El PIN debe tener exactamente 4 dígitos numéricos.');
  }
  const salt = generateSalt();
  const hash = await hashPinWithSalt(pin, salt);
  const config: StoredPinConfig = {
    hash,
    salt,
    autoLockMinutes,
    updatedAt: Date.now(),
  };
  window.localStorage.setItem(storageKey(userId), JSON.stringify(config));
}

export function updatePinAutoLockMinutes(
  userId: string,
  autoLockMinutes: PinAutoLockMinutes,
): void {
  const existing = getPinConfig(userId);
  if (!existing) return;
  const next: StoredPinConfig = {
    ...existing,
    autoLockMinutes,
    updatedAt: Date.now(),
  };
  window.localStorage.setItem(storageKey(userId), JSON.stringify(next));
}

export async function verifyPinCode(
  userId: string,
  pin: string,
): Promise<boolean> {
  if (!/^\d{4}$/.test(pin)) return false;
  const config = getPinConfig(userId);
  if (!config) return true;
  const candidate = await hashPinWithSalt(pin, config.salt);
  return candidate === config.hash;
}

export function clearPinCode(userId: string): void {
  if (typeof window === 'undefined' || !userId) return;
  try {
    window.localStorage.removeItem(storageKey(userId));
  } catch {
    // Ignore
  }
}
