import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  maskDocumentNumber,
  maskPlateForAudit,
  type ColombianDocumentType,
} from '../src/utils/vehicleLookupLogic.ts';

// Ephemeral fallback key in memory only (never hardcoded, never written to disk)
const EPHEMERAL_ENCRYPTION_KEY = crypto.randomBytes(32);
const EPHEMERAL_HMAC_SALT = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const raw = (process.env.VEHICLE_DATA_ENCRYPTION_KEY ?? '').trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(raw, 'utf8').digest();
  }
  return EPHEMERAL_ENCRYPTION_KEY;
}

function getHmacSalt(): Buffer {
  const raw = (process.env.VEHICLE_DATA_HASH_SALT ?? process.env.VEHICLE_DATA_ENCRYPTION_KEY ?? '').trim();
  if (raw.length >= 16) {
    return crypto.createHash('sha256').update(`salt:${raw}`, 'utf8').digest();
  }
  return EPHEMERAL_HMAC_SALT;
}

/**
 * AES-256-GCM authenticated encryption for sensitive fields when temporarily protected in memory/store.
 */
export function encryptSensitiveValue(plaintext: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('base64url')}:${tag.toString('base64url')}:${encrypted.toString('base64url')}`;
}

export function decryptSensitiveValue(ciphertext: string): string | null {
  try {
    const parts = ciphertext.split(':');
    if (parts.length !== 4 || parts[0] !== 'v1') return null;
    const iv = Buffer.from(parts[1], 'base64url');
    const tag = Buffer.from(parts[2], 'base64url');
    const data = Buffer.from(parts[3], 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

/**
 * Salted HMAC-SHA256 digest for Ley 1581 document minimization (no raw cédula persisted).
 */
export function hashOwnerDocument(docType: ColombianDocumentType, normalizedNumber: string): string {
  return crypto
    .createHmac('sha256', getHmacSalt())
    .update(`${docType}:${normalizedNumber}`)
    .digest('hex')
    .slice(0, 32);
}

export function hashAuditActor(ownerId: string): string {
  return crypto.createHmac('sha256', getHmacSalt()).update(`actor:${ownerId}`).digest('hex').slice(0, 16);
}

// --- Anti-Enumeration & Anti-Mass-Query Rate Limiter ---
const LOOKUP_WINDOW_MS = 10 * 60_000; // 10 minutes
const MAX_LOOKUPS_PER_WINDOW = 15;
const lookupHits = new Map<string, { count: number; resetAt: number }>();

export function checkVehicleLookupRateLimit(
  callerKey: string,
  maxRequests = MAX_LOOKUPS_PER_WINDOW,
  windowMs = LOOKUP_WINDOW_MS
): { allowed: boolean; remaining: number; retryAfterSeconds: number } {
  const now = Date.now();
  if (lookupHits.size > 1000) {
    for (const [k, v] of lookupHits) {
      if (now > v.resetAt) lookupHits.delete(k);
    }
  }
  const existing = lookupHits.get(callerKey);
  if (!existing || now > existing.resetAt) {
    lookupHits.set(callerKey, { count: 1, resetAt: now + windowMs });
    return { allowed: true, remaining: maxRequests - 1, retryAfterSeconds: 0 };
  }
  if (existing.count >= maxRequests) {
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  }
  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, maxRequests - existing.count),
    retryAfterSeconds: 0,
  };
}

export function resetVehicleLookupRateLimitsForTests(): void {
  lookupHits.clear();
}

// --- Cryptographic Firebase ID Token Verification (Google Public x509 Certs, Zero Admin SDK IAM) ---
interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
}
let googleCertCache: CertCache | null = null;
let cachedFirebaseProjectId: string | null = null;

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId !== null) return cachedFirebaseProjectId;
  try {
    const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { projectId?: string };
      if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
        cachedFirebaseProjectId = parsed.projectId.trim();
        return cachedFirebaseProjectId;
      }
    }
  } catch {
    // Fallback to env var
  }
  cachedFirebaseProjectId = (process.env.FIREBASE_PROJECT_ID ?? '').trim();
  return cachedFirebaseProjectId;
}

async function fetchGoogleFirebaseCerts(): Promise<Record<string, string>> {
  if (googleCertCache && Date.now() < googleCertCache.expiresAt) {
    return googleCertCache.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com',
    { signal: AbortSignal.timeout(4500) }
  );
  if (!resp.ok) {
    throw new Error('Unable to load Firebase public certificates');
  }
  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') ?? '';
  const maxAgeMatch = /max-age=(\d+)/i.exec(cacheControl);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;
  googleCertCache = { certs, expiresAt: Date.now() + ttlMs };
  return certs;
}

export interface VerifiedCallerIdentity {
  ownerId: string;
  authMethod: 'firebase_jwt' | 'device_session';
  emailVerified: boolean;
}

export async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  emailVerified: boolean;
} | null> {
  try {
    const projectId = getFirebaseProjectId();
    if (!projectId) return null;

    const parts = idToken.split('.');
    if (parts.length !== 3) return null;

    const header = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email_verified?: boolean;
    };

    if (header.alg !== 'RS256' || !header.kid) return null;
    if (payload.aud !== projectId) return null;
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
    if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) return null;

    const nowSec = Math.floor(Date.now() / 1000);
    if (!payload.exp || payload.exp <= nowSec) return null;
    if (!payload.iat || payload.iat > nowSec + 300) return null;

    const certs = await fetchGoogleFirebaseCerts();
    const certPem = certs[header.kid];
    if (!certPem) return null;

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = Buffer.from(parts[2], 'base64url');
    const validSig = verifier.verify(certPem, signature);
    if (!validSig) return null;

    return {
      uid: payload.sub,
      emailVerified: Boolean(payload.email_verified),
    };
  } catch {
    return null;
  }
}

const SESSION_ID_PATTERN = /^[a-zA-Z0-9_-]{16,64}$/;

/**
 * Resolves strict caller ownership for /api/vehicles/* endpoints.
 * Prefers cryptographically verified Firebase Auth Bearer tokens; falls back cleanly to a
 * per-browser high-entropy session header (`X-NML-Session-Id`) so users in preview can query
 * and manage only their own vehicles without cross-tenant data leakage.
 */
export async function resolveCallerIdentity(
  req: express.Request
): Promise<VerifiedCallerIdentity | null> {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length >= 32) {
      const verified = await verifyFirebaseIdToken(token);
      if (verified) {
        return {
          ownerId: `fb_${verified.uid}`,
          authMethod: 'firebase_jwt',
          emailVerified: verified.emailVerified,
        };
      }
      // Explicitly fail closed when an invalid Bearer token is sent
      return null;
    }
  }

  const sessionHeader = req.headers['x-nml-session-id'];
  if (typeof sessionHeader === 'string' && SESSION_ID_PATTERN.test(sessionHeader.trim())) {
    return {
      ownerId: `sess_${sessionHeader.trim()}`,
      authMethod: 'device_session',
      emailVerified: false,
    };
  }

  return null;
}

// --- Sanitized Ley 1581 Audit Trail (Zero Raw Document Numbers) ---
export interface SanitizedAuditEntry {
  auditId: string;
  timestamp: string;
  actorHash: string;
  action:
    | 'vehicle_lookup'
    | 'vehicle_refresh'
    | 'verified_data_sync'
    | 'vehicle_delete'
    | 'privacy_purge'
    | 'monitoring_cycle';
  maskedPlate: string;
  maskedOwnerDoc: string | null;
  sourcesQueried: string[];
  outcome: 'ok' | 'partial' | 'denied' | 'rate_limited';
  retentionExpiresAt: string;
}

export function createSanitizedAuditEntry(input: {
  ownerId: string;
  action: SanitizedAuditEntry['action'];
  plate?: string;
  docType?: ColombianDocumentType;
  rawDocNumber?: string;
  maskedOwnerDoc?: string | null;
  sourcesQueried: string[];
  outcome: SanitizedAuditEntry['outcome'];
  retentionDays?: number;
}): SanitizedAuditEntry {
  const now = new Date();
  const retentionDays = input.retentionDays ?? 90;
  const expiresAt = new Date(now.getTime() + retentionDays * 86_400_000).toISOString();
  const safeMaskedDoc =
    input.maskedOwnerDoc ??
    (input.docType && input.rawDocNumber
      ? maskDocumentNumber(input.docType, input.rawDocNumber)
      : null);

  return {
    auditId: `aud-${crypto.randomUUID().slice(0, 12)}`,
    timestamp: now.toISOString(),
    actorHash: hashAuditActor(input.ownerId),
    action: input.action,
    maskedPlate: input.plate ? maskPlateForAudit(input.plate) : 'N/A',
    maskedOwnerDoc: safeMaskedDoc,
    sourcesQueried: input.sourcesQueried.slice(0, 15),
    outcome: input.outcome,
    retentionExpiresAt: expiresAt,
  };
}
