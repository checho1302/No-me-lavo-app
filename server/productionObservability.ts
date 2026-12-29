import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type express from 'express';
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
  hashAuditActor,
} from './vehicleSecurity.ts';
import { maskPlateForAudit } from '../src/utils/vehicleLookupLogic.ts';

// ============================================================================
// 1. PRODUCTION PERFORMANCE MONITORING (LATENCY PERCENTILES, ERRORS & CACHE)
// ============================================================================

interface RouteMetricsBucket {
  requests: number;
  status2xx: number;
  status4xx: number;
  status5xx: number;
  latenciesMs: number[];
  maxLatencyMs: number;
  lastSeenAt: string;
}

interface ProviderMetricsBucket {
  calls: number;
  successes: number;
  failures: number;
  cacheHits: number;
  latenciesMs: number[];
  lastCallAt: string;
}

const MAX_LATENCY_SAMPLES = 200;

function computePercentile(samples: number[], p: number): number {
  if (samples.length === 0) return 0;
  const sorted = [...samples].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return Number(sorted[idx].toFixed(1));
}

function normalizeRouteBucket(method: string, rawPath: string): string {
  const clean = rawPath
    .split('?')[0]
    .replace(/\/TRP-OP-[A-Z0-9-]+/g, '/:transactionId')
    .replace(/\/TRP-\d{8}-[A-Z0-9]+/g, '/:reportNumber')
    .replace(/\/[a-f0-9]{24,}/gi, '/:id')
    .replace(/\/[0-9]{3,}/g, '/:id');
  return `${method.toUpperCase()} ${clean}`;
}

export class PerformanceMonitor {
  private readonly startedAtMs = Date.now();
  private readonly routes = new Map<string, RouteMetricsBucket>();
  private readonly providers = new Map<string, ProviderMetricsBucket>();
  private totalRequests = 0;
  private totalErrors5xx = 0;

  recordHttpRequest(method: string, routePath: string, statusCode: number, durationMs: number): void {
    this.totalRequests += 1;
    if (statusCode >= 500) this.totalErrors5xx += 1;

    const key = normalizeRouteBucket(method, routePath);
    let bucket = this.routes.get(key);
    if (!bucket) {
      if (this.routes.size >= 150) {
        const oldest = this.routes.keys().next().value;
        if (oldest) this.routes.delete(oldest);
      }
      bucket = {
        requests: 0,
        status2xx: 0,
        status4xx: 0,
        status5xx: 0,
        latenciesMs: [],
        maxLatencyMs: 0,
        lastSeenAt: new Date().toISOString(),
      };
      this.routes.set(key, bucket);
    }

    bucket.requests += 1;
    if (statusCode >= 200 && statusCode < 300) bucket.status2xx += 1;
    else if (statusCode >= 400 && statusCode < 500) bucket.status4xx += 1;
    else if (statusCode >= 500) bucket.status5xx += 1;

    const safeDuration = Number.isFinite(durationMs) && durationMs >= 0 ? durationMs : 0;
    bucket.latenciesMs.push(safeDuration);
    if (bucket.latenciesMs.length > MAX_LATENCY_SAMPLES) {
      bucket.latenciesMs.shift();
    }
    if (safeDuration > bucket.maxLatencyMs) {
      bucket.maxLatencyMs = Number(safeDuration.toFixed(1));
    }
    bucket.lastSeenAt = new Date().toISOString();
  }

  recordProviderCall(params: {
    provider: string;
    ok: boolean;
    durationMs: number;
    cacheHit?: boolean;
  }): void {
    const key = params.provider.trim().toLowerCase().slice(0, 40) || 'unknown';
    let bucket = this.providers.get(key);
    if (!bucket) {
      bucket = {
        calls: 0,
        successes: 0,
        failures: 0,
        cacheHits: 0,
        latenciesMs: [],
        lastCallAt: new Date().toISOString(),
      };
      this.providers.set(key, bucket);
    }
    bucket.calls += 1;
    if (params.ok) bucket.successes += 1;
    else bucket.failures += 1;
    if (params.cacheHit) bucket.cacheHits += 1;
    const safeDuration = Number.isFinite(params.durationMs) && params.durationMs >= 0 ? params.durationMs : 0;
    bucket.latenciesMs.push(safeDuration);
    if (bucket.latenciesMs.length > MAX_LATENCY_SAMPLES) {
      bucket.latenciesMs.shift();
    }
    bucket.lastCallAt = new Date().toISOString();
  }

  middleware(): express.RequestHandler {
    return (req, res, next) => {
      if (!req.path.startsWith('/api/')) {
        next();
        return;
      }
      const startNs = process.hrtime.bigint();
      res.on('finish', () => {
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        this.recordHttpRequest(req.method, req.path, res.statusCode, elapsedMs);
      });
      next();
    };
  }

  getSnapshot() {
    const mem = process.memoryUsage();
    const topRoutes = Array.from(this.routes.entries())
      .map(([route, b]) => ({
        route,
        requests: b.requests,
        status2xx: b.status2xx,
        status4xx: b.status4xx,
        status5xx: b.status5xx,
        p50Ms: computePercentile(b.latenciesMs, 50),
        p95Ms: computePercentile(b.latenciesMs, 95),
        maxMs: b.maxLatencyMs,
        lastSeenAt: b.lastSeenAt,
      }))
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 25);

    const providerStats = Array.from(this.providers.entries()).map(([provider, b]) => ({
      provider,
      calls: b.calls,
      successes: b.successes,
      failures: b.failures,
      cacheHits: b.cacheHits,
      cacheHitRatio: b.calls > 0 ? Number((b.cacheHits / b.calls).toFixed(3)) : 0,
      p50Ms: computePercentile(b.latenciesMs, 50),
      p95Ms: computePercentile(b.latenciesMs, 95),
      lastCallAt: b.lastCallAt,
    }));

    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
      totalApiRequests: this.totalRequests,
      totalServerErrors5xx: this.totalErrors5xx,
      errorRate5xx:
        this.totalRequests > 0
          ? Number((this.totalErrors5xx / this.totalRequests).toFixed(4))
          : 0,
      memoryMb: {
        rss: Number((mem.rss / 1_048_576).toFixed(1)),
        heapUsed: Number((mem.heapUsed / 1_048_576).toFixed(1)),
        heapTotal: Number((mem.heapTotal / 1_048_576).toFixed(1)),
      },
      routes: topRoutes,
      providers: providerStats,
    };
  }
}

// ============================================================================
// 2. BOUNDED ASYNC JOB QUEUE (PDF GENERATION & WEBP TRANSCODING)
// ============================================================================

export class AsyncJobQueue {
  private readonly maxConcurrency: number;
  private readonly maxQueueSize: number;
  private activeCount = 0;
  private completedCount = 0;
  private failedCount = 0;
  private readonly queue: Array<{
    run: () => Promise<unknown>;
    resolve: (v: unknown) => void;
    reject: (err: unknown) => void;
  }> = [];

  constructor(options?: { maxConcurrency?: number; maxQueueSize?: number }) {
    this.maxConcurrency = Math.max(1, options?.maxConcurrency ?? 3);
    this.maxQueueSize = Math.max(4, options?.maxQueueSize ?? 40);
  }

  enqueue<T>(task: () => Promise<T>): Promise<T> {
    if (this.queue.length >= this.maxQueueSize) {
      return Promise.reject(new Error('Cola de procesamiento temporalmente saturada. Intenta nuevamente en unos segundos.'));
    }

    return new Promise<T>((resolve, reject) => {
      this.queue.push({
        run: task as () => Promise<unknown>,
        resolve: resolve as (v: unknown) => void,
        reject,
      });
      this.drain();
    });
  }

  private drain(): void {
    while (this.activeCount < this.maxConcurrency && this.queue.length > 0) {
      const next = this.queue.shift();
      if (!next) break;
      this.activeCount += 1;
      Promise.resolve()
        .then(() => next.run())
        .then(
          (value) => {
            this.completedCount += 1;
            next.resolve(value);
          },
          (err) => {
            this.failedCount += 1;
            next.reject(err);
          }
        )
        .finally(() => {
          this.activeCount -= 1;
          this.drain();
        });
    }
  }

  getStats() {
    return {
      maxConcurrency: this.maxConcurrency,
      active: this.activeCount,
      queued: this.queue.length,
      completed: this.completedCount,
      failed: this.failedCount,
    };
  }
}

// ============================================================================
// 3. ENCRYPTED LEY 1581 CENTRALIZED PRODUCTION AUDIT TRAIL (ZERO RAW PII)
// ============================================================================

export type ProductionAuditAction =
  | 'auth_verified'
  | 'payment_order_created'
  | 'payment_webhook_received'
  | 'payment_verified'
  | 'payment_fulfilled'
  | 'payment_cancelled_or_refunded'
  | 'payment_reconciled'
  | 'pdf_generated'
  | 'pdf_accessed'
  | 'storage_upload'
  | 'storage_download'
  | 'storage_delete'
  | 'vehicle_query'
  | 'backup_exported'
  | 'privacy_purge'
  | 'access_denied';

export interface ProductionAuditRecord {
  auditId: string;
  timestamp: string;
  ownerScope: string; // hashed or UID scope for owner-only listing
  actorHash: string;
  action: ProductionAuditAction;
  resource: string;
  maskedPlate: string;
  outcome: 'ok' | 'partial' | 'denied' | 'failed' | 'duplicate';
  detail: string;
  retentionExpiresAt: string;
}

interface EncryptedAuditDiskPayload {
  version: 2;
  encrypted: string;
}

const DEFAULT_AUDIT_FILE = path.resolve(
  process.cwd(),
  '.troppa-data',
  'production-audit-log.enc.json'
);
const MAX_AUDIT_RECORDS = 1500;

function sanitizeDetailNoSecrets(raw: string): string {
  return String(raw ?? '')
    .replace(/(sk_(?:live|test)_[a-zA-Z0-9_-]+)/g, '[REDACTED_KEY]')
    .replace(/(Bearer\s+[a-zA-Z0-9._-]+)/gi, 'Bearer [REDACTED]')
    .replace(/\b\d{13,19}\b/g, '[REDACTED_PAN]')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, 220);
}

export class ProductionAuditTrail {
  private readonly filePath: string;
  private readonly persistToDisk: boolean;
  private records: ProductionAuditRecord[] = [];

  constructor(options?: { filePath?: string; persistToDisk?: boolean }) {
    this.filePath = path.resolve(options?.filePath ?? DEFAULT_AUDIT_FILE);
    this.persistToDisk = options?.persistToDisk ?? true;
    this.loadFromDisk();
  }

  private loadFromDisk(): void {
    if (!this.persistToDisk) return;
    try {
      const resolved = path.resolve(this.filePath);
      const dir = path.dirname(resolved);
      if (!resolved.startsWith(dir + path.sep) || !fs.existsSync(resolved)) return;
      const raw = JSON.parse(fs.readFileSync(resolved, 'utf8')) as Partial<EncryptedAuditDiskPayload>;
      if (raw?.version === 2 && typeof raw.encrypted === 'string') {
        const decrypted = decryptSensitiveValue(raw.encrypted);
        if (decrypted) {
          const parsed = JSON.parse(decrypted) as ProductionAuditRecord[];
          if (Array.isArray(parsed)) {
            const nowMs = Date.now();
            this.records = parsed
              .filter((r) => r && typeof r.auditId === 'string' && Date.parse(r.retentionExpiresAt) > nowMs)
              .slice(-MAX_AUDIT_RECORDS);
          }
        }
      }
    } catch {
      this.records = [];
    }
  }

  private saveToDisk(): void {
    if (!this.persistToDisk) return;
    try {
      const resolved = path.resolve(this.filePath);
      const dir = path.dirname(resolved);
      if (!resolved.startsWith(dir + path.sep)) return;
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const payload: EncryptedAuditDiskPayload = {
        version: 2,
        encrypted: encryptSensitiveValue(JSON.stringify(this.records.slice(-MAX_AUDIT_RECORDS))),
      };
      const tmp = `${resolved}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(payload), 'utf8');
      fs.renameSync(tmp, resolved);
    } catch {
      // Non-fatal
    }
  }

  record(input: {
    uid?: string | null;
    action: ProductionAuditAction;
    resource: string;
    plate?: string | null;
    outcome: ProductionAuditRecord['outcome'];
    detail: string;
    retentionDays?: number;
  }): ProductionAuditRecord {
    const now = new Date();
    const retentionDays = Math.min(90, Math.max(1, input.retentionDays ?? 90));
    const ownerScope = (input.uid ?? 'system').trim().replace(/^fb_/, '').slice(0, 128) || 'system';
    const entry: ProductionAuditRecord = {
      auditId: `aud_${crypto.randomBytes(6).toString('hex')}`,
      timestamp: now.toISOString(),
      ownerScope,
      actorHash: hashAuditActor(ownerScope),
      action: input.action,
      resource: String(input.resource ?? '').trim().slice(0, 80),
      maskedPlate: input.plate ? maskPlateForAudit(input.plate) : 'N/A',
      outcome: input.outcome,
      detail: sanitizeDetailNoSecrets(input.detail),
      retentionExpiresAt: new Date(now.getTime() + retentionDays * 86_400_000).toISOString(),
    };
    this.records.push(entry);
    if (this.records.length > MAX_AUDIT_RECORDS) {
      this.records = this.records.slice(-MAX_AUDIT_RECORDS);
    }
    this.saveToDisk();
    return entry;
  }

  listForUid(uid: string, limitCount = 80): Array<Omit<ProductionAuditRecord, 'ownerScope'>> {
    const cleanUid = uid.trim().replace(/^fb_/, '');
    if (!cleanUid) return [];
    const nowMs = Date.now();
    return this.records
      .filter((r) => r.ownerScope === cleanUid && Date.parse(r.retentionExpiresAt) > nowMs)
      .slice(-Math.min(200, Math.max(1, limitCount)))
      .reverse()
      .map(({ ownerScope: _omit, ...publicEntry }) => publicEntry);
  }

  purgeForUid(uid: string): number {
    const cleanUid = uid.trim().replace(/^fb_/, '');
    if (!cleanUid) return 0;
    const before = this.records.length;
    this.records = this.records.filter((r) => r.ownerScope !== cleanUid);
    const removed = before - this.records.length;
    if (removed > 0) this.saveToDisk();
    return removed;
  }

  getTotalCount(): number {
    return this.records.length;
  }
}

// ============================================================================
// 4. INTEGRITY-SIGNED PER-UID ACCOUNT BACKUP ENVELOPE
// ============================================================================

export interface SignedAccountBackupEnvelope<TData = Record<string, unknown>> {
  schemaVersion: '1.0';
  app: 'Troppa';
  exportedAt: string;
  uid: string;
  ley1581Notice: string;
  sha256Checksum: string;
  data: TData;
}

export function buildSignedAccountBackup<TData extends Record<string, unknown>>(
  uid: string,
  data: TData
): SignedAccountBackupEnvelope<TData> {
  const exportedAt = new Date().toISOString();
  const canonicalDataJson = JSON.stringify(data);
  const sha256Checksum = crypto
    .createHash('sha256')
    .update(`${uid}|${exportedAt}|${canonicalDataJson}`)
    .digest('hex');

  return {
    schemaVersion: '1.0',
    app: 'Troppa',
    exportedAt,
    uid,
    ley1581Notice:
      'Copia de seguridad privada perteneciente exclusivamente al titular autenticado (Ley 1581 de 2012). No contiene credenciales ni datos sensibles de tarjetas.',
    sha256Checksum,
    data,
  };
}

export function verifySignedAccountBackup<TData extends Record<string, unknown>>(
  envelope: SignedAccountBackupEnvelope<TData>
): boolean {
  if (!envelope || typeof envelope !== 'object' || !envelope.uid || !envelope.sha256Checksum) {
    return false;
  }
  const expected = crypto
    .createHash('sha256')
    .update(`${envelope.uid}|${envelope.exportedAt}|${JSON.stringify(envelope.data)}`)
    .digest('hex');
  const a = Buffer.from(envelope.sha256Checksum, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Shared singletons
export const performanceMonitor = new PerformanceMonitor();
export const heavyTaskQueue = new AsyncJobQueue({ maxConcurrency: 3, maxQueueSize: 40 });
export const productionAuditTrail = new ProductionAuditTrail();
