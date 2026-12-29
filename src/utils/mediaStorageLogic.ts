export type PrivateFileCategory =
  | 'profile_photo'
  | 'vehicle_photo'
  | 'vehicle_side_render'
  | 'soat_pdf'
  | 'todo_riesgo_pdf'
  | 'rtm_pdf'
  | 'tarjeta_propiedad'
  | 'consulta_troppa_pdf'
  | 'comprobante_pago'
  | 'factura'
  | 'personal_document'
  | 'otro';

export interface StoredFileManifestRecord {
  id: string;
  ownerId: string;
  vehicleId: string;
  plate: string;
  category: PrivateFileCategory;
  storagePath: string;
  storageBackend: 'firebase_storage' | 'server_private_vault';
  fileName: string;
  contentType: 'image/webp' | 'image/png' | 'image/jpeg' | 'application/pdf';
  sizeBytes: number;
  sha256Hex: string;
  hasTransparency: boolean;
  width?: number;
  height?: number;
  renderKey?: string;
  expiresAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CachedSignedUrlEntry {
  url: string;
  expiresAtMs: number;
  sha256Hex?: string;
  isBlobUrl?: boolean;
}

export const PRIVATE_STORAGE_LIMITS = {
  maxFileBytes: 10 * 1024 * 1024, // 10 MB
  maxImageDimensionPx: 1600,
  webpQuality: 0.86,
  signedUrlTtlMs: 15 * 60 * 1000, // 15 minutes temporary URL TTL
  signedUrlRefreshBufferMs: 60 * 1000, // refresh 60s before expiry
} as const;

export function sanitizeStorageSegment(raw: string, fallback = 'item'): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function extensionForContentType(contentType: string): string {
  switch (contentType) {
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
      return 'jpg';
    case 'application/pdf':
      return 'pdf';
    default:
      return 'bin';
  }
}

/**
 * Builds deterministic UID + VehicleID organized private storage paths.
 */
export function buildTroppaStoragePath(params: {
  uid: string;
  vehicleId?: string | null;
  category: PrivateFileCategory;
  fileId: string;
  contentType: 'image/webp' | 'image/png' | 'image/jpeg' | 'application/pdf';
  renderKey?: string;
}): string {
  const safeUid = sanitizeStorageSegment(params.uid, 'user');
  const safeVehicleId = params.vehicleId ? sanitizeStorageSegment(params.vehicleId, 'veh') : '';
  const safeFileId = sanitizeStorageSegment(params.fileId, 'file');
  const ext = extensionForContentType(params.contentType);

  if (params.category === 'profile_photo') {
    return `users/${safeUid}/profile/${safeFileId}.webp`;
  }

  if (params.category === 'vehicle_photo' && safeVehicleId) {
    return `users/${safeUid}/vehicles/${safeVehicleId}/photos/${safeFileId}.webp`;
  }

  if (params.category === 'vehicle_side_render' && safeVehicleId) {
    const safeRenderKey = sanitizeStorageSegment(params.renderKey || safeFileId, 'side');
    return `users/${safeUid}/vehicles/${safeVehicleId}/side-renders/${safeRenderKey}.webp`;
  }

  if (safeVehicleId) {
    return `users/${safeUid}/vehicles/${safeVehicleId}/documents/${params.category}/${safeFileId}.${ext}`;
  }

  return `users/${safeUid}/documents/${params.category}/${safeFileId}.${ext}`;
}

/**
 * Verifies a storage path belongs strictly to the authenticated UID with zero traversal segments.
 */
export function isValidStoragePathForUser(storagePath: string, uid: string): boolean {
  if (!storagePath || !uid) return false;
  if (storagePath.length > 360) return false;
  if (storagePath.includes('..') || storagePath.includes('\\') || storagePath.includes('\0')) {
    return false;
  }
  if (storagePath.startsWith('/') || storagePath.endsWith('/')) return false;
  const expectedPrefix = `users/${uid}/`;
  if (!storagePath.startsWith(expectedPrefix)) return false;
  return /^[a-zA-Z0-9_./-]+$/.test(storagePath);
}

/**
 * Deterministic cache key for generated/transparent vehicle side renders so the exact same
 * vehicle spec never regenerates or re-downloads the same side-profile image.
 */
export function buildVehicleSideRenderKey(params: {
  vehicleType: 'carro' | 'moto';
  brand?: string;
  model?: string;
  year?: string;
  color?: string;
}): string {
  const norm = (val?: string) =>
    (val ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 24);

  const parts = [
    params.vehicleType,
    norm(params.brand) || 'default',
    norm(params.model) || 'std',
    norm(params.year) || 'any',
    norm(params.color) || 'studio',
  ];
  return parts.join('_').slice(0, 96);
}

export function isSignedUrlFresh(
  entry: CachedSignedUrlEntry | undefined | null,
  nowMs: number = Date.now(),
  safetyMarginMs: number = PRIVATE_STORAGE_LIMITS.signedUrlRefreshBufferMs
): boolean {
  if (!entry || !entry.url) return false;
  if (entry.isBlobUrl) return true;
  return entry.expiresAtMs - safetyMarginMs > nowMs;
}

/**
 * Pure RGBA border flood-fill cutout that converts uniform studio backdrops
 * (white, light neutral, or solid dark studio backgrounds) into smooth transparent alpha
 * so vehicle photos and side renders are saved as transparent WebP (`sin fondo`).
 * Leaves already-transparent images untouched and preserves interior vehicle pixels.
 */
export function removeUniformBackgroundPixels(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  options?: { tolerance?: number; featherRange?: number }
): { modifiedPixels: number; hasTransparency: boolean } {
  if (width <= 2 || height <= 2 || rgba.length < width * height * 4) {
    return { modifiedPixels: 0, hasTransparency: false };
  }

  // Check if image already has significant corner transparency
  const cornerCoords: Array<[number, number]> = [
    [0, 0],
    [width - 1, 0],
    [0, height - 1],
    [width - 1, height - 1],
  ];
  let transparentCorners = 0;
  for (const [cx, cy] of cornerCoords) {
    const idx = (cy * width + cx) * 4;
    if (rgba[idx + 3] < 20) transparentCorners++;
  }
  if (transparentCorners >= 3) {
    return { modifiedPixels: 0, hasTransparency: true };
  }

  // Sample 4 corners to verify the backdrop is reasonably uniform (studio cutout candidate)
  const samples = cornerCoords.map(([cx, cy]) => {
    const idx = (cy * width + cx) * 4;
    return [rgba[idx], rgba[idx + 1], rgba[idx + 2]] as const;
  });

  const avgR = Math.round(samples.reduce((s, p) => s + p[0], 0) / 4);
  const avgG = Math.round(samples.reduce((s, p) => s + p[1], 0) / 4);
  const avgB = Math.round(samples.reduce((s, p) => s + p[2], 0) / 4);

  const colorDist = (r: number, g: number, b: number) =>
    Math.sqrt((r - avgR) ** 2 + (g - avgG) ** 2 + (b - avgB) ** 2);

  // Only strip background when corners agree on a uniform studio tone
  const maxCornerSpread = Math.max(...samples.map(([r, g, b]) => colorDist(r, g, b)));
  const tolerance = options?.tolerance ?? 42;
  const featherRange = options?.featherRange ?? 22;

  if (maxCornerSpread > tolerance * 1.35) {
    return { modifiedPixels: 0, hasTransparency: false };
  }

  const total = width * height;
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const tryEnqueue = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    const idx = pos * 4;
    const dist = colorDist(rgba[idx], rgba[idx + 1], rgba[idx + 2]);
    if (dist <= tolerance + featherRange) {
      visited[pos] = 1;
      queue[tail++] = pos;
    }
  };

  // Seed flood-fill from all 4 outer borders
  for (let x = 0; x < width; x++) {
    tryEnqueue(x, 0);
    tryEnqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    tryEnqueue(0, y);
    tryEnqueue(width - 1, y);
  }

  let modifiedPixels = 0;

  while (head < tail) {
    const pos = queue[head++];
    const idx = pos * 4;
    const dist = colorDist(rgba[idx], rgba[idx + 1], rgba[idx + 2]);

    if (dist <= tolerance) {
      rgba[idx + 3] = 0;
      modifiedPixels++;
      const x = pos % width;
      const y = (pos - x) / width;
      if (x > 0) tryEnqueue(x - 1, y);
      if (x + 1 < width) tryEnqueue(x + 1, y);
      if (y > 0) tryEnqueue(x, y - 1);
      if (y + 1 < height) tryEnqueue(x, y + 1);
    } else if (dist <= tolerance + featherRange) {
      // Soft edge feathering so vehicle edges stay anti-aliased without harsh halos
      const ratio = (dist - tolerance) / Math.max(1, featherRange);
      rgba[idx + 3] = Math.round(rgba[idx + 3] * Math.min(1, Math.max(0, ratio)));
      modifiedPixels++;
    }
  }

  return { modifiedPixels, hasTransparency: modifiedPixels > 0 };
}
