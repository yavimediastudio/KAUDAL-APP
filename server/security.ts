import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const AUTH_CACHE_TTL_MS = 60_000;
const AUTH_CACHE_MAX_ENTRIES = 300;

export interface VerifiedFirebaseUser {
  uid: string;
  email?: string;
  emailVerified?: boolean;
}

export interface AuthenticatedRequest extends Request {
  verifiedUser?: VerifiedFirebaseUser;
}

interface VerifiedUserCacheEntry {
  user: VerifiedFirebaseUser;
  expiresAt: number;
}

const verifiedTokenCache = new Map<string, VerifiedUserCacheEntry>();
let cachedFirebaseApiKey: string | null = null;

function getFirebaseWebApiKey(): string | null {
  if (cachedFirebaseApiKey !== null) return cachedFirebaseApiKey;

  const envKey = (
    process.env.FIREBASE_API_KEY ??
    process.env.VITE_FIREBASE_API_KEY ??
    ''
  ).trim();
  if (envKey.length > 0) {
    cachedFirebaseApiKey = envKey;
    return cachedFirebaseApiKey;
  }

  const candidatePaths = [
    path.resolve(__dirname, '..', 'firebase-applet-config.json'),
    path.resolve(process.cwd(), 'firebase-applet-config.json'),
  ];

  for (const configPath of candidatePaths) {
    try {
      if (!fs.existsSync(configPath)) continue;
      const raw = JSON.parse(fs.readFileSync(configPath, 'utf-8')) as {
        apiKey?: unknown;
      };
      if (typeof raw.apiKey === 'string' && raw.apiKey.trim().length > 0) {
        cachedFirebaseApiKey = raw.apiKey.trim();
        return cachedFirebaseApiKey;
      }
    } catch {
      // Try next candidate path
    }
  }

  return null;
}

function pruneAuthCache(now: number): void {
  for (const [key, entry] of verifiedTokenCache.entries()) {
    if (entry.expiresAt <= now) {
      verifiedTokenCache.delete(key);
    }
  }
  if (verifiedTokenCache.size >= AUTH_CACHE_MAX_ENTRIES) {
    const oldestKey = verifiedTokenCache.keys().next().value;
    if (oldestKey) verifiedTokenCache.delete(oldestKey);
  }
}

export async function verifyFirebaseRequestUser(
  req: AuthenticatedRequest,
): Promise<VerifiedFirebaseUser | null> {
  if (req.verifiedUser?.uid) {
    return req.verifiedUser;
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return null;
  }
  const idToken = authHeader.slice(7).trim();
  if (idToken.length < 20 || idToken.length > 4096) {
    return null;
  }

  const tokenHash = crypto.createHash('sha256').update(idToken).digest('hex');
  const now = Date.now();
  const cached = verifiedTokenCache.get(tokenHash);
  if (cached && cached.expiresAt > now) {
    req.verifiedUser = cached.user;
    return cached.user;
  }

  const firebaseApiKey = getFirebaseWebApiKey();
  if (!firebaseApiKey) {
    return null;
  }

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: AbortSignal.timeout(5000),
      },
    );
    if (!res.ok) {
      return null;
    }
    const json = (await res.json()) as {
      users?: Array<{
        localId?: string;
        email?: string;
        emailVerified?: boolean;
        disabled?: boolean;
      }>;
    };
    const account = json.users?.[0];
    if (!account || typeof account.localId !== 'string' || !account.localId) {
      return null;
    }
    if (account.disabled === true) {
      return null;
    }

    const user: VerifiedFirebaseUser = {
      uid: account.localId,
      email: typeof account.email === 'string' ? account.email : undefined,
      emailVerified: Boolean(account.emailVerified),
    };

    pruneAuthCache(now);
    verifiedTokenCache.set(tokenHash, {
      user,
      expiresAt: now + AUTH_CACHE_TTL_MS,
    });
    req.verifiedUser = user;
    return user;
  } catch {
    return null;
  }
}

export function requireFirebaseAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  void verifyFirebaseRequestUser(req)
    .then((user) => {
      if (!user) {
        res.status(401).json({
          error: 'Tu sesión no es válida o expiró. Inicia sesión nuevamente.',
        });
        return;
      }
      next();
    })
    .catch(() => {
      res.status(401).json({
        error: 'No pudimos verificar tu sesión. Inicia sesión nuevamente.',
      });
    });
}

interface RateLimitBucket {
  timestamps: number[];
}

export interface RateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  keyFn?: (req: AuthenticatedRequest) => string;
  message?: string;
}

const MAX_BUCKETS = 2000;

export function getClientIp(req: Request): string {
  const forwarded = req.headers['x-forwarded-for'];
  if (typeof forwarded === 'string' && forwarded.trim().length > 0) {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.socket.remoteAddress || 'unknown';
}

export function createRateLimiter(options: RateLimiterOptions) {
  const buckets = new Map<string, RateLimitBucket>();
  const {
    windowMs,
    maxRequests,
    keyPrefix,
    keyFn,
    message = 'Has hecho demasiadas solicitudes seguidas. Espera unos segundos e intenta nuevamente.',
  } = options;

  let lastSweepAt = Date.now();

  const sweepStale = (now: number) => {
    if (now - lastSweepAt < windowMs && buckets.size < MAX_BUCKETS) return;
    lastSweepAt = now;
    const cutoff = now - windowMs;
    for (const [key, bucket] of buckets.entries()) {
      const recent = bucket.timestamps.filter((t) => t > cutoff);
      if (recent.length === 0) {
        buckets.delete(key);
      } else {
        bucket.timestamps = recent;
      }
    }
    if (buckets.size >= MAX_BUCKETS) {
      const firstKey = buckets.keys().next().value;
      if (firstKey) buckets.delete(firstKey);
    }
  };

  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    const now = Date.now();
    sweepStale(now);

    const identity = keyFn ? keyFn(req) : getClientIp(req);
    const bucketKey = `${keyPrefix}:${identity}`;
    const cutoff = now - windowMs;

    const existing = buckets.get(bucketKey);
    const recent = existing
      ? existing.timestamps.filter((t) => t > cutoff)
      : [];

    if (recent.length >= maxRequests) {
      const oldestActive = recent[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldestActive + windowMs - now) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(maxRequests));
      res.setHeader('X-RateLimit-Remaining', '0');
      res.status(429).json({
        error: message,
        retryAfterSeconds: retryAfterSec,
      });
      return;
    }

    recent.push(now);
    buckets.set(bucketKey, { timestamps: recent });
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader(
      'X-RateLimit-Remaining',
      String(Math.max(0, maxRequests - recent.length)),
    );
    next();
  };
}

export function applySecurityHeaders(
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader(
    'Permissions-Policy',
    'camera=(), geolocation=(), microphone=(self)',
  );
  next();
}

export function jsonBodyErrorHandler(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (!err || typeof err !== 'object') {
    next(err);
    return;
  }
  const errorObj = err as { status?: number; type?: string };
  if (errorObj.type === 'entity.too.large' || errorObj.status === 413) {
    res.status(413).json({
      error: 'El archivo o solicitud es demasiado grande. Intenta con un archivo más ligero.',
    });
    return;
  }
  if (errorObj.type === 'entity.parse.failed' || errorObj.status === 400) {
    res.status(400).json({
      error: 'Solicitud JSON inválida.',
    });
    return;
  }
  next(err);
}
