import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import sharp from 'sharp';
import { verifyFirebaseIdToken } from './vehicleSecurity.ts';
import { heavyTaskQueue, productionAuditTrail } from './productionObservability.ts';

const PRIVATE_STORAGE_ROOT = path.resolve(process.cwd(), '.nomelavo-data', 'private-storage');
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const DEFAULT_SIGNED_TTL_SEC = 15 * 60; // 15 minutes temporary URL TTL
const MAX_WEBP_DIMENSION = 1600;

const ALLOWED_CONTENT_TYPES = new Set([
  'image/webp',
  'image/png',
  'image/jpeg',
  'application/pdf',
]);

// Ephemeral server-side HMAC signing secret (falls back to env var if configured)
const SIGNING_SECRET =
  (process.env.TROPPA_STORAGE_SIGNING_SECRET ?? '').trim() ||
  crypto.randomBytes(32).toString('hex');

const storageRateHits = new Map<string, { count: number; resetAt: number }>();

function checkStorageRateLimit(ip: string, limit = 45, windowMs = 60_000): boolean {
  const now = Date.now();
  if (storageRateHits.size > 500) {
    for (const [k, v] of storageRateHits) {
      if (now > v.resetAt) storageRateHits.delete(k);
    }
  }
  const existing = storageRateHits.get(ip);
  if (!existing || now > existing.resetAt) {
    storageRateHits.set(ip, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (existing.count >= limit) return false;
  existing.count += 1;
  return true;
}

function isSafeRequestOrigin(req: Request): boolean {
  const secFetchSite = req.headers['sec-fetch-site'];
  if (typeof secFetchSite === 'string' && secFetchSite.toLowerCase() === 'cross-site') {
    return false;
  }
  const originHeader = req.headers.origin;
  if (typeof originHeader === 'string' && originHeader.trim() !== '') {
    try {
      const originHost = new URL(originHeader).host.toLowerCase();
      const allowedHosts = new Set(
        [req.headers.host, req.headers['x-forwarded-host']]
          .flatMap((h) => (typeof h === 'string' ? h.split(',') : []))
          .map((h) => h.trim().toLowerCase())
          .filter(Boolean)
      );
      if (allowedHosts.size > 0 && !allowedHosts.has(originHost)) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Verifies real binary magic bytes so spoofed MIME types (e.g. HTML/SVG disguised as WebP/PDF)
 * are strictly rejected before touching disk.
 */
export function validateMediaMagicBytes(buffer: Buffer, claimedContentType: string): boolean {
  if (!buffer || buffer.byteLength < 12) return false;
  switch (claimedContentType) {
    case 'application/pdf':
      return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
    case 'image/png':
      return (
        buffer[0] === 0x89 &&
        buffer[1] === 0x50 &&
        buffer[2] === 0x4e &&
        buffer[3] === 0x47 &&
        buffer[4] === 0x0d &&
        buffer[5] === 0x0a &&
        buffer[6] === 0x1a &&
        buffer[7] === 0x0a
      );
    case 'image/jpeg':
      return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    case 'image/webp':
      return (
        buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buffer.subarray(8, 12).toString('ascii') === 'WEBP'
      );
    default:
      return false;
  }
}

/**
 * Automatically optimizes uploaded PNG/JPEG images to WebP (preserving alpha transparency)
 * inside the bounded async queue to minimize storage & bandwidth while keeping event loop responsive.
 */
export async function optimizeUploadedImageToWebP(
  buffer: Buffer,
  contentType: string
): Promise<{ buffer: Buffer; contentType: 'image/webp' | 'image/png' | 'image/jpeg' | 'application/pdf'; optimized: boolean }> {
  if (contentType === 'application/pdf') {
    return { buffer, contentType: 'application/pdf', optimized: false };
  }
  if (contentType === 'image/webp') {
    return { buffer, contentType: 'image/webp', optimized: false };
  }
  try {
    const webpBuffer = await heavyTaskQueue.enqueue(async () =>
      sharp(buffer)
        .rotate()
        .resize({
          width: MAX_WEBP_DIMENSION,
          height: MAX_WEBP_DIMENSION,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: 86, alphaQuality: 92, effort: 4 })
        .toBuffer()
    );
    if (webpBuffer.byteLength > 0 && webpBuffer.byteLength <= MAX_UPLOAD_BYTES) {
      return { buffer: webpBuffer, contentType: 'image/webp', optimized: true };
    }
  } catch {
    // Preserve validated original image if sharp transcoding fails
  }
  return {
    buffer,
    contentType: contentType as 'image/png' | 'image/jpeg',
    optimized: false,
  };
}

function ensureDir(dirPath: string): void {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function isSafeUserStoragePath(storagePath: string, uid: string): boolean {
  if (!storagePath || !uid || storagePath.length > 360) return false;
  if (storagePath.includes('..') || storagePath.includes('\\') || storagePath.includes('\0')) {
    return false;
  }
  if (storagePath.startsWith('/') || storagePath.endsWith('/')) return false;
  if (!storagePath.startsWith(`users/${uid}/`)) return false;
  return /^[a-zA-Z0-9_./-]+$/.test(storagePath);
}

function resolveDiskPath(storagePath: string): string | null {
  const normalized = path.posix.normalize(storagePath);
  if (normalized.startsWith('..') || path.isAbsolute(normalized)) return null;
  const fullPath = path.resolve(PRIVATE_STORAGE_ROOT, normalized);
  if (!fullPath.startsWith(PRIVATE_STORAGE_ROOT + path.sep)) return null;
  return fullPath;
}

function signTemporaryAccess(uid: string, storagePath: string, expUnixSec: number): string {
  return crypto
    .createHmac('sha256', SIGNING_SECRET)
    .update(`${uid}|${storagePath}|${expUnixSec}`)
    .digest('base64url');
}

function verifyTemporaryAccess(
  uid: string,
  storagePath: string,
  expUnixSec: number,
  sig: string
): boolean {
  if (!uid || !storagePath || !sig || !Number.isFinite(expUnixSec)) return false;
  if (Math.floor(Date.now() / 1000) > expUnixSec) return false;
  if (!isSafeUserStoragePath(storagePath, uid)) return false;
  const expected = signTemporaryAccess(uid, storagePath, expUnixSec);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

async function requireVerifiedFirebaseUser(req: Request, res: Response): Promise<string | null> {
  const authHeader = String(req.headers.authorization ?? '').trim();
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Autenticación requerida.' });
    return null;
  }
  const token = authHeader.slice(7).trim();
  const verified = await verifyFirebaseIdToken(token);
  if (!verified || !verified.uid || !verified.emailVerified) {
    productionAuditTrail.record({
      uid: 'anonymous',
      action: 'access_denied',
      resource: 'private_storage',
      outcome: 'denied',
      detail: 'Token Firebase inválido o correo no verificado en almacenamiento privado.',
    });
    res.status(403).json({ error: 'Token de usuario inválido o correo no verificado.' });
    return null;
  }
  return verified.uid;
}

export function savePrivateBufferForOwner(params: {
  uid: string;
  storagePath: string;
  contentType: 'image/webp' | 'image/png' | 'image/jpeg' | 'application/pdf';
  buffer: Buffer;
  fileName?: string;
}): {
  storagePath: string;
  sizeBytes: number;
  sha256Hex: string;
  temporaryUrl: string;
  expiresAtMs: number;
} | null {
  const { uid, storagePath, contentType, buffer } = params;
  if (!isSafeUserStoragePath(storagePath, uid)) return null;
  if (!ALLOWED_CONTENT_TYPES.has(contentType)) return null;
  if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_UPLOAD_BYTES) return null;
  if (!validateMediaMagicBytes(buffer, contentType)) return null;

  const diskPath = resolveDiskPath(storagePath);
  if (!diskPath) return null;

  ensureDir(path.dirname(diskPath));
  const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');
  fs.writeFileSync(diskPath, buffer);
  fs.writeFileSync(
    `${diskPath}.meta.json`,
    JSON.stringify({
      ownerId: uid,
      storagePath,
      contentType,
      fileName: params.fileName
        ? String(params.fileName).replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 160)
        : undefined,
      sizeBytes: buffer.byteLength,
      sha256Hex,
      uploadedAt: new Date().toISOString(),
    })
  );

  const exp = Math.floor(Date.now() / 1000) + DEFAULT_SIGNED_TTL_SEC;
  const sig = signTemporaryAccess(uid, storagePath, exp);
  const temporaryUrl = `/api/v1/storage/file?uid=${encodeURIComponent(uid)}&path=${encodeURIComponent(storagePath)}&exp=${exp}&sig=${encodeURIComponent(sig)}`;
  return {
    storagePath,
    sizeBytes: buffer.byteLength,
    sha256Hex,
    temporaryUrl,
    expiresAtMs: exp * 1000,
  };
}

export function readPrivateBufferForOwner(params: {
  uid: string;
  storagePath: string;
}): { buffer: Buffer; contentType: string; fileName?: string } | null {
  const { uid, storagePath } = params;
  if (!isSafeUserStoragePath(storagePath, uid)) return null;
  const diskPath = resolveDiskPath(storagePath);
  if (!diskPath || !fs.existsSync(diskPath)) return null;

  try {
    const buffer = fs.readFileSync(diskPath);
    let contentType = 'application/octet-stream';
    let fileName: string | undefined;
    const metaPath = `${diskPath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
          ownerId?: string;
          contentType?: string;
          fileName?: string;
        };
        if (meta.ownerId && meta.ownerId !== uid) return null;
        if (meta.contentType && ALLOWED_CONTENT_TYPES.has(meta.contentType)) {
          contentType = meta.contentType;
        }
        if (typeof meta.fileName === 'string' && meta.fileName.trim()) {
          fileName = meta.fileName.trim();
        }
      } catch {
        // ignore corrupt metadata
      }
    }
    return { buffer, contentType, fileName };
  } catch {
    return null;
  }
}

export function verifyPrivatePdfForOwner(params: {
  uid: string;
  storagePath: string;
}): {
  exists: true;
  storagePath: string;
  sizeBytes: number;
  sha256Hex: string;
  fileName?: string;
  temporaryUrl: string;
  expiresAtMs: number;
} | null {
  const { uid, storagePath } = params;
  if (!isSafeUserStoragePath(storagePath, uid)) return null;
  const diskPath = resolveDiskPath(storagePath);
  if (!diskPath || !fs.existsSync(diskPath)) return null;

  try {
    const stat = fs.statSync(diskPath);
    if (!stat.isFile() || stat.size < 16 || stat.size > MAX_UPLOAD_BYTES) return null;

    const buffer = fs.readFileSync(diskPath);
    // Verify genuine PDF signature (%PDF-)
    if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') return null;

    let fileName: string | undefined;
    const metaPath = `${diskPath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
          ownerId?: string;
          fileName?: string;
        };
        if (meta.ownerId && meta.ownerId !== uid) return null;
        if (typeof meta.fileName === 'string' && meta.fileName.trim()) {
          fileName = meta.fileName.trim();
        }
      } catch {
        // ignore corrupt metadata
      }
    }

    const sha256Hex = crypto.createHash('sha256').update(buffer).digest('hex');
    const exp = Math.floor(Date.now() / 1000) + DEFAULT_SIGNED_TTL_SEC;
    const sig = signTemporaryAccess(uid, storagePath, exp);
    const temporaryUrl = `/api/v1/storage/file?uid=${encodeURIComponent(uid)}&path=${encodeURIComponent(storagePath)}&exp=${exp}&sig=${encodeURIComponent(sig)}`;

    return {
      exists: true,
      storagePath,
      sizeBytes: buffer.byteLength,
      sha256Hex,
      fileName,
      temporaryUrl,
      expiresAtMs: exp * 1000,
    };
  } catch {
    return null;
  }
}

/**
 * Lists strictly UID-owned private file metadata (never returns raw file bytes or other users' paths)
 * for per-account integrity backups.
 */
export function listPrivateFilesMetadataForOwner(uid: string): Array<{
  storagePath: string;
  contentType: string;
  fileName?: string;
  sizeBytes: number;
  sha256Hex?: string;
  uploadedAt?: string;
}> {
  const cleanUid = String(uid ?? '').trim();
  if (!cleanUid || !/^[a-zA-Z0-9_-]{4,128}$/.test(cleanUid)) return [];
  const userRoot = path.resolve(PRIVATE_STORAGE_ROOT, 'users', cleanUid);
  if (!userRoot.startsWith(PRIVATE_STORAGE_ROOT + path.sep) || !fs.existsSync(userRoot)) {
    return [];
  }

  const results: Array<{
    storagePath: string;
    contentType: string;
    fileName?: string;
    sizeBytes: number;
    sha256Hex?: string;
    uploadedAt?: string;
  }> = [];

  const walk = (dir: string, depth: number) => {
    if (depth > 6 || results.length >= 200) return;
    let entries: fs.Dirent[];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (results.length >= 200) break;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full, depth + 1);
      } else if (entry.isFile() && entry.name.endsWith('.meta.json')) {
        try {
          const meta = JSON.parse(fs.readFileSync(full, 'utf8')) as {
            ownerId?: string;
            storagePath?: string;
            contentType?: string;
            fileName?: string;
            sizeBytes?: number;
            sha256Hex?: string;
            uploadedAt?: string;
          };
          if (
            meta.ownerId === cleanUid &&
            typeof meta.storagePath === 'string' &&
            isSafeUserStoragePath(meta.storagePath, cleanUid)
          ) {
            results.push({
              storagePath: meta.storagePath,
              contentType: meta.contentType || 'application/octet-stream',
              fileName: meta.fileName,
              sizeBytes: Number(meta.sizeBytes ?? 0),
              sha256Hex: meta.sha256Hex,
              uploadedAt: meta.uploadedAt,
            });
          }
        } catch {
          // skip unreadable metadata
        }
      }
    }
  };

  walk(userRoot, 0);
  return results;
}

export function registerPrivateMediaStorageRoutes(app: Express): void {
  ensureDir(PRIVATE_STORAGE_ROOT);

  // Authenticated private file upload (strictly confined to users/{uid}/..., magic-byte verified + WebP optimized)
  app.post('/api/v1/storage/upload', async (req: Request, res: Response) => {
    if (!isSafeRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado.' });
      return;
    }
    if (!checkStorageRateLimit(req.ip ?? 'local')) {
      res.status(429).json({ error: 'Demasiadas solicitudes de carga. Intenta en un minuto.' });
      return;
    }

    const uid = await requireVerifiedFirebaseUser(req, res);
    if (!uid) return;

    const body = req.body as {
      storagePath?: string;
      contentType?: string;
      dataBase64?: string;
    };

    const storagePath = String(body?.storagePath ?? '').trim();
    const claimedContentType = String(body?.contentType ?? '').trim().toLowerCase();
    const dataBase64 = String(body?.dataBase64 ?? '').trim();

    if (!isSafeUserStoragePath(storagePath, uid)) {
      productionAuditTrail.record({
        uid,
        action: 'access_denied',
        resource: 'private_storage_upload',
        outcome: 'denied',
        detail: 'Intento de carga fuera del espacio privado del UID.',
      });
      res.status(400).json({ error: 'Ruta de almacenamiento no autorizada.' });
      return;
    }
    if (!ALLOWED_CONTENT_TYPES.has(claimedContentType)) {
      res.status(400).json({ error: 'Tipo de archivo no permitido.' });
      return;
    }
    if (!dataBase64) {
      res.status(400).json({ error: 'Contenido vacío.' });
      return;
    }

    const rawBuffer = Buffer.from(dataBase64, 'base64');
    if (rawBuffer.byteLength === 0 || rawBuffer.byteLength > MAX_UPLOAD_BYTES) {
      res.status(413).json({ error: 'El archivo excede el límite de 10 MB.' });
      return;
    }

    // Strict binary magic-byte validation to prevent spoofed MIME / HTML / script uploads
    if (!validateMediaMagicBytes(rawBuffer, claimedContentType)) {
      productionAuditTrail.record({
        uid,
        action: 'access_denied',
        resource: 'private_storage_upload',
        outcome: 'denied',
        detail: `Firma binaria inválida para tipo declarado ${claimedContentType}.`,
      });
      res.status(400).json({ error: 'El contenido del archivo no coincide con el formato declarado.' });
      return;
    }

    const optimized = await optimizeUploadedImageToWebP(rawBuffer, claimedContentType);
    const saved = savePrivateBufferForOwner({
      uid,
      storagePath,
      contentType: optimized.contentType,
      buffer: optimized.buffer,
    });
    if (!saved) {
      res.status(400).json({ error: 'No fue posible guardar el archivo privado.' });
      return;
    }

    productionAuditTrail.record({
      uid,
      action: 'storage_upload',
      resource: 'private_storage',
      outcome: 'ok',
      detail: `Archivo privado almacenado (${optimized.contentType}, ${saved.sizeBytes} bytes, webpOptimized=${optimized.optimized}).`,
    });

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      storagePath: saved.storagePath,
      contentType: optimized.contentType,
      optimizedWebP: optimized.optimized,
      sizeBytes: saved.sizeBytes,
      sha256Hex: saved.sha256Hex,
      temporaryUrl: saved.temporaryUrl,
      expiresAtMs: saved.expiresAtMs,
    });
  });

  // Issue a fresh short-lived (15-min) HMAC-signed temporary URL for an authenticated owner
  app.post('/api/v1/storage/sign', async (req: Request, res: Response) => {
    if (!isSafeRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado.' });
      return;
    }
    if (!checkStorageRateLimit(req.ip ?? 'local', 80, 60_000)) {
      res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en un minuto.' });
      return;
    }

    const uid = await requireVerifiedFirebaseUser(req, res);
    if (!uid) return;

    const storagePath = String((req.body as { storagePath?: string })?.storagePath ?? '').trim();
    if (!isSafeUserStoragePath(storagePath, uid)) {
      productionAuditTrail.record({
        uid,
        action: 'access_denied',
        resource: 'private_storage_sign',
        outcome: 'denied',
        detail: 'Intento de firmar ruta privada de otro usuario.',
      });
      res.status(403).json({ error: 'Acceso denegado a esta ruta privada.' });
      return;
    }

    const diskPath = resolveDiskPath(storagePath);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }

    const exp = Math.floor(Date.now() / 1000) + DEFAULT_SIGNED_TTL_SEC;
    const sig = signTemporaryAccess(uid, storagePath, exp);
    const temporaryUrl = `/api/v1/storage/file?uid=${encodeURIComponent(uid)}&path=${encodeURIComponent(storagePath)}&exp=${exp}&sig=${encodeURIComponent(sig)}`;

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      temporaryUrl,
      expiresAtMs: exp * 1000,
    });
  });

  // Download via verified temporary HMAC-signed link (no public access; strict owner metadata validation)
  app.get('/api/v1/storage/file', (req: Request, res: Response) => {
    const uid = String(req.query.uid ?? '').trim();
    const storagePath = String(req.query.path ?? '').trim();
    const exp = Number(req.query.exp ?? 0);
    const sig = String(req.query.sig ?? '').trim();

    if (!verifyTemporaryAccess(uid, storagePath, exp, sig)) {
      res.status(403).json({ error: 'Enlace temporal inválido o expirado.' });
      return;
    }

    const diskPath = resolveDiskPath(storagePath);
    if (!diskPath || !fs.existsSync(diskPath)) {
      res.status(404).json({ error: 'Archivo no encontrado.' });
      return;
    }

    let contentType = 'application/octet-stream';
    let storedFileName = '';
    const metaPath = `${diskPath}.meta.json`;
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {
          ownerId?: string;
          contentType?: string;
          fileName?: string;
        };
        if (meta.ownerId && meta.ownerId !== uid) {
          productionAuditTrail.record({
            uid,
            action: 'access_denied',
            resource: 'private_storage_file',
            outcome: 'denied',
            detail: 'Discrepancia de propietario en metadatos de archivo privado.',
          });
          res.status(403).json({ error: 'Acceso denegado.' });
          return;
        }
        if (meta.contentType && ALLOWED_CONTENT_TYPES.has(meta.contentType)) {
          contentType = meta.contentType;
        }
        if (typeof meta.fileName === 'string' && meta.fileName.trim()) {
          storedFileName = meta.fileName.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 160);
        }
      } catch {
        // ignore corrupt meta
      }
    }

    res.setHeader('Content-Type', contentType);
    if (storedFileName) {
      const disposition = String(req.query.download ?? '') === '1' ? 'attachment' : 'inline';
      res.setHeader('Content-Disposition', `${disposition}; filename="${storedFileName}"`);
    }
    // Never allow browser/proxy caching of sensitive private PDF documents
    res.setHeader(
      'Cache-Control',
      contentType === 'application/pdf' ? 'private, no-store' : 'private, max-age=900'
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(diskPath);
  });

  // Authenticated private file deletion
  app.delete('/api/v1/storage/file', async (req: Request, res: Response) => {
    if (!isSafeRequestOrigin(req)) {
      res.status(403).json({ error: 'Origen no autorizado.' });
      return;
    }
    if (!checkStorageRateLimit(req.ip ?? 'local')) {
      res.status(429).json({ error: 'Demasiadas solicitudes. Intenta en un minuto.' });
      return;
    }

    const uid = await requireVerifiedFirebaseUser(req, res);
    if (!uid) return;

    const storagePath = String(req.query.path ?? '').trim();
    if (!isSafeUserStoragePath(storagePath, uid)) {
      res.status(403).json({ error: 'Acceso denegado.' });
      return;
    }

    const diskPath = resolveDiskPath(storagePath);
    if (diskPath && fs.existsSync(diskPath)) {
      try {
        fs.unlinkSync(diskPath);
      } catch {
        // ignore
      }
    }
    if (diskPath && fs.existsSync(`${diskPath}.meta.json`)) {
      try {
        fs.unlinkSync(`${diskPath}.meta.json`);
      } catch {
        // ignore
      }
    }

    productionAuditTrail.record({
      uid,
      action: 'storage_delete',
      resource: 'private_storage',
      outcome: 'ok',
      detail: 'Archivo privado eliminado a solicitud del titular.',
    });

    res.json({ ok: true });
  });
}
