import {
  deleteObject,
  getBlob,
  getDownloadURL,
  ref as storageRef,
  uploadBytes,
} from 'firebase/storage';
import {
  deleteDoc,
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType, storage } from '../firebase';
import {
  computeRetentionExpiryIso,
  PROVIDER_RETENTION_POLICIES,
  sanitizeFirestoreDocId,
  sanitizePlateForCloud,
} from '../utils/cloudPersistenceLogic';
import {
  buildTroppaStoragePath,
  isSignedUrlFresh,
  isValidStoragePathForUser,
  PRIVATE_STORAGE_LIMITS,
  removeUniformBackgroundPixels,
  type CachedSignedUrlEntry,
  type PrivateFileCategory,
  type StoredFileManifestRecord,
} from '../utils/mediaStorageLogic';
import {
  describeVehicleImageSource,
  extractTransparentStudioCutoutWithShadow,
  extractVehicleVersionHint,
  inferVehicleGeneration,
  inferVehiclePowertrain,
  isSavedSideRenderCurrent,
  isUserProvidedVehiclePhoto,
  isValidVehicleImageVerificationStatus,
  isValidVehicleSideImageSource,
  recolorStudioVehiclePixels,
  resolveVehicleStudioPlan,
  type VehicleImagePrioritySource,
  type VehicleImageVerificationStatus,
  type VehiclePaintTarget,
  type VehiclePowertrainType,
  type VehicleSideImageSourceTag,
  type VehicleVisualSpec,
} from '../utils/vehicleSideImageLogic';

const MEDIA_CACHE_NAME = 'troppa-private-media-cache-v1';

// In-memory temporary URL & blob URL cache + single-flight deduplication
const signedUrlCache = new Map<string, CachedSignedUrlEntry>();
const inFlightUrlLookups = new Map<string, Promise<string | null>>();
const inFlightRenderUploads = new Map<string, Promise<string | null>>();

function getCacheRequestKey(uid: string, storagePath: string, sha256Hex?: string): string {
  const tag = sha256Hex ? `?sha=${encodeURIComponent(sha256Hex)}` : '';
  return `https://troppa-media.local/${encodeURIComponent(uid)}/${storagePath}${tag}`;
}

async function computeBlobSha256Hex(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const hashBuf = await crypto.subtle.digest('SHA-256', buffer);
    return Array.from(new Uint8Array(hashBuf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  return `len_${buffer.byteLength}_${Date.now().toString(16)}`;
}

async function readBlobFromBrowserCache(
  uid: string,
  storagePath: string,
  sha256Hex?: string
): Promise<Blob | null> {
  if (typeof caches === 'undefined') return null;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    const matched = await cache.match(getCacheRequestKey(uid, storagePath, sha256Hex));
    if (!matched) return null;
    return await matched.blob();
  } catch {
    return null;
  }
}

async function writeBlobToBrowserCache(
  uid: string,
  storagePath: string,
  blob: Blob,
  sha256Hex?: string
): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    await cache.put(
      getCacheRequestKey(uid, storagePath, sha256Hex),
      new Response(blob, {
        headers: {
          'Content-Type': blob.type || 'application/octet-stream',
          'Cache-Control': 'private, max-age=86400',
        },
      })
    );
  } catch {
    // Ignore Cache API quota errors
  }
}

async function deleteBlobFromBrowserCache(
  uid: string,
  storagePath: string,
  sha256Hex?: string
): Promise<void> {
  if (typeof caches === 'undefined') return;
  try {
    const cache = await caches.open(MEDIA_CACHE_NAME);
    await cache.delete(getCacheRequestKey(uid, storagePath, sha256Hex));
  } catch {
    // ignore
  }
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(reader.error ?? new Error('Base64 encoding failed'));
    reader.readAsDataURL(blob);
  });
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

/**
 * Converts an image File/Blob/URL into an optimized WebP Blob preserving alpha transparency.
 * When `removeBackground` is true, strips uniform studio backdrops to transparent alpha (`sin fondo`).
 */
export async function optimizeImageToTransparentWebP(
  input: Blob | string,
  options?: {
    removeBackground?: boolean;
    maxDimension?: number;
    quality?: number;
  }
): Promise<{
  blob: Blob;
  width: number;
  height: number;
  hasTransparency: boolean;
  sha256Hex: string;
}> {
  const maxDim = options?.maxDimension ?? PRIVATE_STORAGE_LIMITS.maxImageDimensionPx;
  const quality = options?.quality ?? PRIVATE_STORAGE_LIMITS.webpQuality;

  let objectUrl: string | null = null;
  try {
    const src =
      typeof input === 'string'
        ? input
        : (objectUrl = URL.createObjectURL(input));
    const img = await loadHtmlImage(src);

    const naturalW = img.naturalWidth || img.width || 640;
    const naturalH = img.naturalHeight || img.height || 360;
    const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
    const targetW = Math.max(1, Math.round(naturalW * scale));
    const targetH = Math.max(1, Math.round(naturalH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      throw new Error('Canvas 2D unavailable');
    }

    // Keep transparent canvas (never fill solid background)
    ctx.clearRect(0, 0, targetW, targetH);
    ctx.drawImage(img, 0, 0, targetW, targetH);

    let hasTransparency = false;
    if (options?.removeBackground) {
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      const cutout = removeUniformBackgroundPixels(imageData.data, targetW, targetH);
      hasTransparency = cutout.hasTransparency;
      if (cutout.modifiedPixels > 0) {
        ctx.putImageData(imageData, 0, 0);
      }
    } else {
      // Detect whether source image already carries alpha transparency
      try {
        const sample = ctx.getImageData(0, 0, Math.min(targetW, 16), Math.min(targetH, 16)).data;
        for (let i = 3; i < sample.length; i += 4) {
          if (sample[i] < 250) {
            hasTransparency = true;
            break;
          }
        }
      } catch {
        hasTransparency = true;
      }
    }

    const webpBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('WebP encoding failed'))),
        'image/webp',
        quality
      );
    });

    const sha256Hex = await computeBlobSha256Hex(webpBlob);
    return {
      blob: webpBlob,
      width: targetW,
      height: targetH,
      hasTransparency,
      sha256Hex,
    };
  } finally {
    if (objectUrl) {
      URL.revokeObjectURL(objectUrl);
    }
  }
}

/**
 * Generates a custom studio side-profile transparent WebP (`sin fondo` + soft contact shadow)
 * from a left-facing studio base image, selectively recoloring ONLY the painted bodywork panels
 * to match the PlacApi vehicle color while keeping tires, wheels, glass, lights, and bottom shadow realistic.
 */
export async function renderCustomVehicleSideWebP(params: {
  assetUrl: string;
  paint?: VehiclePaintTarget | null;
  requiresColorTransfer?: boolean;
  requiresTransparencyCutout?: boolean;
  maxDimension?: number;
  quality?: number;
}): Promise<{
  blob: Blob;
  width: number;
  height: number;
  hasTransparency: boolean;
  sha256Hex: string;
}> {
  const maxDim = params.maxDimension ?? 1200;
  const quality = params.quality ?? 0.9;
  const img = await loadHtmlImage(params.assetUrl);

  const naturalW = img.naturalWidth || img.width || 1280;
  const naturalH = img.naturalHeight || img.height || 720;
  const scale = Math.min(1, maxDim / Math.max(naturalW, naturalH));
  const targetW = Math.max(1, Math.round(naturalW * scale));
  const targetH = Math.max(1, Math.round(naturalH * scale));

  const workCanvas = document.createElement('canvas');
  workCanvas.width = targetW;
  workCanvas.height = targetH;
  const workCtx = workCanvas.getContext('2d', { willReadFrequently: true });
  if (!workCtx) {
    throw new Error('Canvas 2D unavailable');
  }

  workCtx.clearRect(0, 0, targetW, targetH);
  workCtx.drawImage(img, 0, 0, targetW, targetH);

  const imageData = workCtx.getImageData(0, 0, targetW, targetH);

  // 1. Selective automotive bodywork paint recoloring (preserves wheels, glass, lights, shadow)
  if (params.requiresColorTransfer && params.paint) {
    recolorStudioVehiclePixels(imageData.data, targetW, targetH, params.paint);
  }

  // 2. Shadow-preserving transparent alpha cutout (pure white -> alpha 0, floor shadow -> soft alpha shadow)
  let hasTransparency = false;
  if (params.requiresTransparencyCutout !== false) {
    const cutout = extractTransparentStudioCutoutWithShadow(imageData.data, targetW, targetH);
    hasTransparency = cutout.hasTransparency;
    if (!hasTransparency) {
      const fallback = removeUniformBackgroundPixels(imageData.data, targetW, targetH);
      hasTransparency = fallback.hasTransparency;
    }
  } else {
    hasTransparency = true;
  }

  workCtx.putImageData(imageData, 0, 0);

  // 3. Tightly trim excess empty transparent margins while preserving a clean 4% studio breathing frame
  let minX = targetW;
  let minY = targetH;
  let maxX = 0;
  let maxY = 0;
  const data = imageData.data;
  for (let y = 0; y < targetH; y++) {
    for (let x = 0; x < targetW; x++) {
      const alpha = data[(y * targetW + x) * 4 + 3];
      if (alpha > 10) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let outputCanvas = workCanvas;
  let outW = targetW;
  let outH = targetH;

  if (maxX > minX + 16 && maxY > minY + 16) {
    const contentW = maxX - minX + 1;
    const contentH = maxY - minY + 1;
    const padX = Math.max(8, Math.round(contentW * 0.04));
    const padY = Math.max(6, Math.round(contentH * 0.05));
    const sx = Math.max(0, minX - padX);
    const sy = Math.max(0, minY - padY);
    const ex = Math.min(targetW, maxX + 1 + padX);
    const ey = Math.min(targetH, maxY + 1 + padY);
    outW = Math.max(1, ex - sx);
    outH = Math.max(1, ey - sy);

    const trimmed = document.createElement('canvas');
    trimmed.width = outW;
    trimmed.height = outH;
    const trimCtx = trimmed.getContext('2d', { willReadFrequently: true });
    if (trimCtx) {
      trimCtx.clearRect(0, 0, outW, outH);
      trimCtx.putImageData(imageData, -sx, -sy);
      outputCanvas = trimmed;
    }
  }

  const webpBlob = await new Promise<Blob>((resolve, reject) => {
    outputCanvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('WebP encoding failed'))),
      'image/webp',
      quality
    );
  });

  const sha256Hex = await computeBlobSha256Hex(webpBlob);
  return {
    blob: webpBlob,
    width: outW,
    height: outH,
    hasTransparency,
    sha256Hex,
  };
}

async function getFirebaseBearerToken(): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

/**
 * Uploads a private user file to Firebase Cloud Storage (primary) with authenticated
 * temporary-link server vault fallback, persists its metadata manifest in Firestore
 * `/users/{uid}/files/{fileId}`, and caches the binary locally to prevent repeat downloads.
 */
export async function uploadPrivateUserFile(params: {
  uid: string;
  vehicleId?: string | null;
  plate?: string;
  category: PrivateFileCategory;
  file: Blob;
  fileName: string;
  fileId?: string;
  renderKey?: string;
  removeBackground?: boolean;
  existingManifest?: StoredFileManifestRecord[];
}): Promise<{
  record: StoredFileManifestRecord;
  temporaryUrl: string;
}> {
  const { uid, category, fileName } = params;
  const safeVehicleId = params.vehicleId ? sanitizeFirestoreDocId(params.vehicleId, 'veh') : '';
  const safePlate = sanitizePlateForCloud(params.plate ?? '');
  const fileId = sanitizeFirestoreDocId(
    params.fileId || `${category}_${Date.now().toString(36)}`,
    'file'
  );

  const isImage = /^image\/(png|jpeg|jpg|webp)$/i.test(fileName) || /^image\//.test(params.file.type);
  let uploadBlob: Blob = params.file;
  let contentType: StoredFileManifestRecord['contentType'] =
    params.file.type === 'application/pdf' ? 'application/pdf' : 'image/webp';
  let hasTransparency = false;
  let width: number | undefined;
  let height: number | undefined;
  let sha256Hex: string;

  if (isImage) {
    const optimized = await optimizeImageToTransparentWebP(params.file, {
      removeBackground:
        params.removeBackground ??
        (category === 'vehicle_photo' || category === 'vehicle_side_render'),
    });
    uploadBlob = optimized.blob;
    contentType = 'image/webp';
    hasTransparency = optimized.hasTransparency;
    width = optimized.width;
    height = optimized.height;
    sha256Hex = optimized.sha256Hex;
  } else {
    if (params.file.type !== 'application/pdf') {
      throw new Error('Formato no soportado para almacenamiento privado.');
    }
    if (params.file.size > PRIVATE_STORAGE_LIMITS.maxFileBytes) {
      throw new Error('El archivo excede el límite de 10 MB.');
    }
    sha256Hex = await computeBlobSha256Hex(params.file);
  }

  // Deduplicate: if exact same sha256Hex + category + vehicleId already exists, reuse it without re-uploading!
  const duplicate = params.existingManifest?.find(
    (m) =>
      m.ownerId === uid &&
      m.category === category &&
      m.vehicleId === safeVehicleId &&
      m.sha256Hex === sha256Hex &&
      (!params.renderKey || m.renderKey === params.renderKey)
  );
  if (duplicate) {
    const existingUrl = await resolvePrivateFileUrl({
      uid,
      storagePath: duplicate.storagePath,
      storageBackend: duplicate.storageBackend,
      sha256Hex: duplicate.sha256Hex,
    });
    if (existingUrl) {
      return { record: duplicate, temporaryUrl: existingUrl };
    }
  }

  const storagePath = buildTroppaStoragePath({
    uid,
    vehicleId: safeVehicleId || undefined,
    category,
    fileId,
    contentType,
    renderKey: params.renderKey,
  });

  if (!isValidStoragePathForUser(storagePath, uid)) {
    throw new Error('Ruta de almacenamiento inválida para el usuario autenticado.');
  }

  let storageBackend: StoredFileManifestRecord['storageBackend'] = 'firebase_storage';
  let temporaryUrl = '';
  let expiresAtMs = Date.now() + PRIVATE_STORAGE_LIMITS.signedUrlTtlMs;

  // 1. Primary: Firebase Cloud Storage (private UID-scoped path protected by storage.rules)
  try {
    const objRef = storageRef(storage, storagePath);
    await uploadBytes(objRef, uploadBlob, {
      contentType,
      cacheControl: 'private, max-age=3600',
      customMetadata: {
        ownerId: uid,
        vehicleId: safeVehicleId,
        category,
        sha256Hex,
        hasTransparency: String(hasTransparency),
      },
    });
    temporaryUrl = await getDownloadURL(objRef);
  } catch {
    // 2. Resilient authenticated fallback: server-side private storage issuing 15-min HMAC signed links
    const token = await getFirebaseBearerToken();
    if (!token) {
      throw new Error('No se pudo autenticar el almacenamiento privado.');
    }
    const dataBase64 = await blobToBase64(uploadBlob);
    const resp = await fetch('/api/v1/storage/upload', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        storagePath,
        contentType,
        dataBase64,
      }),
    });
    if (!resp.ok) {
      throw new Error('Error guardando archivo en almacenamiento privado.');
    }
    const json = (await resp.json()) as { temporaryUrl: string; expiresAtMs: number };
    storageBackend = 'server_private_vault';
    temporaryUrl = json.temporaryUrl;
    expiresAtMs = json.expiresAtMs;
  }

  // Cache locally in browser Cache API & memory so we never re-download the same file
  await writeBlobToBrowserCache(uid, storagePath, uploadBlob, sha256Hex);
  const blobUrl = URL.createObjectURL(uploadBlob);
  signedUrlCache.set(storagePath, {
    url: blobUrl,
    expiresAtMs,
    sha256Hex,
    isBlobUrl: true,
  });

  const nowIso = new Date().toISOString();
  const safeFileName = (
    isImage ? fileName.replace(/\.[a-z0-9]+$/i, '') + '.webp' : fileName
  ).slice(0, 160);

  const retentionDays =
    category === 'consulta_troppa_pdf'
      ? PROVIDER_RETENTION_POLICIES.providerPdfReportDays
      : PROVIDER_RETENTION_POLICIES.userUploadedDocumentDays;
  const expiresAt = computeRetentionExpiryIso(retentionDays);

  const manifestDoc: Record<string, unknown> = {
    ownerId: uid,
    vehicleId: safeVehicleId,
    plate: safePlate,
    category,
    storagePath,
    storageBackend,
    fileName: safeFileName,
    contentType,
    sizeBytes: uploadBlob.size,
    sha256Hex,
    hasTransparency,
    expiresAt,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (typeof width === 'number') manifestDoc.width = width;
  if (typeof height === 'number') manifestDoc.height = height;
  if (params.renderKey) manifestDoc.renderKey = params.renderKey.slice(0, 96);

  const docPath = `users/${uid}/files/${fileId}`;
  const fileDocRef = doc(db, 'users', uid, 'files', fileId);
  try {
    const existingSnap = await getDoc(fileDocRef);
    if (existingSnap.exists()) {
      const updatePayload = { ...manifestDoc };
      delete updatePayload.ownerId;
      delete updatePayload.storagePath;
      delete updatePayload.storageBackend;
      delete updatePayload.category;
      delete updatePayload.contentType;
      delete updatePayload.createdAt;
      await updateDoc(fileDocRef, updatePayload);
    } else {
      await setDoc(fileDocRef, manifestDoc);
    }
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.WRITE, docPath);
    } catch {
      // Keep uploaded file usable even if manifest write fails offline
    }
  }

  const record: StoredFileManifestRecord = {
    id: fileId,
    ownerId: uid,
    vehicleId: safeVehicleId,
    plate: safePlate,
    category,
    storagePath,
    storageBackend,
    fileName: safeFileName,
    contentType,
    sizeBytes: uploadBlob.size,
    sha256Hex,
    hasTransparency,
    width,
    height,
    renderKey: params.renderKey,
    expiresAt,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  return { record, temporaryUrl: blobUrl || temporaryUrl };
}

/**
 * Resolves a private file via multi-layer cache (memory -> browser Cache API -> Firebase Cloud Storage /
 * temporary HMAC-signed link) avoiding repeated network downloads.
 */
export async function resolvePrivateFileUrl(params: {
  uid: string;
  storagePath: string;
  storageBackend?: StoredFileManifestRecord['storageBackend'];
  sha256Hex?: string;
}): Promise<string | null> {
  const { uid, storagePath, sha256Hex } = params;
  if (!isValidStoragePathForUser(storagePath, uid)) return null;

  const cached = signedUrlCache.get(storagePath);
  if (isSignedUrlFresh(cached) && (!sha256Hex || cached?.sha256Hex === sha256Hex)) {
    return cached!.url;
  }

  const inflightKey = `${uid}:${storagePath}:${sha256Hex ?? ''}`;
  const existingFlight = inFlightUrlLookups.get(inflightKey);
  if (existingFlight) return existingFlight;

  const lookupPromise = (async (): Promise<string | null> => {
    try {
      // Layer 2: Browser Cache API (zero network download on repeat views/reloads!)
      const cachedBlob = await readBlobFromBrowserCache(uid, storagePath, sha256Hex);
      if (cachedBlob) {
        const blobUrl = URL.createObjectURL(cachedBlob);
        signedUrlCache.set(storagePath, {
          url: blobUrl,
          expiresAtMs: Date.now() + PRIVATE_STORAGE_LIMITS.signedUrlTtlMs,
          sha256Hex,
          isBlobUrl: true,
        });
        return blobUrl;
      }

      // If currently offline and blob was not in local Cache API, fail cleanly without noisy network requests
      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        return null;
      }

      // Layer 3A: Firebase Cloud Storage
      if (params.storageBackend !== 'server_private_vault') {
        try {
          const objRef = storageRef(storage, storagePath);
          const blob = await getBlob(objRef);
          await writeBlobToBrowserCache(uid, storagePath, blob, sha256Hex);
          const blobUrl = URL.createObjectURL(blob);
          signedUrlCache.set(storagePath, {
            url: blobUrl,
            expiresAtMs: Date.now() + PRIVATE_STORAGE_LIMITS.signedUrlTtlMs,
            sha256Hex,
            isBlobUrl: true,
          });
          return blobUrl;
        } catch {
          try {
            const url = await getDownloadURL(storageRef(storage, storagePath));
            signedUrlCache.set(storagePath, {
              url,
              expiresAtMs: Date.now() + PRIVATE_STORAGE_LIMITS.signedUrlTtlMs,
              sha256Hex,
            });
            return url;
          } catch {
            // Fall through to authenticated server signed link
          }
        }
      }

      // Layer 3B: Authenticated 15-minute HMAC-signed temporary URL
      const token = await getFirebaseBearerToken();
      if (!token) return null;
      const signResp = await fetch('/api/v1/storage/sign', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ storagePath }),
      });
      if (!signResp.ok) return null;
      const signed = (await signResp.json()) as { temporaryUrl: string; expiresAtMs: number };

      // Fetch once into Cache API so subsequent loads never re-download
      try {
        const fileResp = await fetch(signed.temporaryUrl);
        if (fileResp.ok) {
          const blob = await fileResp.blob();
          await writeBlobToBrowserCache(uid, storagePath, blob, sha256Hex);
          const blobUrl = URL.createObjectURL(blob);
          signedUrlCache.set(storagePath, {
            url: blobUrl,
            expiresAtMs: signed.expiresAtMs,
            sha256Hex,
            isBlobUrl: true,
          });
          return blobUrl;
        }
      } catch {
        // Fallback to direct temporary URL
      }

      signedUrlCache.set(storagePath, {
        url: signed.temporaryUrl,
        expiresAtMs: signed.expiresAtMs,
        sha256Hex,
      });
      return signed.temporaryUrl;
    } finally {
      inFlightUrlLookups.delete(inflightKey);
    }
  })();

  inFlightUrlLookups.set(inflightKey, lookupPromise);
  return lookupPromise;
}

export interface EnsureVehicleSideRenderResult {
  url: string | null;
  record?: StoredFileManifestRecord;
  renderKey: string;
  imageSource: VehicleImagePrioritySource;
  priorityTier: 1 | 2 | 3 | 4 | 5;
  isRepresentative: boolean;
  representationNotice: string;
  verificationStatus: VehicleImageVerificationStatus;
  createdAt?: string;
  generation?: string;
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error ?? new Error('FileReader failed'));
    reader.readAsDataURL(blob);
  });
}

async function tryServerBackgroundRemoval(params: {
  file: Blob;
  vehicleColorHint?: string;
  authHeaders?: Record<string, string>;
}): Promise<Blob | null> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return null;
  try {
    const imageDataUrl = await blobToDataUrl(params.file);
    if (!imageDataUrl.startsWith('data:image/')) return null;

    const token = await getFirebaseBearerToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(params.authHeaders ?? {}),
    };
    if (token && !headers.Authorization) {
      headers.Authorization = `Bearer ${token}`;
    }

    const resp = await fetch('/api/v1/vehicles/image/remove-background', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        imageDataUrl,
        outputFormat: 'webp',
        vehicleColorHint: params.vehicleColorHint ?? '',
      }),
    });
    if (!resp.ok) return null;
    const payload = (await resp.json()) as { ok?: boolean; dataUrl?: string };
    if (!payload?.ok || !payload.dataUrl?.startsWith('data:image/')) return null;
    const blobResp = await fetch(payload.dataUrl);
    if (!blobResp.ok) return null;
    return await blobResp.blob();
  } catch {
    return null;
  }
}

/**
 * Uploads a real photograph provided by the vehicle owner (Priority 1 — `user_photo`),
 * runs server-side Sharp background segmentation (with offline client fallback) so the photo
 * preserves true alpha transparency, and stores it privately under
 * `users/{uid}/vehicles/{vehicleId}/photos/{fileId}.webp`.
 */
export async function uploadUserRealVehiclePhoto(params: {
  uid: string;
  vehicleId: string;
  plate: string;
  file: Blob;
  fileName?: string;
  removeBackground?: boolean;
  vehicleColorHint?: string;
  authHeaders?: Record<string, string>;
  existingManifest?: StoredFileManifestRecord[];
}): Promise<{
  record: StoredFileManifestRecord;
  temporaryUrl: string;
}> {
  const safeVehicleId = sanitizeFirestoreDocId(params.vehicleId, 'veh');
  const shouldRemoveBg = params.removeBackground !== false;
  let preparedFile = params.file;
  let useClientFallbackRemoval = false;

  if (shouldRemoveBg) {
    const serverCutout = await tryServerBackgroundRemoval({
      file: params.file,
      vehicleColorHint: params.vehicleColorHint,
      authHeaders: params.authHeaders,
    });
    if (serverCutout) {
      preparedFile = serverCutout;
    } else {
      useClientFallbackRemoval = true;
    }
  }

  return uploadPrivateUserFile({
    uid: params.uid,
    vehicleId: safeVehicleId,
    plate: params.plate,
    category: 'vehicle_photo',
    file: preparedFile,
    fileName: params.fileName || `foto_${sanitizePlateForCloud(params.plate) || safeVehicleId}.webp`,
    fileId: `photo_${safeVehicleId}_${Date.now().toString(36)}`.slice(0, 96),
    removeBackground: useClientFallbackRemoval,
    existingManifest: params.existingManifest,
  });
}

/**
 * Ensures a vehicle has a cached, WebP-optimized image resolved through VehicleImageService's
 * 5-tier priority order:
 *  1. Real photo provided by the user (`user_photo`) — NEVER overwritten automatically.
 *  2. Licensed manufacturer official image (`manufacturer_official`).
 *  3. Authorized automotive catalog API (`authorized_catalog`).
 *  4. Representative image generated with Gemini (`gemini_representative`).
 *  5. Generic vehicle-type studio silhouette (`generic_silhouette`).
 *
 * Persists permanently in private cloud storage linked to UID + vehicleId and reuses cached
 * assets without repeating generations or downloads across sessions/devices.
 */
export async function ensureVehicleTransparentSideRender(params: {
  uid: string;
  vehicleId: string;
  plate: string;
  vehicleType: 'carro' | 'moto';
  brand?: string;
  line?: string;
  model?: string;
  year?: string;
  color?: string;
  bodywork?: string;
  version?: string;
  generation?: string;
  powertrain?: VehiclePowertrainType;
  vehicleClassLabel?: string;
  displacementCc?: string;
  savedSideImageStoragePath?: string | null;
  savedSideImageSource?: VehicleSideImageSourceTag | null;
  savedImageVerificationStatus?: VehicleImageVerificationStatus | null;
  savedImageCreatedAt?: string | null;
  forceRegenerate?: boolean;
  sourceAssetUrl: string;
  authHeaders?: Record<string, string>;
  existingManifest?: StoredFileManifestRecord[];
}): Promise<EnsureVehicleSideRenderResult> {
  const { uid, vehicleId } = params;
  const brand = (params.brand ?? '').trim();
  const line = (params.line || params.model || '').trim();
  const model = (params.model || params.line || '').trim();
  const year = (params.year ?? '').trim();
  const spec: VehicleVisualSpec = {
    vehicleType: params.vehicleType,
    brand,
    line,
    model,
    year,
    color: (params.color ?? '').trim(),
    bodywork: (params.bodywork ?? '').trim(),
    version: extractVehicleVersionHint({
      line,
      model,
      explicitVersion: params.version,
    }),
    generation: inferVehicleGeneration({
      brand,
      model,
      line,
      year,
      explicitGeneration: params.generation,
    }),
    powertrain: inferVehiclePowertrain({
      explicitPowertrain: params.powertrain,
      model,
      line,
    }),
    vehicleClassLabel: (params.vehicleClassLabel ?? '').trim(),
    displacementCc: (params.displacementCc ?? '').trim(),
  };

  const localPlan = resolveVehicleStudioPlan(spec);
  const renderKey = localPlan.renderKey;

  // PRIORITY 1 PROTECTION: If the owner already uploaded a real photo, recover it immediately
  // and NEVER overwrite it with an automatic, catalog, or Gemini-generated image.
  if (
    !params.forceRegenerate &&
    params.savedSideImageStoragePath &&
    isUserProvidedVehiclePhoto(params.savedSideImageSource, params.savedSideImageStoragePath)
  ) {
    const manifestMatch = params.existingManifest?.find(
      (m) => m.storagePath === params.savedSideImageStoragePath
    );
    const resolved = await resolvePrivateFileUrl({
      uid,
      storagePath: params.savedSideImageStoragePath,
      storageBackend: manifestMatch?.storageBackend,
      sha256Hex: manifestMatch?.sha256Hex,
    });
    if (resolved) {
      const attr = describeVehicleImageSource('user_photo');
      return {
        url: resolved,
        record: manifestMatch,
        renderKey,
        imageSource: attr.source,
        priorityTier: attr.priorityTier,
        isRepresentative: attr.isRepresentative,
        representationNotice: attr.notice,
        verificationStatus: 'user_confirmed',
        createdAt: params.savedImageCreatedAt ?? manifestMatch?.createdAt,
        generation: spec.generation || undefined,
      };
    }
  }

  // 1A. Fast-path reuse: if vehicle doc already points to this exact renderKey (and isn't a forced regen),
  // recover directly from cache/cloud without calling Gemini again.
  if (
    !params.forceRegenerate &&
    params.savedSideImageStoragePath &&
    isSavedSideRenderCurrent(params.savedSideImageStoragePath, renderKey)
  ) {
    const manifestMatch = params.existingManifest?.find(
      (m) => m.storagePath === params.savedSideImageStoragePath
    );
    const resolved = await resolvePrivateFileUrl({
      uid,
      storagePath: params.savedSideImageStoragePath,
      storageBackend: manifestMatch?.storageBackend,
      sha256Hex: manifestMatch?.sha256Hex,
    });
    if (resolved) {
      const attr = describeVehicleImageSource(params.savedSideImageSource);
      return {
        url: resolved,
        record: manifestMatch,
        renderKey,
        imageSource: attr.source,
        priorityTier: attr.priorityTier,
        isRepresentative: attr.isRepresentative,
        representationNotice: attr.notice,
        verificationStatus:
          params.savedImageVerificationStatus &&
          isValidVehicleImageVerificationStatus(params.savedImageVerificationStatus)
            ? params.savedImageVerificationStatus
            : 'verified',
        createdAt: params.savedImageCreatedAt ?? manifestMatch?.createdAt,
        generation: spec.generation || undefined,
      };
    }
  }

  // 1B. Check if this exact side render already exists in the user's cloud files manifest (cross-device reuse!)
  const existing = !params.forceRegenerate
    ? params.existingManifest?.find(
        (m) =>
          m.ownerId === uid &&
          m.vehicleId === vehicleId &&
          m.category === 'vehicle_side_render' &&
          m.renderKey === renderKey
      )
    : undefined;
  if (existing) {
    const resolved = await resolvePrivateFileUrl({
      uid,
      storagePath: existing.storagePath,
      storageBackend: existing.storageBackend,
      sha256Hex: existing.sha256Hex,
    });
    if (resolved) {
      const attr = describeVehicleImageSource(params.savedSideImageSource);
      return {
        url: resolved,
        record: existing,
        renderKey,
        imageSource: attr.source,
        priorityTier: attr.priorityTier,
        isRepresentative: attr.isRepresentative,
        representationNotice: attr.notice,
        verificationStatus:
          params.savedImageVerificationStatus &&
          isValidVehicleImageVerificationStatus(params.savedImageVerificationStatus)
            ? params.savedImageVerificationStatus
            : 'verified',
        createdAt: params.savedImageCreatedAt ?? existing.createdAt,
        generation: spec.generation || undefined,
      };
    }
  }

  // 2. Single-flight deduplication so concurrent mounts never generate/upload twice
  const flightKey = `${uid}:${vehicleId}:${renderKey}`;
  const inFlight = !params.forceRegenerate ? inFlightRenderUploads.get(flightKey) : undefined;
  if (inFlight) {
    const url = await inFlight;
    const attr = describeVehicleImageSource(params.savedSideImageSource);
    return {
      url,
      renderKey,
      imageSource: attr.source,
      priorityTier: attr.priorityTier,
      isRepresentative: attr.isRepresentative,
      representationNotice: attr.notice,
      verificationStatus:
        params.savedImageVerificationStatus &&
        isValidVehicleImageVerificationStatus(params.savedImageVerificationStatus)
          ? params.savedImageVerificationStatus
          : 'pending',
      createdAt: params.savedImageCreatedAt ?? undefined,
      generation: spec.generation || undefined,
    };
  }

  let createdRecord: StoredFileManifestRecord | undefined;
  let resolvedSource: VehicleImagePrioritySource = 'generic_silhouette';
  let resolvedVerificationStatus: VehicleImageVerificationStatus = 'representative_unverified';
  let resolvedCreatedAt = new Date().toISOString();
  const task = (async (): Promise<string | null> => {
    try {
      // Query centralized backend VehicleImageService (5-tier priority waterfall + server Sharp alpha + visual QA)
      let assetUrl = localPlan.assetPath;
      let paint: VehiclePaintTarget | null = localPlan.paint;
      let requiresColorTransfer = true;
      let requiresTransparencyCutout = true;

      if (typeof navigator === 'undefined' || navigator.onLine !== false) {
        try {
          const token = await getFirebaseBearerToken();
          const headers: Record<string, string> = {
            'Content-Type': 'application/json',
            ...(params.authHeaders ?? {}),
          };
          if (token && !headers.Authorization) {
            headers.Authorization = `Bearer ${token}`;
          }
          const resp = await fetch('/api/v1/vehicles/image/resolve', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              ...spec,
              plate: params.plate,
              vehicleId,
              forceRegenerate: params.forceRegenerate === true,
              userPhotoStoragePath:
                !params.forceRegenerate &&
                isUserProvidedVehiclePhoto(
                  params.savedSideImageSource,
                  params.savedSideImageStoragePath
                )
                  ? params.savedSideImageStoragePath
                  : null,
            }),
          });
          if (resp.ok) {
            const data = (await resp.json()) as {
              ok?: boolean;
              source?: string;
              assetUrl?: string;
              paint?: VehiclePaintTarget;
              requiresColorTransfer?: boolean;
              requiresTransparencyCutout?: boolean;
              verificationStatus?: VehicleImageVerificationStatus;
              createdAt?: string;
              resolvedAt?: string;
            };
            if (data?.ok && data.assetUrl) {
              assetUrl = data.assetUrl;
              paint = data.paint ?? localPlan.paint;
              requiresColorTransfer = data.requiresColorTransfer !== false;
              requiresTransparencyCutout = data.requiresTransparencyCutout !== false;
              if (isValidVehicleSideImageSource(data.source)) {
                resolvedSource = describeVehicleImageSource(data.source).source;
              }
              if (isValidVehicleImageVerificationStatus(data.verificationStatus)) {
                resolvedVerificationStatus = data.verificationStatus;
              }
              if (typeof data.createdAt === 'string' && data.createdAt) {
                resolvedCreatedAt = data.createdAt;
              } else if (typeof data.resolvedAt === 'string' && data.resolvedAt) {
                resolvedCreatedAt = data.resolvedAt;
              }
            }
          }
        } catch {
          // Gracefully fall back to Tier 5 generic studio silhouette
        }
      }

      const rendered = await renderCustomVehicleSideWebP({
        assetUrl,
        paint,
        requiresColorTransfer,
        requiresTransparencyCutout,
        maxDimension: 1200,
        quality: 0.92,
      });

      const uploaded = await uploadPrivateUserFile({
        uid,
        vehicleId,
        plate: params.plate,
        category: 'vehicle_side_render',
        file: rendered.blob,
        fileName: `${renderKey}.webp`,
        fileId: `render_${vehicleId}_${renderKey}`.slice(0, 96),
        renderKey,
        removeBackground: false, // already stripped to verified transparent alpha on server/canvas
        existingManifest: params.existingManifest,
      });
      createdRecord = uploaded.record;
      return uploaded.temporaryUrl;
    } catch {
      // Resilient fallback: optimize default asset so vehicle image never breaks offline
      resolvedSource = 'generic_silhouette';
      resolvedVerificationStatus = 'representative_unverified';
      try {
        const fallback = await optimizeImageToTransparentWebP(params.sourceAssetUrl, {
          removeBackground: true,
          maxDimension: 1200,
          quality: 0.88,
        });
        const uploaded = await uploadPrivateUserFile({
          uid,
          vehicleId,
          plate: params.plate,
          category: 'vehicle_side_render',
          file: fallback.blob,
          fileName: `${renderKey}.webp`,
          fileId: `render_${vehicleId}_${renderKey}`.slice(0, 96),
          renderKey,
          removeBackground: false,
          existingManifest: params.existingManifest,
        });
        createdRecord = uploaded.record;
        return uploaded.temporaryUrl;
      } catch {
        return null;
      }
    } finally {
      inFlightRenderUploads.delete(flightKey);
    }
  })();

  inFlightRenderUploads.set(flightKey, task);
  const url = await task;
  const attr = describeVehicleImageSource(resolvedSource);
  return {
    url,
    record: createdRecord,
    renderKey,
    imageSource: attr.source,
    priorityTier: attr.priorityTier,
    isRepresentative: attr.isRepresentative,
    representationNotice: attr.notice,
    verificationStatus: resolvedVerificationStatus,
    createdAt: resolvedCreatedAt,
    generation: spec.generation || undefined,
  };
}

export async function deletePrivateUserFile(params: {
  uid: string;
  fileId: string;
  storagePath: string;
  storageBackend?: StoredFileManifestRecord['storageBackend'];
  sha256Hex?: string;
}): Promise<void> {
  const { uid, fileId, storagePath, sha256Hex } = params;
  if (!isValidStoragePathForUser(storagePath, uid)) return;

  const cached = signedUrlCache.get(storagePath);
  if (cached?.isBlobUrl) {
    URL.revokeObjectURL(cached.url);
  }
  signedUrlCache.delete(storagePath);
  await deleteBlobFromBrowserCache(uid, storagePath, sha256Hex);

  if (params.storageBackend !== 'server_private_vault') {
    try {
      await deleteObject(storageRef(storage, storagePath));
    } catch {
      // ignore if already absent
    }
  } else {
    const token = await getFirebaseBearerToken();
    if (token) {
      await fetch(`/api/v1/storage/file?path=${encodeURIComponent(storagePath)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      }).catch(() => {});
    }
  }

  const docPath = `users/${uid}/files/${fileId}`;
  try {
    await deleteDoc(doc(db, 'users', uid, 'files', fileId));
  } catch (error) {
    try {
      handleFirestoreError(error, OperationType.DELETE, docPath);
    } catch {
      // ignore
    }
  }
}

export function clearInMemoryMediaUrlCache(): void {
  for (const entry of signedUrlCache.values()) {
    if (entry.isBlobUrl) {
      URL.revokeObjectURL(entry.url);
    }
  }
  signedUrlCache.clear();
  inFlightUrlLookups.clear();
  inFlightRenderUploads.clear();
}

/**
 * Erases ALL private cached images, renders, and PDFs from browser memory AND Cache API
 * when the user signs out, without touching cloud Storage objects.
 */
export async function purgePrivateMediaBrowserCache(): Promise<void> {
  clearInMemoryMediaUrlCache();
  if (typeof caches === 'undefined') return;
  try {
    await caches.delete(MEDIA_CACHE_NAME);
  } catch {
    // Ignore restricted cache environments
  }
}
