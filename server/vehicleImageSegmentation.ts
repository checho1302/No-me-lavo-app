import sharp from 'sharp';

export interface AlphaVerificationReport {
  format: 'png' | 'webp' | 'other';
  width: number;
  height: number;
  hasAlphaChannel: boolean;
  transparentCornerCount: number;
  transparentBorderRatio: number;
  opaqueSubjectRatio: number;
  isCroppedAtEdge: boolean;
  verifiedTransparent: boolean;
}

export type SegmentationMethod =
  | 'native_alpha'
  | 'external_segmentation'
  | 'sharp_border_matte';

export interface BackgroundRemovalResult {
  buffer: Buffer;
  mimeType: 'image/png' | 'image/webp';
  alphaReport: AlphaVerificationReport;
  segmentationMethod: SegmentationMethod;
}

export interface BackgroundRemovalOptions {
  outputFormat?: 'png' | 'webp';
  maxDimension?: number;
  trimMarginRatio?: number;
  vehicleColorHint?: string;
  externalBgRemovalUrl?: string;
  externalBgRemovalApiKey?: string;
  fetchFn?: typeof fetch;
}

interface RgbCluster {
  r: number;
  g: number;
  b: number;
  count: number;
  isNeutral: boolean;
  lum: number;
}

function clampByte(v: number): number {
  return Math.max(0, Math.min(255, Math.round(v)));
}

function colorDist(
  r1: number,
  g1: number,
  b1: number,
  r2: number,
  g2: number,
  b2: number
): number {
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^(127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.)/.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Inspects an encoded image buffer at the pixel level to verify whether it has
 * a genuine alpha channel, transparent corners/border, visible subject, and no cropping.
 */
export async function verifyBufferTransparency(
  inputBuffer: Buffer
): Promise<AlphaVerificationReport> {
  const meta = await sharp(inputBuffer).metadata();
  const format: 'png' | 'webp' | 'other' =
    meta.format === 'png' ? 'png' : meta.format === 'webp' ? 'webp' : 'other';
  const hasAlphaChannel = Boolean(meta.hasAlpha);

  const { data, info } = await sharp(inputBuffer)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  if (width < 4 || height < 4) {
    return {
      format,
      width,
      height,
      hasAlphaChannel,
      transparentCornerCount: 0,
      transparentBorderRatio: 0,
      opaqueSubjectRatio: 0,
      isCroppedAtEdge: false,
      verifiedTransparent: false,
    };
  }

  // Check 4 corner 4x4 patches
  const patchSize = Math.max(1, Math.min(4, Math.floor(Math.min(width, height) / 8)));
  const cornerOrigins: Array<[number, number]> = [
    [0, 0],
    [width - patchSize, 0],
    [0, height - patchSize],
    [width - patchSize, height - patchSize],
  ];
  let transparentCornerCount = 0;
  for (const [ox, oy] of cornerOrigins) {
    let alphaSum = 0;
    let count = 0;
    for (let dy = 0; dy < patchSize; dy++) {
      for (let dx = 0; dx < patchSize; dx++) {
        const idx = ((oy + dy) * width + (ox + dx)) * 4;
        alphaSum += data[idx + 3];
        count++;
      }
    }
    if (count > 0 && alphaSum / count < 20) {
      transparentCornerCount++;
    }
  }

  // Check full perimeter border transparency + edge cropping
  let borderTotal = 0;
  let borderTransparent = 0;
  let edgeOpaqueLeft = 0;
  let edgeOpaqueRight = 0;
  let edgeOpaqueTop = 0;
  let edgeOpaqueBottom = 0;

  for (let x = 0; x < width; x++) {
    const topA = data[x * 4 + 3];
    const botA = data[((height - 1) * width + x) * 4 + 3];
    borderTotal += 2;
    if (topA < 24) borderTransparent++;
    if (botA < 24) borderTransparent++;
    if (topA >= 200) edgeOpaqueTop++;
    if (botA >= 200) edgeOpaqueBottom++;
  }
  for (let y = 1; y < height - 1; y++) {
    const leftA = data[y * width * 4 + 3];
    const rightA = data[(y * width + (width - 1)) * 4 + 3];
    borderTotal += 2;
    if (leftA < 24) borderTransparent++;
    if (rightA < 24) borderTransparent++;
    if (leftA >= 200) edgeOpaqueLeft++;
    if (rightA >= 200) edgeOpaqueRight++;
  }

  // Count opaque subject pixels across canvas
  let opaqueCount = 0;
  const totalPixels = width * height;
  for (let i = 0; i < totalPixels; i++) {
    if (data[i * 4 + 3] >= 180) {
      opaqueCount++;
    }
  }

  const transparentBorderRatio = borderTotal > 0 ? borderTransparent / borderTotal : 0;
  const opaqueSubjectRatio = totalPixels > 0 ? opaqueCount / totalPixels : 0;
  const isCroppedAtEdge =
    edgeOpaqueLeft > height * 0.18 ||
    edgeOpaqueRight > height * 0.18 ||
    edgeOpaqueTop > width * 0.18 ||
    edgeOpaqueBottom > width * 0.25;

  const verifiedTransparent =
    hasAlphaChannel &&
    (format === 'png' || format === 'webp') &&
    transparentCornerCount >= 3 &&
    transparentBorderRatio >= 0.72 &&
    opaqueSubjectRatio >= 0.025 &&
    opaqueSubjectRatio <= 0.94;

  return {
    format,
    width,
    height,
    hasAlphaChannel,
    transparentCornerCount,
    transparentBorderRatio: Number(transparentBorderRatio.toFixed(4)),
    opaqueSubjectRatio: Number(opaqueSubjectRatio.toFixed(4)),
    isCroppedAtEdge,
    verifiedTransparent,
  };
}

/**
 * Samples the border of an image and clusters dominant background colors (up to 4 clusters),
 * also detecting AI-generated checkerboard pseudo-transparency along the top edge.
 */
function sampleBorderClusters(
  data: Buffer,
  width: number,
  height: number
): { clusters: RgbCluster[]; hasCheckerboardHint: boolean } {
  const clusters: RgbCluster[] = [];
  const stepX = Math.max(1, Math.floor(width / 80));
  const stepY = Math.max(1, Math.floor(height / 80));

  const addSample = (x: number, y: number, weight = 1) => {
    const idx = (y * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const a = data[idx + 3];
    if (a < 24) return;

    let bestCluster: RgbCluster | null = null;
    let bestDist = Infinity;
    for (const c of clusters) {
      const d = colorDist(r, g, b, c.r, c.g, c.b);
      if (d < 22 && d < bestDist) {
        bestDist = d;
        bestCluster = c;
      }
    }
    if (bestCluster) {
      const total = bestCluster.count + weight;
      bestCluster.r = (bestCluster.r * bestCluster.count + r * weight) / total;
      bestCluster.g = (bestCluster.g * bestCluster.count + g * weight) / total;
      bestCluster.b = (bestCluster.b * bestCluster.count + b * weight) / total;
      bestCluster.count = total;
      const maxC = Math.max(bestCluster.r, bestCluster.g, bestCluster.b);
      const minC = Math.min(bestCluster.r, bestCluster.g, bestCluster.b);
      bestCluster.isNeutral = maxC - minC <= 18;
      bestCluster.lum = (bestCluster.r + bestCluster.g + bestCluster.b) / 3;
    } else if (clusters.length < 12) {
      const maxC = Math.max(r, g, b);
      const minC = Math.min(r, g, b);
      clusters.push({
        r,
        g,
        b,
        count: weight,
        isNeutral: maxC - minC <= 18,
        lum: (r + g + b) / 3,
      });
    }
  };

  // Prioritize corners strongly
  const cornerMargin = Math.max(2, Math.min(8, Math.floor(Math.min(width, height) / 20)));
  for (let dy = 0; dy < cornerMargin; dy++) {
    for (let dx = 0; dx < cornerMargin; dx++) {
      addSample(dx, dy, 3);
      addSample(width - 1 - dx, dy, 3);
      addSample(dx, height - 1 - dy, 3);
      addSample(width - 1 - dx, height - 1 - dy, 3);
    }
  }

  for (let x = 0; x < width; x += stepX) {
    addSample(x, 0, 1);
    addSample(x, Math.min(height - 1, 2), 1);
    addSample(x, height - 1, 1);
  }
  for (let y = 0; y < height; y += stepY) {
    addSample(0, y, 1);
    addSample(width - 1, y, 1);
  }

  clusters.sort((a, b) => b.count - a.count);

  // Detect checkerboard pseudo-transparency (alternating neutral light-gray ~190-218 and white ~242-255)
  let checkerboardTransitions = 0;
  let prevState = 0; // 1 = white, 2 = light-gray
  const scanY = Math.min(height - 1, 4);
  for (let x = 0; x < width; x += 2) {
    const idx = (scanY * width + x) * 4;
    const r = data[idx];
    const g = data[idx + 1];
    const b = data[idx + 2];
    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (r + g + b) / 3;
    const state =
      chroma <= 10 && lum >= 240 ? 1 : chroma <= 10 && lum >= 180 && lum <= 228 ? 2 : 0;
    if (state !== 0 && prevState !== 0 && state !== prevState) {
      checkerboardTransitions++;
    }
    if (state !== 0) prevState = state;
  }
  const hasCheckerboardHint = checkerboardTransitions >= 6;

  const topClusters = clusters.slice(0, 4);
  if (hasCheckerboardHint) {
    topClusters.push(
      { r: 255, g: 255, b: 255, count: 100, isNeutral: true, lum: 255 },
      { r: 204, g: 204, b: 204, count: 100, isNeutral: true, lum: 204 }
    );
  }

  return { clusters: topClusters, hasCheckerboardHint };
}

/**
 * Encodes an RGBA raw pixel buffer with safe 4% transparent margin around the subject
 * (so wheels, mirrors, handlebars, and bumpers are NEVER cropped) into PNG or WebP.
 */
async function encodeTrimmedTransparentRgba(
  rgba: Buffer,
  width: number,
  height: number,
  outputFormat: 'png' | 'webp',
  trimMarginRatio: number
): Promise<Buffer> {
  // Find tight bounding box of visible subject pixels (alpha >= 16)
  let minX = width;
  let minY = height;
  let maxX = -1;
  let maxY = -1;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = rgba[(y * width + x) * 4 + 3];
      if (a >= 16) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  let pipeline = sharp(rgba, {
    raw: { width, height, channels: 4 },
  });

  if (maxX > minX + 8 && maxY > minY + 8) {
    const subjW = maxX - minX + 1;
    const subjH = maxY - minY + 1;
    const safeRatio = Math.max(0.02, Math.min(0.12, trimMarginRatio));
    const padX = Math.max(6, Math.round(subjW * safeRatio));
    const padY = Math.max(6, Math.round(subjH * safeRatio));

    pipeline = pipeline
      .extract({
        left: minX,
        top: minY,
        width: subjW,
        height: subjH,
      })
      .extend({
        top: padY,
        bottom: padY,
        left: padX,
        right: padX,
        background: { r: 0, g: 0, b: 0, alpha: 0 },
      });
  }

  if (outputFormat === 'webp') {
    return pipeline
      .webp({ quality: 92, alphaQuality: 100, effort: 5 })
      .toBuffer();
  }
  return pipeline
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer();
}

/**
 * Pure server-side background removal & alpha-channel matte processor powered by Sharp:
 * 1. Preserves native alpha if already genuinely transparent (while applying safe-margin trim).
 * 2. Optionally calls an authorized external segmentation endpoint when configured.
 * 3. Otherwise runs multi-seed border color clustering + edge-seeded flood fill +
 *    enclosed interior wheel/frame/handlebar gap cutout + anti-aliased edge feathering &
 *    spill decontamination + 4% safe breathing margin trim -> guaranteed RGBA PNG/WebP.
 */
export async function removeBackgroundAndVerifyTransparency(
  inputBuffer: Buffer,
  options: BackgroundRemovalOptions = {}
): Promise<BackgroundRemovalResult> {
  const outputFormat = options.outputFormat === 'webp' ? 'webp' : 'png';
  const mimeType: 'image/png' | 'image/webp' =
    outputFormat === 'webp' ? 'image/webp' : 'image/png';
  const maxDimension = Math.max(256, Math.min(2048, options.maxDimension ?? 1280));
  const trimMarginRatio = options.trimMarginRatio ?? 0.04;

  // 1. Check if input is already genuinely transparent
  const initialReport = await verifyBufferTransparency(inputBuffer);
  if (initialReport.verifiedTransparent) {
    const { data, info } = await sharp(inputBuffer)
      .resize({ width: maxDimension, height: maxDimension, fit: 'inside', withoutEnlargement: true })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    const outBuf = await encodeTrimmedTransparentRgba(
      data,
      info.width,
      info.height,
      outputFormat,
      trimMarginRatio
    );
    const finalReport = await verifyBufferTransparency(outBuf);
    return {
      buffer: outBuf,
      mimeType,
      alphaReport: finalReport,
      segmentationMethod: 'native_alpha',
    };
  }

  // 2. Optional external AI segmentation API (if explicitly configured via env/options)
  const extUrl = (options.externalBgRemovalUrl ?? process.env.VEHICLE_BG_REMOVAL_API_URL ?? '').trim();
  const extKey = (options.externalBgRemovalApiKey ?? process.env.VEHICLE_BG_REMOVAL_API_KEY ?? '').trim();
  if (extUrl && isSafeHttpsUrl(extUrl)) {
    try {
      const fetchImpl = options.fetchFn ?? fetch;
      const form = new FormData();
      form.append(
        'image_file',
        new Blob([new Uint8Array(inputBuffer)], { type: 'image/png' }),
        'vehicle.png'
      );
      const headers: Record<string, string> = {};
      if (extKey) {
        headers['X-Api-Key'] = extKey;
        headers.Authorization = `Bearer ${extKey}`;
      }
      const resp = await fetchImpl(extUrl, {
        method: 'POST',
        headers,
        body: form,
      });
      if (resp.ok) {
        const extBuf = Buffer.from(await resp.arrayBuffer());
        const extReport = await verifyBufferTransparency(extBuf);
        if (extReport.verifiedTransparent) {
          const { data, info } = await sharp(extBuf)
            .resize({
              width: maxDimension,
              height: maxDimension,
              fit: 'inside',
              withoutEnlargement: true,
            })
            .ensureAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          const outBuf = await encodeTrimmedTransparentRgba(
            data,
            info.width,
            info.height,
            outputFormat,
            trimMarginRatio
          );
          const finalReport = await verifyBufferTransparency(outBuf);
          return {
            buffer: outBuf,
            mimeType,
            alphaReport: finalReport,
            segmentationMethod: 'external_segmentation',
          };
        }
      }
    } catch {
      // Fall through cleanly to local sharp segmentation
    }
  }

  // 3. Built-in high-precision Sharp border-cluster flood-fill + enclosed gap cutout
  const { data, info } = await sharp(inputBuffer)
    .resize({ width: maxDimension, height: maxDimension, fit: 'inside', withoutEnlargement: true })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const width = info.width;
  const height = info.height;
  const total = width * height;
  const rgba = Buffer.from(data);

  const { clusters, hasCheckerboardHint } = sampleBorderClusters(rgba, width, height);
  const colorHintLower = String(options.vehicleColorHint ?? '').toLowerCase();
  const isLightColoredVehicle = /\b(blanco|blanca|perla|plata|plateado|beige|crema|white|silver)\b/.test(
    colorHintLower
  );

  // Primary background distance threshold — slightly tighter for white/silver vehicles
  const primaryTolerance = hasCheckerboardHint
    ? 44
    : isLightColoredVehicle
      ? 26
      : 38;
  const softFeatherMargin = isLightColoredVehicle ? 14 : 22;

  const minDistanceToBg = (r: number, g: number, b: number): number => {
    let best = Infinity;
    for (let i = 0; i < clusters.length; i++) {
      const c = clusters[i];
      const d = colorDist(r, g, b, c.r, c.g, c.b);
      if (d < best) best = d;
    }
    return best;
  };

  // Determine whether all dominant border clusters are bright neutral studio backdrop (white/light gray)
  const isStudioNeutralBackdrop =
    clusters.length > 0 && clusters[0].isNeutral && clusters[0].lum >= 185;

  const isBgCandidate = (x: number, y: number): boolean => {
    const idx = (y * width + x) * 4;
    const a = rgba[idx + 3];
    if (a < 24) return true;
    const r = rgba[idx];
    const g = rgba[idx + 1];
    const b = rgba[idx + 2];
    const d = minDistanceToBg(r, g, b);
    if (d <= primaryTolerance) return true;

    const chroma = Math.max(r, g, b) - Math.min(r, g, b);
    const lum = (r + g + b) / 3;

    // Handle subtle studio gradient / soft light-gray floor beneath the vehicle (never eat dark rubber tires lum < 92)
    if (isStudioNeutralBackdrop && chroma <= 16) {
      if (lum >= (isLightColoredVehicle ? 240 : 216)) return true;
      if (y >= Math.floor(height * 0.74) && lum >= 130 && chroma <= 14) {
        return true;
      }
    }
    return false;
  };

  // 3A. Edge-seeded BFS flood fill from all 4 borders
  const bgMask = new Uint8Array(total); // 0 = subject, 1 = background
  const queue = new Int32Array(total);
  let head = 0;
  let tail = 0;

  const seed = (x: number, y: number) => {
    const pos = y * width + x;
    if (bgMask[pos]) return;
    if (!isBgCandidate(x, y)) return;
    bgMask[pos] = 1;
    queue[tail++] = pos;
  };

  for (let x = 0; x < width; x++) {
    seed(x, 0);
    seed(x, height - 1);
  }
  for (let y = 1; y < height - 1; y++) {
    seed(0, y);
    seed(width - 1, y);
  }

  while (head < tail) {
    const pos = queue[head++];
    const x = pos % width;
    const y = (pos - x) / width;

    if (x > 0) seed(x - 1, y);
    if (x + 1 < width) seed(x + 1, y);
    if (y > 0) seed(x, y - 1);
    if (y + 1 < height) seed(x, y + 1);
  }

  // 3B. Enclosed interior background pocket removal (motorcycle frame/spokes/handlebars, car wheel wells)
  // Only cut enclosed pockets that tightly match the primary neutral studio backdrop and are bounded in size.
  if (isStudioNeutralBackdrop && clusters.length > 0) {
    const interiorVisited = new Uint8Array(total);
    const compBuf = new Int32Array(total);
    const interiorTol = isLightColoredVehicle ? 16 : 24;
    const maxInteriorPocketPixels = Math.floor(total * 0.08);
    const minInteriorPocketPixels = 8;

    const matchesTightStudioBg = (pos: number): boolean => {
      if (bgMask[pos]) return false;
      const idx = pos * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const chroma = Math.max(r, g, b) - Math.min(r, g, b);
      const lum = (r + g + b) / 3;
      if (chroma > 14 || lum < 192) return false;
      return minDistanceToBg(r, g, b) <= interiorTol;
    };

    for (let y = 2; y < height - 2; y++) {
      for (let x = 2; x < width - 2; x++) {
        const startPos = y * width + x;
        if (bgMask[startPos] || interiorVisited[startPos]) continue;
        if (!matchesTightStudioBg(startPos)) continue;

        let cHead = 0;
        let cTail = 0;
        let darkBoundaryHits = 0;
        let boundaryHits = 0;
        interiorVisited[startPos] = 1;
        compBuf[cTail++] = startPos;

        while (cHead < cTail) {
          const p = compBuf[cHead++];
          const px = p % width;
          const py = (p - px) / width;
          const neighbors = [
            px > 0 ? p - 1 : -1,
            px + 1 < width ? p + 1 : -1,
            py > 0 ? p - width : -1,
            py + 1 < height ? p + width : -1,
          ];
          for (let k = 0; k < 4; k++) {
            const np = neighbors[k];
            if (np < 0) continue;
            if (bgMask[np]) continue;
            if (interiorVisited[np]) continue;
            if (matchesTightStudioBg(np)) {
              interiorVisited[np] = 1;
              compBuf[cTail++] = np;
            } else {
              boundaryHits++;
              const nIdx = np * 4;
              const nLum = (rgba[nIdx] + rgba[nIdx + 1] + rgba[nIdx + 2]) / 3;
              if (nLum < 165) darkBoundaryHits++;
            }
          }
        }

        // Convert to transparent when bounded pocket is surrounded by darker structure (spokes, frame, mirrors, undercarriage)
        const darkRatio = boundaryHits > 0 ? darkBoundaryHits / boundaryHits : 0;
        if (
          cTail >= minInteriorPocketPixels &&
          cTail <= maxInteriorPocketPixels &&
          (darkRatio >= 0.45 || hasCheckerboardHint)
        ) {
          for (let i = 0; i < cTail; i++) {
            bgMask[compBuf[i]] = 1;
          }
        }
      }
    }
  }

  // 3C. Apply alpha transparency + 1px anti-aliased edge feathering & background spill decontamination
  for (let i = 0; i < total; i++) {
    if (bgMask[i]) {
      rgba[i * 4 + 3] = 0;
    }
  }

  const primaryBg = clusters[0] ?? { r: 255, g: 255, b: 255 };
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const pos = y * width + x;
      if (bgMask[pos]) continue;

      // Check if adjacent to background
      const touchesBg =
        bgMask[pos - 1] === 1 ||
        bgMask[pos + 1] === 1 ||
        bgMask[pos - width] === 1 ||
        bgMask[pos + width] === 1;
      if (!touchesBg) continue;

      const idx = pos * 4;
      const r = rgba[idx];
      const g = rgba[idx + 1];
      const b = rgba[idx + 2];
      const d = minDistanceToBg(r, g, b);

      if (d < primaryTolerance + softFeatherMargin) {
        const factor = Math.max(
          0,
          Math.min(1, (d - primaryTolerance * 0.65) / (softFeatherMargin + primaryTolerance * 0.35))
        );
        const newAlpha = clampByte(rgba[idx + 3] * factor);
        rgba[idx + 3] = newAlpha;

        // Spill decontamination: pull semi-transparent border pixel away from white/gray halo
        if (newAlpha > 12 && newAlpha < 235) {
          const alphaNorm = newAlpha / 255;
          rgba[idx] = clampByte((r - primaryBg.r * (1 - alphaNorm)) / alphaNorm);
          rgba[idx + 1] = clampByte((g - primaryBg.g * (1 - alphaNorm)) / alphaNorm);
          rgba[idx + 2] = clampByte((b - primaryBg.b * (1 - alphaNorm)) / alphaNorm);
        }
      }
    }
  }

  const outBuf = await encodeTrimmedTransparentRgba(
    rgba,
    width,
    height,
    outputFormat,
    trimMarginRatio
  );
  const finalReport = await verifyBufferTransparency(outBuf);

  return {
    buffer: outBuf,
    mimeType,
    alphaReport: finalReport,
    segmentationMethod: 'sharp_border_matte',
  };
}

/**
 * Mirrors a right-facing vehicle image horizontally so its front faces left,
 * preserving full RGBA transparency.
 */
export async function flipVehicleImageHorizontally(
  inputBuffer: Buffer,
  outputFormat: 'png' | 'webp' = 'png'
): Promise<Buffer> {
  const pipeline = sharp(inputBuffer).ensureAlpha().flop();
  if (outputFormat === 'webp') {
    return pipeline.webp({ quality: 92, alphaQuality: 100, effort: 5 }).toBuffer();
  }
  return pipeline.png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer();
}
