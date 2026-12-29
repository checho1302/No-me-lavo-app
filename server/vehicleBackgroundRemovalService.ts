import crypto from 'node:crypto';
import sharp from 'sharp';
import {
  flipVehicleImageHorizontally,
  removeBackgroundAndVerifyTransparency,
  verifyBufferTransparency,
  type AlphaVerificationReport,
  type SegmentationMethod,
} from './vehicleImageSegmentation.ts';

export type DetectedBackgroundKind =
  | 'transparent'
  | 'white'
  | 'gray'
  | 'black'
  | 'checkerboard'
  | 'scene_or_colored';

export interface VehicleImageTransparencyQualityReport {
  format: 'png' | 'webp' | 'jpeg' | 'other';
  supportsAlphaFormat: boolean;
  hasRealAlphaChannel: boolean;
  width: number;
  height: number;
  meetsMinResolution: boolean;
  detectedBackgroundKind: DetectedBackgroundKind;
  hasCheckerboardPattern: boolean;
  whiteHaloEdgeRatio: number;
  hasWhiteHalo: boolean;
  isCroppedAtEdge: boolean;
  subjectPreserved: boolean;
  alphaReport: AlphaVerificationReport;
  passesMandatoryTransparency: boolean;
  issues: string[];
}

export interface VehicleBackgroundRemovalOptions {
  outputFormat?: 'png' | 'webp';
  vehicleColorHint?: string;
  vehicleType?: 'carro' | 'moto';
  sourceProvider?:
    | 'user_photo'
    | 'manufacturer_official'
    | 'carimages_api'
    | 'authorized_catalog'
    | 'gemini_representative'
    | 'unknown';
  /** Override commercial license check in tests or explicitly licensed environments */
  allowLicensedModification?: boolean;
  /** Flip horizontally when visual verification reports vehicle facing right */
  flipToFaceLeft?: boolean;
  /** Bypass SHA-256 deduplication cache */
  bypassCache?: boolean;
  fetchImpl?: typeof fetch;
}

export interface VehicleBackgroundRemovalResult {
  ok: boolean;
  buffer: Buffer;
  mimeType: 'image/png' | 'image/webp' | 'image/jpeg';
  modified: boolean;
  blockedByLicense: boolean;
  reason?: string;
  cacheHit: boolean;
  inputSha256: string;
  segmentationMethod: SegmentationMethod | 'rembg_onnx_api' | 'sharp_dark_studio_cutout' | 'blocked_by_license';
  qualityReport: VehicleImageTransparencyQualityReport;
  alphaReport: AlphaVerificationReport;
}

const MIN_REQUIRED_WIDTH = 320;
const MIN_REQUIRED_HEIGHT = 180;
const MAX_CACHE_ENTRIES = 80;
const REMBG_TIMEOUT_MS = 25_000;

export function isCarImagesImageModificationAllowed(): boolean {
  return (process.env.CARIMAGES_ALLOW_IMAGE_MODIFICATION ?? '').trim().toLowerCase() === 'true';
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host === '::1' ||
      /^127\./.test(host) ||
      /^10\./.test(host) ||
      /^192\.168\./.test(host) ||
      /^169\.254\./.test(host) ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function isLightColoredVehicleHint(colorHint?: string): boolean {
  const norm = (colorHint ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  return /\b(blanco|blanca|perla|perlado|white|nieve|marfil|glaciar|plata|platead|silver)\b/.test(
    norm
  );
}

/**
 * Scans outer image border strips for classic fake-transparency checkerboard patterns
 * (alternating neutral white and light/medium gray squares along the perimeter).
 */
function detectBorderCheckerboard(
  rgba: Uint8Array,
  width: number,
  height: number
): boolean {
  if (width < 32 || height < 32) return false;
  const rowsToCheck = [2, 6, Math.max(0, height - 7), Math.max(0, height - 3)];
  let alternatingTransitions = 0;
  let neutralBorderSamples = 0;
  let lightNeutral = 0;
  let midGrayNeutral = 0;

  for (const y of rowsToCheck) {
    let prevBucket: 'light' | 'mid' | 'other' = 'other';
    for (let x = 2; x < width - 2; x += 4) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 200) {
        prevBucket = 'other';
        continue;
      }
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (chroma > 14) {
        prevBucket = 'other';
        continue;
      }
      neutralBorderSamples++;
      let bucket: 'light' | 'mid' | 'other' = 'other';
      if (lum >= 232) {
        bucket = 'light';
        lightNeutral++;
      } else if (lum >= 165 && lum <= 224) {
        bucket = 'mid';
        midGrayNeutral++;
      }
      if (
        (bucket === 'light' && prevBucket === 'mid') ||
        (bucket === 'mid' && prevBucket === 'light')
      ) {
        alternatingTransitions++;
      }
      prevBucket = bucket;
    }
  }

  return (
    neutralBorderSamples >= 24 &&
    lightNeutral >= 8 &&
    midGrayNeutral >= 8 &&
    alternatingTransitions >= 6
  );
}

/**
 * Classifies the visible border background when the border is NOT transparent.
 */
function classifyBorderBackgroundKind(
  rgba: Uint8Array,
  width: number,
  height: number,
  alphaReport: AlphaVerificationReport,
  hasCheckerboard: boolean
): DetectedBackgroundKind {
  if (alphaReport.transparentCornerCount >= 3 && alphaReport.transparentBorderRatio >= 0.7) {
    return 'transparent';
  }
  if (hasCheckerboard) {
    return 'checkerboard';
  }

  let opaqueBorderCount = 0;
  let whiteCount = 0;
  let grayCount = 0;
  let blackCount = 0;
  let coloredCount = 0;

  const stepX = Math.max(1, Math.floor(width / 80));
  const stepY = Math.max(1, Math.floor(height / 80));

  const inspect = (x: number, y: number) => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 40) return;
    opaqueBorderCount++;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    if (chroma <= 18) {
      if (lum >= 225) whiteCount++;
      else if (lum <= 34) blackCount++;
      else grayCount++;
    } else {
      coloredCount++;
    }
  };

  for (let x = 0; x < width; x += stepX) {
    inspect(x, 0);
    inspect(x, Math.min(height - 1, 2));
    inspect(x, height - 1);
    inspect(x, Math.max(0, height - 3));
  }
  for (let y = 0; y < height; y += stepY) {
    inspect(0, y);
    inspect(width - 1, y);
  }

  if (opaqueBorderCount === 0) return 'transparent';
  if (whiteCount / opaqueBorderCount >= 0.65) return 'white';
  if (blackCount / opaqueBorderCount >= 0.65) return 'black';
  if ((grayCount + whiteCount) / opaqueBorderCount >= 0.72 && coloredCount / opaqueBorderCount < 0.15) {
    return 'gray';
  }
  return 'scene_or_colored';
}

/**
 * Measures white-halo fringe pixels along the boundary between the transparent background
 * and the opaque vehicle contour, plus edge-clipping ratio.
 */
function measureEdgeHaloAndCropping(
  rgba: Uint8Array,
  width: number,
  height: number
): { whiteHaloEdgeRatio: number; isCroppedAtEdge: boolean } {
  let boundaryPixels = 0;
  let brightWhiteHaloPixels = 0;

  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const idx = (y * width + x) * 4;
      const a = rgba[idx + 3];
      if (a < 28) continue;

      const touchesTransparent =
        rgba[((y - 1) * width + x) * 4 + 3] < 16 ||
        rgba[((y + 1) * width + x) * 4 + 3] < 16 ||
        rgba[(y * width + (x - 1)) * 4 + 3] < 16 ||
        rgba[(y * width + (x + 1)) * 4 + 3] < 16;

      if (!touchesTransparent) continue;
      boundaryPixels++;

      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (lum >= 228 && chroma <= 16 && a >= 80) {
        brightWhiteHaloPixels++;
      }
    }
  }

  // Check if the opaque vehicle silhouette touches top/left/right outer frame heavily (cropped vehicle)
  let topOpaque = 0;
  let leftOpaque = 0;
  let rightOpaque = 0;
  for (let x = 0; x < width; x++) {
    if (rgba[x * 4 + 3] >= 200) topOpaque++;
  }
  for (let y = 0; y < height; y++) {
    if (rgba[y * width * 4 + 3] >= 200) leftOpaque++;
    if (rgba[(y * width + (width - 1)) * 4 + 3] >= 200) rightOpaque++;
  }

  const topTouch = topOpaque / Math.max(1, width);
  const leftTouch = leftOpaque / Math.max(1, height);
  const rightTouch = rightOpaque / Math.max(1, height);
  const isCroppedAtEdge = topTouch > 0.25 || leftTouch > 0.22 || rightTouch > 0.22;

  const whiteHaloEdgeRatio =
    boundaryPixels > 0 ? Number((brightWhiteHaloPixels / boundaryPixels).toFixed(4)) : 0;

  return { whiteHaloEdgeRatio, isCroppedAtEdge };
}

/**
 * Removes residual bright white fringe pixels along the immediate 1-2px contour adjacent
 * to transparent background without cutting into vehicle bodywork, rims, spokes, or mirrors.
 */
async function decontaminateWhiteHaloEdges(
  inputBuffer: Buffer,
  outputFormat: 'png' | 'webp',
  vehicleColorHint?: string
): Promise<Buffer> {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const rgba = new Uint8Array(data);
  const isLightCar = isLightColoredVehicleHint(vehicleColorHint);
  const lumCutoff = isLightCar ? 245 : 226;

  // Two gentle passes peel only 1px white fringe directly bordering alpha === 0
  for (let pass = 0; pass < 2; pass++) {
    const toClean: number[] = [];
    for (let y = 1; y < height - 1; y++) {
      for (let x = 1; x < width - 1; x++) {
        const pos = y * width + x;
        const idx = pos * 4;
        const a = rgba[idx + 3];
        if (a < 20) continue;

        const touchesZero =
          rgba[((y - 1) * width + x) * 4 + 3] <= 10 ||
          rgba[((y + 1) * width + x) * 4 + 3] <= 10 ||
          rgba[(y * width + (x - 1)) * 4 + 3] <= 10 ||
          rgba[(y * width + (x + 1)) * 4 + 3] <= 10;
        if (!touchesZero) continue;

        const r = rgba[idx];
        const g = rgba[idx + 1];
        const b = rgba[idx + 2];
        const chroma = Math.max(r, g, b) - Math.min(r, g, b);
        const lum = (r + g + b) / 3;
        if (lum >= lumCutoff && chroma <= 16) {
          toClean.push(pos);
        }
      }
    }

    for (const pos of toClean) {
      const idx = pos * 4;
      const a = rgba[idx + 3];
      if (a < 210 || pass === 0) {
        rgba[idx + 3] = 0;
      } else {
        rgba[idx + 3] = Math.round(a * 0.35);
      }
    }
  }

  const pipeline = sharp(Buffer.from(rgba), {
    raw: { width, height, channels: 4 },
  });

  return outputFormat === 'webp'
    ? pipeline.webp({ quality: 92, alphaQuality: 100, effort: 4 }).toBuffer()
    : pipeline.png({ compressionLevel: 8 }).toBuffer();
}

/**
 * Dedicated dark/black studio backdrop cutout: removes pure black edge-connected studio
 * backgrounds while stopping cleanly at higher-luminance bodywork, chrome rims, and tire sidewalls.
 */
async function removeBlackStudioBackdrop(
  inputBuffer: Buffer,
  outputFormat: 'png' | 'webp'
): Promise<Buffer> {
  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const total = width * height;
  const rgba = new Uint8Array(data);
  const visited = new Uint8Array(total);
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const isPureBlackBackdrop = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    if (rgba[idx + 3] < 20) return true;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    return lum <= 22 && chroma <= 10;
  };

  const enqueue = (x: number, y: number) => {
    const pos = y * width + x;
    if (visited[pos]) return;
    if (!isPureBlackBackdrop(x, y)) return;
    visited[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < width; x++) {
    enqueue(x, 0);
    enqueue(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    enqueue(0, y);
    enqueue(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;
    rgba[pos * 4 + 3] = 0;

    if (x > 0) enqueue(x - 1, y);
    if (x + 1 < width) enqueue(x + 1, y);
    if (y > 0) enqueue(x, y - 1);
    if (y + 1 < height) enqueue(x, y + 1);
  }

  const pipeline = sharp(Buffer.from(rgba), {
    raw: { width, height, channels: 4 },
  });

  return outputFormat === 'webp'
    ? pipeline.webp({ quality: 92, alphaQuality: 100, effort: 4 }).toBuffer()
    : pipeline.png({ compressionLevel: 8 }).toBuffer();
}

async function tryRembgOnnxProvider(
  inputBuffer: Buffer,
  fetchImpl: typeof fetch
): Promise<Buffer | null> {
  const endpoint = (process.env.REMBG_ONNX_API_URL ?? '').trim();
  if (!endpoint || !isSafeHttpsUrl(endpoint)) return null;

  const apiKey = (process.env.REMBG_ONNX_API_KEY ?? process.env.VEHICLE_BG_REMOVAL_API_KEY ?? '').trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REMBG_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/octet-stream',
      Accept: 'image/png,image/webp',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
      headers['X-Api-Key'] = apiKey;
    }

    const res = await fetchImpl(endpoint, {
      method: 'POST',
      headers,
      body: new Uint8Array(inputBuffer),
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') ?? '').toLowerCase();
    if (!ct.includes('image/png') && !ct.includes('image/webp')) return null;
    const arr = await res.arrayBuffer();
    if (arr.byteLength < 256 || arr.byteLength > 15 * 1024 * 1024) return null;
    return Buffer.from(arr);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export class VehicleBackgroundRemovalService {
  private readonly cache = new Map<string, VehicleBackgroundRemovalResult>();

  /**
   * Deep pixel-level inspection of any vehicle image buffer.
   * Verifies real alpha transparency, PNG/WebP format, resolution, absence of checkerboard
   * pseudo-transparency, solid white/gray/black/scene backgrounds, white halo fringe, and cropping.
   */
  async inspectImageTransparencyAndQuality(
    buffer: Buffer,
    options?: { vehicleColorHint?: string }
  ): Promise<VehicleImageTransparencyQualityReport> {
    const metadata = await sharp(buffer).metadata();
    const rawFormat = (metadata.format ?? '').toLowerCase();
    const format: VehicleImageTransparencyQualityReport['format'] =
      rawFormat === 'png'
        ? 'png'
        : rawFormat === 'webp'
          ? 'webp'
          : rawFormat === 'jpeg' || rawFormat === 'jpg'
            ? 'jpeg'
            : 'other';
    const supportsAlphaFormat = format === 'png' || format === 'webp';

    const alphaReport = await verifyBufferTransparency(buffer);
    const { data, info } = await sharp(buffer)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const rgba = new Uint8Array(data);
    const hasCheckerboardPattern = detectBorderCheckerboard(rgba, info.width, info.height);
    const detectedBackgroundKind = classifyBorderBackgroundKind(
      rgba,
      info.width,
      info.height,
      alphaReport,
      hasCheckerboardPattern
    );
    const { whiteHaloEdgeRatio, isCroppedAtEdge } = measureEdgeHaloAndCropping(
      rgba,
      info.width,
      info.height
    );

    const isLightVehicle = isLightColoredVehicleHint(options?.vehicleColorHint);
    const haloThreshold = isLightVehicle ? 0.4 : 0.18;
    const hasWhiteHalo =
      detectedBackgroundKind === 'transparent' && whiteHaloEdgeRatio > haloThreshold;
    const meetsMinResolution =
      info.width >= MIN_REQUIRED_WIDTH && info.height >= MIN_REQUIRED_HEIGHT;
    const subjectPreserved =
      alphaReport.opaqueSubjectRatio >= 0.04 && alphaReport.opaqueSubjectRatio <= 0.94;
    const hasRealAlphaChannel =
      alphaReport.hasAlphaChannel &&
      (alphaReport.transparentCornerCount > 0 || alphaReport.transparentBorderRatio > 0.05);

    const issues: string[] = [];
    if (!supportsAlphaFormat) {
      issues.push(`Formato ${rawFormat || 'desconocido'} no soporta transparencia real (se requiere PNG o WebP).`);
    }
    if (!hasRealAlphaChannel || !alphaReport.verifiedTransparent) {
      issues.push('La imagen no posee canal alfa transparente real.');
    }
    if (hasCheckerboardPattern) {
      issues.push('Se detectó patrón de cuadrícula (falsa transparencia) en el fondo.');
    } else if (detectedBackgroundKind !== 'transparent') {
      issues.push(`Se detectó fondo visible (${detectedBackgroundKind}) en lugar de fondo transparente.`);
    }
    if (hasWhiteHalo) {
      issues.push(`Se detectó halo blanco residual en el contorno (${Math.round(whiteHaloEdgeRatio * 100)}%).`);
    }
    if (!meetsMinResolution) {
      issues.push(`Resolución insuficiente (${info.width}x${info.height}, mínimo ${MIN_REQUIRED_WIDTH}x${MIN_REQUIRED_HEIGHT}).`);
    }
    if (isCroppedAtEdge && detectedBackgroundKind === 'transparent') {
      issues.push('El vehículo aparece recortado en los bordes de la imagen.');
    }
    if (!subjectPreserved) {
      issues.push('El sujeto vehicular no está correctamente preservado en la silueta.');
    }

    const passesMandatoryTransparency =
      supportsAlphaFormat &&
      hasRealAlphaChannel &&
      alphaReport.verifiedTransparent &&
      !hasCheckerboardPattern &&
      detectedBackgroundKind === 'transparent' &&
      !hasWhiteHalo &&
      meetsMinResolution &&
      subjectPreserved &&
      !isCroppedAtEdge;

    return {
      format,
      supportsAlphaFormat,
      hasRealAlphaChannel,
      width: info.width,
      height: info.height,
      meetsMinResolution,
      detectedBackgroundKind,
      hasCheckerboardPattern,
      whiteHaloEdgeRatio,
      hasWhiteHalo,
      isCroppedAtEdge,
      subjectPreserved,
      alphaReport,
      passesMandatoryTransparency,
      issues,
    };
  }

  /**
   * Processes a vehicle image to enforce mandatory transparent background while:
   * - Caching by SHA-256 input hash to prevent redundant background removal.
   * - Respecting CarImages API commercial license terms before modifying CarImages binaries.
   * - Preserving vehicle mirrors, tires, rims, handlebars, spokes, fenders, and original contours.
   */
  async processVehicleImageBackground(
    inputBuffer: Buffer,
    options?: VehicleBackgroundRemovalOptions
  ): Promise<VehicleBackgroundRemovalResult> {
    const outputFormat = options?.outputFormat ?? 'png';
    const outputMime: 'image/png' | 'image/webp' =
      outputFormat === 'webp' ? 'image/webp' : 'image/png';
    const inputSha256 = crypto.createHash('sha256').update(inputBuffer).digest('hex');
    const cacheKey = `${inputSha256}|${outputFormat}|${options?.flipToFaceLeft ? 'flip' : 'orig'}|${options?.sourceProvider ?? 'unknown'}|${options?.allowLicensedModification ? 'lic1' : 'lic0'}`;

    if (!options?.bypassCache) {
      const cached = this.cache.get(cacheKey);
      if (cached) {
        return { ...cached, cacheHit: true };
      }
    }

    const initialReport = await this.inspectImageTransparencyAndQuality(inputBuffer, {
      vehicleColorHint: options?.vehicleColorHint,
    });

    // 1. If already compliant with native real transparency, preserve without re-segmenting
    if (initialReport.passesMandatoryTransparency) {
      let finalBuf = inputBuffer;
      let modified = false;
      if (options?.flipToFaceLeft) {
        finalBuf = await flipVehicleImageHorizontally(finalBuf, outputFormat);
        modified = true;
      } else if (initialReport.format !== outputFormat) {
        finalBuf =
          outputFormat === 'webp'
            ? await sharp(finalBuf).webp({ quality: 92, alphaQuality: 100 }).toBuffer()
            : await sharp(finalBuf).png({ compressionLevel: 8 }).toBuffer();
      }
      const finalReport = modified
        ? await this.inspectImageTransparencyAndQuality(finalBuf, {
            vehicleColorHint: options?.vehicleColorHint,
          })
        : initialReport;

      const res: VehicleBackgroundRemovalResult = {
        ok: true,
        buffer: finalBuf,
        mimeType: outputMime,
        modified,
        blockedByLicense: false,
        cacheHit: false,
        inputSha256,
        segmentationMethod: 'native_alpha',
        qualityReport: finalReport,
        alphaReport: finalReport.alphaReport,
      };
      this.setCache(cacheKey, res);
      return res;
    }

    // 2. Commercial license gate for CarImages API assets before modifying binary pixels
    if (options?.sourceProvider === 'carimages_api') {
      const allowed = options.allowLicensedModification ?? isCarImagesImageModificationAllowed();
      if (!allowed) {
        const res: VehicleBackgroundRemovalResult = {
          ok: false,
          buffer: inputBuffer,
          mimeType:
            initialReport.format === 'webp'
              ? 'image/webp'
              : initialReport.format === 'jpeg'
                ? 'image/jpeg'
                : 'image/png',
          modified: false,
          blockedByLicense: true,
          reason: 'carimages_modification_not_licensed',
          cacheHit: false,
          inputSha256,
          segmentationMethod: 'blocked_by_license',
          qualityReport: initialReport,
          alphaReport: initialReport.alphaReport,
        };
        this.setCache(cacheKey, res);
        return res;
      }
    }

    // 3. Optional external rembg / ONNX segmentation provider
    const fetchImpl = options?.fetchImpl ?? fetch;
    let workingBuffer: Buffer | null = null;
    let segmentationMethod: VehicleBackgroundRemovalResult['segmentationMethod'] =
      'sharp_border_matte';

    const rembgBuf = await tryRembgOnnxProvider(inputBuffer, fetchImpl);
    if (rembgBuf) {
      const rembgCheck = await verifyBufferTransparency(rembgBuf);
      if (rembgCheck.verifiedTransparent) {
        workingBuffer = rembgBuf;
        segmentationMethod = 'rembg_onnx_api';
      }
    }

    // 4. Dark/black studio backdrop path (without eroding tires/spokes)
    if (!workingBuffer && initialReport.detectedBackgroundKind === 'black') {
      const blackCutout = await removeBlackStudioBackdrop(inputBuffer, outputFormat);
      const blackCheck = await verifyBufferTransparency(blackCutout);
      if (blackCheck.verifiedTransparent) {
        workingBuffer = blackCutout;
        segmentationMethod = 'sharp_dark_studio_cutout';
      }
    }

    // 5. Primary upgraded Sharp edge-seeded segmentation (handles white, gray, checkerboard, pockets)
    if (!workingBuffer) {
      const segmented = await removeBackgroundAndVerifyTransparency(inputBuffer, {
        outputFormat,
        vehicleColorHint: options?.vehicleColorHint,
        fetchFn: fetchImpl,
      });
      workingBuffer = segmented.buffer;
      segmentationMethod = segmented.segmentationMethod;
    }

    // 6. White-halo edge decontamination pass when bright fringe remains
    let postReport = await this.inspectImageTransparencyAndQuality(workingBuffer, {
      vehicleColorHint: options?.vehicleColorHint,
    });
    if (postReport.hasWhiteHalo) {
      workingBuffer = await decontaminateWhiteHaloEdges(
        workingBuffer,
        outputFormat,
        options?.vehicleColorHint
      );
      postReport = await this.inspectImageTransparencyAndQuality(workingBuffer, {
        vehicleColorHint: options?.vehicleColorHint,
      });
    }

    // 7. Optional left-facing normalization
    if (options?.flipToFaceLeft) {
      workingBuffer = await flipVehicleImageHorizontally(workingBuffer, outputFormat);
      postReport = await this.inspectImageTransparencyAndQuality(workingBuffer, {
        vehicleColorHint: options?.vehicleColorHint,
      });
    }

    const result: VehicleBackgroundRemovalResult = {
      ok: postReport.alphaReport.verifiedTransparent,
      buffer: workingBuffer,
      mimeType: outputMime,
      modified: true,
      blockedByLicense: false,
      cacheHit: false,
      inputSha256,
      segmentationMethod,
      qualityReport: postReport,
      alphaReport: postReport.alphaReport,
    };
    this.setCache(cacheKey, result);
    return result;
  }

  private setCache(key: string, value: VehicleBackgroundRemovalResult): void {
    if (this.cache.size >= MAX_CACHE_ENTRIES) {
      const oldest = this.cache.keys().next().value;
      if (oldest) this.cache.delete(oldest);
    }
    this.cache.set(key, value);
  }

  clearCache(): void {
    this.cache.clear();
  }
}

export const vehicleBackgroundRemovalService = new VehicleBackgroundRemovalService();
