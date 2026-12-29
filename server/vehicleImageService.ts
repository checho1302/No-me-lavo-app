import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  buildVehicleImageGenerationPrompt,
  describeVehicleImageSource,
  extractVehicleVersionHint,
  getMissingVehicleIdentityFields,
  hasSufficientSpecsForGemini,
  inferVehicleGeneration,
  inferVehiclePowertrain,
  resolveVehicleStudioPlan,
  VEHICLE_IMAGE_PRIORITY_ORDER,
  type VehicleBodyArchetype,
  type VehicleImagePrioritySource,
  type VehicleImageVerificationStatus,
  type VehiclePaintTarget,
  type VehiclePowertrainType,
  type VehicleVisualSpec,
} from '../src/utils/vehicleSideImageLogic.ts';
import {
  flipVehicleImageHorizontally,
  type AlphaVerificationReport,
  type SegmentationMethod,
} from './vehicleImageSegmentation.ts';
import {
  vehicleBackgroundRemovalService,
  type VehicleImageTransparencyQualityReport,
} from './vehicleBackgroundRemovalService.ts';
import {
  vehicleImageValidationService,
  type VehicleImageValidationReport,
} from './vehicleImageValidationService.ts';
import { carImagesService } from './carImagesService.ts';

export interface VehicleImageResolveInput {
  vehicleType?: string;
  brand?: string;
  line?: string;
  model?: string;
  year?: string;
  color?: string;
  bodywork?: string;
  version?: string;
  trimLevel?: string;
  generation?: string;
  powertrain?: string;
  engineSpec?: string;
  vehicleClassLabel?: string;
  displacementCc?: string;
  plate?: string;
  vehicleId?: string;
  /** Tier 1 signal: when user has uploaded a real photo in their private cloud vault */
  userPhotoStoragePath?: string | null;
  /** Caller identity (UID or verified session) used for per-user daily cost control */
  callerId?: string;
  /** Optional force-skip of Tier 4 Gemini when caller only wants free tiers */
  allowAiGeneration?: boolean;
  /** Set true ONLY when the user explicitly requests regenerating a mismatched representative image */
  forceRegenerate?: boolean;
}

export interface VehicleImageVisualValidationResult {
  matchesVehicleType: boolean;
  matchesBrandModel: boolean;
  matchesColor: boolean;
  facingDirection: 'left' | 'right' | 'other';
  isCompleteUnclipped: boolean;
  isCleanIsolated: boolean;
  confidence: number;
  reason: string;
}

export interface VehicleImageVisualValidator {
  validate(params: {
    imageBase64: string;
    mimeType: string;
    spec: VehicleVisualSpec;
  }): Promise<VehicleImageVisualValidationResult | null>;
}

export interface VehicleImageResolution {
  ok: true;
  service: 'VehicleImageService';
  priorityTier: 1 | 2 | 3 | 4 | 5;
  source: VehicleImagePrioritySource;
  isRepresentative: boolean;
  representationNotice: string;
  licenseVerified: boolean;
  verificationStatus: VehicleImageVerificationStatus;
  alphaVerified: boolean;
  alphaReport?: AlphaVerificationReport;
  qualityReport?: VehicleImageTransparencyQualityReport;
  validationReport?: VehicleImageValidationReport;
  requiresUserConfirmation?: boolean;
  aiValidationIsAdvisory?: true;
  segmentationMethod?:
    | SegmentationMethod
    | 'rembg_onnx_api'
    | 'sharp_dark_studio_cutout'
    | 'blocked_by_license';
  renderKey: string;
  archetype: VehicleBodyArchetype;
  facingDirection: 'left';
  paint: VehiclePaintTarget;
  assetUrl: string;
  userPhotoStoragePath?: string;
  requiresColorTransfer: boolean;
  requiresTransparencyCutout: boolean;
  promptUsed?: string;
  geminiModel?: string;
  generation?: string;
  cacheHit: boolean;
  duplicatePrevented: boolean;
  fallbackTrail: string[];
  needsUserPhoto?: boolean;
  requiresManualCorrection?: boolean;
  missingSpecs?: string[];
  spec: VehicleVisualSpec;
  createdAt: string;
  resolvedAt: string;
}

export interface VehicleImageGeminiGenerator {
  generate(params: {
    model: string;
    prompt: string;
  }): Promise<{ dataBase64: string; mimeType: string } | null>;
}

export interface VehicleImageServiceOptions {
  fetchImpl?: typeof fetch;
  geminiGenerator?: VehicleImageGeminiGenerator;
  visualValidator?: VehicleImageVisualValidator | null;
  cacheDir?: string;
  bypassCache?: boolean;
}

const MAX_MEMORY_CACHE_ENTRIES = 160;
const MEMORY_CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours
const MAX_UPSTREAM_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB
const UPSTREAM_TIMEOUT_MS = 12_000;
const DEFAULT_GEMINI_IMAGE_MODEL = 'gemini-3.1-flash-lite-image';
const ALLOWED_GEMINI_IMAGE_MODELS = new Set([
  'gemini-3.1-flash-lite-image',
  'gemini-nano-banana-3',
  'gemini-3-pro-image',
]);
const ESTIMATED_USD_PER_GEMINI_IMAGE = 0.039;

interface MemoryCacheEntry {
  value: VehicleImageResolution;
  expiresAt: number;
}

interface DiskCachedImage {
  renderKey: string;
  source: VehicleImagePrioritySource;
  priorityTier: 2 | 3 | 4;
  isRepresentative: boolean;
  licenseVerified: boolean;
  verificationStatus?: VehicleImageVerificationStatus;
  alphaVerified?: boolean;
  segmentationMethod?:
    | SegmentationMethod
    | 'rembg_onnx_api'
    | 'sharp_dark_studio_cutout'
    | 'blocked_by_license';
  assetUrl: string;
  mimeType: string;
  promptUsed?: string;
  geminiModel?: string;
  generation?: string;
  cachedAt: string;
}

interface DailyCostCounters {
  utcDay: string;
  globalGenerations: number;
  byCaller: Map<string, number>;
  duplicatesPrevented: number;
}

function getUtcDayString(): string {
  return new Date().toISOString().slice(0, 10);
}

function sanitizeField(raw: unknown, maxLen = 60): string {
  return String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function normalizeVehicleImageInput(
  input: VehicleImageResolveInput
): VehicleVisualSpec {
  const rawType = sanitizeField(input.vehicleType, 16).toLowerCase();
  const vehicleType: 'carro' | 'moto' = rawType === 'carro' ? 'carro' : 'moto';
  const brand = sanitizeField(input.brand, 60);
  const line = sanitizeField(input.line || input.model, 60);
  const model = sanitizeField(input.model || input.line, 60);
  const year = sanitizeField(input.year, 8).replace(/[^0-9]/g, '').slice(0, 4);
  const explicitGeneration = sanitizeField(input.generation, 48);
  const rawPowertrain = sanitizeField(input.powertrain, 24).toLowerCase();
  const explicitPowertrain: VehiclePowertrainType | null =
    rawPowertrain === 'electrico' || rawPowertrain === 'hibrido' || rawPowertrain === 'combustion'
      ? (rawPowertrain as VehiclePowertrainType)
      : null;

  const resolvedVersion = extractVehicleVersionHint({
    line,
    model,
    explicitVersion: sanitizeField(input.version, 48),
  });
  const explicitTrim = sanitizeField(input.trimLevel, 48);
  const explicitEngine = sanitizeField(input.engineSpec, 48);

  return {
    vehicleType,
    brand,
    line,
    model,
    year,
    color: sanitizeField(input.color, 48),
    bodywork: sanitizeField(input.bodywork, 60),
    version: resolvedVersion,
    trimLevel: explicitTrim || resolvedVersion,
    generation: inferVehicleGeneration({
      brand,
      model,
      line,
      year,
      explicitGeneration,
    }),
    powertrain: inferVehiclePowertrain({
      explicitPowertrain,
      model,
      line,
    }),
    engineSpec: explicitEngine,
    vehicleClassLabel: sanitizeField(input.vehicleClassLabel, 60),
    displacementCc: sanitizeField(input.displacementCc, 24),
  };
}

/**
 * Strictly validates external HTTPS image provider URLs against SSRF (blocks HTTP,
 * localhost, private RFC1918/link-local IPs, and embedded credentials).
 */
export function isSafeVehicleImageProviderUrl(rawUrl: string): boolean {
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

function mapPaintToCatalogColor(paint: VehiclePaintTarget): string {
  switch (paint.colorKey) {
    case 'blanco':
      return 'pearl white';
    case 'negro':
      return 'obsidian black';
    case 'plata':
    case 'plata_studio':
      return 'metallic silver';
    case 'gris':
      return 'metallic gray';
    case 'gris_oscuro':
      return 'gunmetal dark gray';
    case 'rojo':
      return 'metallic crimson red';
    case 'vinotinto':
      return 'burgundy wine red';
    case 'azul_celeste':
      return 'light sky blue';
    case 'azul_marino':
      return 'deep navy blue';
    case 'azul':
      return 'metallic cobalt blue';
    case 'verde_lima':
      return 'lime green';
    case 'verde_oliva':
      return 'olive green';
    case 'verde':
      return 'emerald green';
    case 'amarillo':
      return 'bright yellow';
    case 'naranja':
      return 'metallic orange';
    case 'beige_dorado':
      return 'champagne beige';
    case 'cafe':
      return 'metallic bronze brown';
    case 'morado':
      return 'metallic purple';
    case 'rosado':
      return 'rose pink';
    default:
      return 'metallic silver';
  }
}

function resolveGeminiImageModel(): string {
  const configured = (process.env.VEHICLE_IMAGE_GEMINI_MODEL ?? '').trim();
  if (configured && ALLOWED_GEMINI_IMAGE_MODELS.has(configured)) {
    return configured;
  }
  return DEFAULT_GEMINI_IMAGE_MODEL;
}

function hasConfiguredGeminiApiKey(): boolean {
  if ((process.env.VEHICLE_IMAGE_GEMINI_ENABLED ?? '').trim().toLowerCase() === 'false') {
    return false;
  }
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  return key.length >= 16 && key !== 'MY_GEMINI_API_KEY';
}

function createDefaultGeminiGenerator(): VehicleImageGeminiGenerator {
  return {
    async generate({ model, prompt }) {
      const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          timeout: 60_000,
          headers: { 'User-Agent': 'aistudio-build' },
        },
      });

      const interaction = await ai.interactions.create({
        model,
        input: prompt,
        response_format: {
          type: 'image',
          aspect_ratio: '16:9',
        },
        store: false,
      });

      const primaryImg = (
        interaction as {
          output_image?: { data?: string; mime_type?: string };
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string }>;
          }>;
        }
      ).output_image;

      if (primaryImg?.data) {
        return {
          dataBase64: primaryImg.data,
          mimeType: primaryImg.mime_type || 'image/png',
        };
      }

      const steps = (
        interaction as {
          steps?: Array<{
            type?: string;
            content?: Array<{ type?: string; data?: string; mime_type?: string }>;
          }>;
        }
      ).steps;

      for (const step of steps ?? []) {
        if (step.type === 'model_output') {
          for (const block of step.content ?? []) {
            if (block.type === 'image' && block.data) {
              return {
                dataBase64: block.data,
                mimeType: block.mime_type || 'image/png',
              };
            }
          }
        }
      }
      return null;
    },
  };
}

function createDefaultGeminiVisualValidator(): VehicleImageVisualValidator {
  return {
    async validate({ imageBase64, mimeType, spec }) {
      const apiKey = (process.env.GEMINI_API_KEY ?? '').trim();
      if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') return null;

      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            timeout: 25_000,
            headers: { 'User-Agent': 'aistudio-build' },
          },
        });

        const expectedLabel = [
          spec.year,
          spec.brand,
          spec.model || spec.line,
          spec.version,
          spec.generation,
        ]
          .filter(Boolean)
          .join(' ');
        const expectedType = spec.vehicleType === 'carro' ? 'car / SUV / pickup' : 'motorcycle';
        const expectedColor = spec.color || 'unspecified';

        const interaction = await ai.interactions.create({
          model: 'gemini-helium',
          input: [
            {
              type: 'image',
              data: imageBase64,
              mime_type: mimeType,
            },
            {
              type: 'text',
              text:
                `You are a strict automotive catalog QA verifier. Inspect this vehicle image and compare it with the target vehicle:\n` +
                `- Target type: ${expectedType}\n` +
                `- Target model: ${expectedLabel}\n` +
                `- Target color: ${expectedColor}\n` +
                `Return strict JSON validating:\n` +
                `1. matchesVehicleType: true only if it matches the target vehicle type (car vs motorcycle).\n` +
                `2. matchesBrandModel: true only if the visual silhouette, body design, headlights, fairing/bodywork clearly correspond to the target brand & exact model (e.g. a Yamaha MT-07 must fail for Yamaha MT-03).\n` +
                `3. matchesColor: true if target color is unspecified OR the vehicle paint visually matches the target color.\n` +
                `4. facingDirection: "left" if the front of the vehicle points left, "right" if it points right, "other" if 3/4 or front/rear angle.\n` +
                `5. isCompleteUnclipped: true only if the entire vehicle including both wheels, mirrors, bumpers/handlebars is completely visible without cropping.\n` +
                `6. isCleanIsolated: true only if there are no roads, scenery, buildings, people, text, or watermarks.\n` +
                `7. confidence: number from 0 to 1.\n` +
                `8. reason: concise 1-sentence justification.`,
            },
          ],
          response_format: {
            type: 'json_schema',
            schema: {
              type: 'object',
              properties: {
                matchesVehicleType: { type: 'boolean' },
                matchesBrandModel: { type: 'boolean' },
                matchesColor: { type: 'boolean' },
                facingDirection: { type: 'string', enum: ['left', 'right', 'other'] },
                isCompleteUnclipped: { type: 'boolean' },
                isCleanIsolated: { type: 'boolean' },
                confidence: { type: 'number' },
                reason: { type: 'string' },
              },
              required: [
                'matchesVehicleType',
                'matchesBrandModel',
                'matchesColor',
                'facingDirection',
                'isCompleteUnclipped',
                'isCleanIsolated',
                'confidence',
                'reason',
              ],
            },
          },
          store: false,
        });

        const rawText = (interaction as { output_text?: string }).output_text ?? '';
        if (!rawText) return null;
        const parsed = JSON.parse(rawText) as Partial<VehicleImageVisualValidationResult>;
        const dir =
          parsed.facingDirection === 'left' ||
          parsed.facingDirection === 'right' ||
          parsed.facingDirection === 'other'
            ? parsed.facingDirection
            : 'other';

        return {
          matchesVehicleType: Boolean(parsed.matchesVehicleType),
          matchesBrandModel: Boolean(parsed.matchesBrandModel),
          matchesColor: Boolean(parsed.matchesColor),
          facingDirection: dir,
          isCompleteUnclipped: Boolean(parsed.isCompleteUnclipped),
          isCleanIsolated: Boolean(parsed.isCleanIsolated),
          confidence:
            typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
              ? Math.max(0, Math.min(1, parsed.confidence))
              : 0.5,
          reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 200) : '',
        };
      } catch {
        return null;
      }
    },
  };
}

/**
 * Centralized 5-tier VehicleImageService for Troppa:
 *  1. User's own real photograph (`user_photo`)
 *  2. Licensed official manufacturer image (`manufacturer_official`)
 *  3. Authorized automotive catalog API (`authorized_catalog`)
 *  4. Representative Gemini studio image (`gemini_representative`) with cost cap & deduplication
 *  5. Generic vehicle-type studio silhouette (`generic_silhouette`)
 */
export class VehicleImageService {
  private readonly memoryCache = new Map<string, MemoryCacheEntry>();
  private readonly inFlight = new Map<string, Promise<VehicleImageResolution>>();
  private readonly cacheDir: string;
  private costCounters: DailyCostCounters = {
    utcDay: getUtcDayString(),
    globalGenerations: 0,
    byCaller: new Map<string, number>(),
    duplicatesPrevented: 0,
  };

  constructor(cacheDir?: string) {
    this.cacheDir =
      cacheDir ?? path.resolve(process.cwd(), '.nomelavo-data', 'vehicle-image-cache');
  }

  private rollDayIfNeeded(): void {
    const today = getUtcDayString();
    if (this.costCounters.utcDay !== today) {
      this.costCounters = {
        utcDay: today,
        globalGenerations: 0,
        byCaller: new Map<string, number>(),
        duplicatesPrevented: 0,
      };
    }
  }

  private getPerUserDailyLimit(): number {
    const parsed = Number(process.env.VEHICLE_IMAGE_DAILY_LIMIT_PER_USER ?? 5);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(50, Math.floor(parsed)) : 5;
  }

  private getGlobalDailyLimit(): number {
    const parsed = Number(process.env.VEHICLE_IMAGE_GLOBAL_DAILY_LIMIT ?? 100);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.min(5000, Math.floor(parsed)) : 100;
  }

  private canSpendGeminiGeneration(callerId: string): { allowed: boolean; reason?: string } {
    this.rollDayIfNeeded();
    const userLimit = this.getPerUserDailyLimit();
    const globalLimit = this.getGlobalDailyLimit();
    if (globalLimit <= 0 || this.costCounters.globalGenerations >= globalLimit) {
      return { allowed: false, reason: 'gemini_global_daily_cap_reached' };
    }
    const callerCount = this.costCounters.byCaller.get(callerId) ?? 0;
    if (userLimit <= 0 || callerCount >= userLimit) {
      return { allowed: false, reason: 'gemini_user_daily_cap_reached' };
    }
    return { allowed: true };
  }

  private recordGeminiGeneration(callerId: string): void {
    this.rollDayIfNeeded();
    this.costCounters.globalGenerations += 1;
    this.costCounters.byCaller.set(
      callerId,
      (this.costCounters.byCaller.get(callerId) ?? 0) + 1
    );
  }

  private getDiskCachePath(renderKey: string): string | null {
    const safeKey = renderKey.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 96);
    if (!safeKey) return null;
    const resolved = path.resolve(this.cacheDir, `${safeKey}.json`);
    if (!resolved.startsWith(this.cacheDir + path.sep)) return null;
    return resolved;
  }

  private readDiskCache(renderKey: string): DiskCachedImage | null {
    const filePath = this.getDiskCachePath(renderKey);
    if (!filePath || !fs.existsSync(filePath)) return null;
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as Partial<DiskCachedImage>;
      if (
        parsed &&
        parsed.renderKey === renderKey &&
        typeof parsed.assetUrl === 'string' &&
        parsed.assetUrl.startsWith('data:image/') &&
        typeof parsed.source === 'string'
      ) {
        return parsed as DiskCachedImage;
      }
    } catch {
      // Ignore corrupt cache file
    }
    return null;
  }

  private writeDiskCache(entry: DiskCachedImage): void {
    const filePath = this.getDiskCachePath(entry.renderKey);
    if (!filePath) return;
    try {
      if (!fs.existsSync(this.cacheDir)) {
        fs.mkdirSync(this.cacheDir, { recursive: true });
      }
      fs.writeFileSync(filePath, JSON.stringify(entry), 'utf8');
    } catch {
      // Non-fatal if disk storage is read-only
    }
  }

  private setMemoryCache(key: string, value: VehicleImageResolution): void {
    if (this.memoryCache.size >= MAX_MEMORY_CACHE_ENTRIES) {
      const oldest = this.memoryCache.keys().next().value;
      if (oldest) this.memoryCache.delete(oldest);
    }
    this.memoryCache.set(key, {
      value,
      expiresAt: Date.now() + MEMORY_CACHE_TTL_MS,
    });
  }

  private async fetchExternalImageAsDataUrl(
    url: string,
    headers?: Record<string, string>,
    fetchImpl: typeof fetch = fetch
  ): Promise<{ dataUrl: string; mimeType: string } | null> {
    if (!isSafeVehicleImageProviderUrl(url)) return null;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
    try {
      const resp = await fetchImpl(url, {
        method: 'GET',
        headers,
        signal: controller.signal,
      });
      if (!resp.ok) return null;
      const rawMime = (resp.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      if (!['image/png', 'image/webp', 'image/jpeg'].includes(rawMime)) {
        return null;
      }
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.byteLength < 1024 || buf.byteLength > MAX_UPSTREAM_IMAGE_BYTES) {
        return null;
      }
      return {
        dataUrl: `data:${rawMime};base64,${buf.toString('base64')}`,
        mimeType: rawMime,
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Priority 2: Licensed official manufacturer (OEM) vehicle image.
   */
  private async tryManufacturerOfficialImage(
    spec: VehicleVisualSpec,
    paint: VehiclePaintTarget,
    fetchImpl: typeof fetch
  ): Promise<{ dataUrl: string; mimeType: string } | null> {
    if (!spec.brand || !(spec.model || spec.line)) return null;

    // 2A. Optional server-side licensed OEM catalog mapping JSON (env: MANUFACTURER_LICENSED_CATALOG_JSON)
    const rawCatalog = (process.env.MANUFACTURER_LICENSED_CATALOG_JSON ?? '').trim();
    if (rawCatalog) {
      try {
        const catalog = JSON.parse(rawCatalog) as Record<string, string>;
        const lookupKeys = [
          `${spec.brand}:${spec.model || spec.line}:${spec.year}:${paint.colorKey}`.toLowerCase(),
          `${spec.brand}:${spec.model || spec.line}:${spec.year}`.toLowerCase(),
          `${spec.brand}:${spec.model || spec.line}`.toLowerCase(),
        ];
        for (const k of lookupKeys) {
          const candidateUrl = catalog[k];
          if (typeof candidateUrl === 'string' && isSafeVehicleImageProviderUrl(candidateUrl)) {
            const img = await this.fetchExternalImageAsDataUrl(
              candidateUrl,
              { Accept: 'image/webp,image/png,image/jpeg' },
              fetchImpl
            );
            if (img) return img;
          }
        }
      } catch {
        // Ignore invalid JSON configuration
      }
    }

    // 2B. Optional licensed OEM API endpoint (env: MANUFACTURER_OFFICIAL_IMAGE_API_URL)
    const oemApiUrl = (process.env.MANUFACTURER_OFFICIAL_IMAGE_API_URL ?? '').trim();
    if (!oemApiUrl || !isSafeVehicleImageProviderUrl(oemApiUrl)) return null;

    const url = new URL(oemApiUrl);
    url.searchParams.set('type', spec.vehicleType);
    url.searchParams.set('brand', spec.brand);
    url.searchParams.set('model', spec.model || spec.line);
    if (spec.year) url.searchParams.set('year', spec.year);
    if (spec.version) url.searchParams.set('version', spec.version);
    if (spec.color) url.searchParams.set('color', mapPaintToCatalogColor(paint));
    url.searchParams.set('view', 'side_left');
    url.searchParams.set('licensed', 'true');

    const headers: Record<string, string> = { Accept: 'image/webp,image/png,image/jpeg' };
    const oemKey = (process.env.MANUFACTURER_OFFICIAL_IMAGE_API_KEY ?? '').trim();
    if (oemKey) headers.Authorization = `Bearer ${oemKey}`;

    return this.fetchExternalImageAsDataUrl(url.toString(), headers, fetchImpl);
  }

  /**
   * Priority 3: Authorized automotive catalog API (CarImages API, IMAGIN.studio, or custom studio API).
   */
  private async tryAuthorizedCatalogApi(
    spec: VehicleVisualSpec,
    paint: VehiclePaintTarget,
    fetchImpl: typeof fetch
  ): Promise<{ dataUrl: string; mimeType: string } | null> {
    // 3.0 CarImages API (official verified catalog via HMAC-signed URL when commercial storage is permitted)
    const carImagesCfg = carImagesService.getPublicSdkConfig();
    if (carImagesCfg.configured && spec.brand && (spec.line || spec.model)) {
      const ciRes = await carImagesService.resolveVehicle2D(
        {
          vehicleType: spec.vehicleType,
          brand: spec.brand,
          line: spec.line,
          model: spec.model,
          year: spec.year,
          generation: spec.generation,
          version: spec.version,
          color: spec.color,
          vehicleClassLabel: spec.vehicleClassLabel,
          displacementCc: spec.displacementCc,
          view: 'side',
        },
        { fetchImpl }
      );
      if (ciRes.found && ciRes.signedUrl && ciRes.allowPermanentAssetStorage) {
        const img = await this.fetchExternalImageAsDataUrl(
          ciRes.signedUrl,
          { Accept: 'image/webp,image/png,image/jpeg' },
          fetchImpl
        );
        if (img) return img;
      }
    }

    // 3A. IMAGIN.studio automotive photography CDN
    const customerKey = (process.env.IMAGIN_CUSTOMER_KEY ?? '').trim();
    if (customerKey && spec.vehicleType === 'carro' && spec.brand && (spec.line || spec.model)) {
      const url = new URL('https://cdn.imagin.studio/getimage');
      url.searchParams.set('customer', customerKey);
      url.searchParams.set('make', spec.brand.toLowerCase());
      url.searchParams.set('modelFamily', (spec.line || spec.model).toLowerCase());
      if (spec.year) url.searchParams.set('modelYear', spec.year);
      if (spec.version) url.searchParams.set('modelVariant', spec.version.toLowerCase());
      if (spec.bodywork) url.searchParams.set('bodySize', spec.bodywork.toLowerCase());
      url.searchParams.set('paintDescription', mapPaintToCatalogColor(paint));
      url.searchParams.set('angle', '09');
      url.searchParams.set('zoomType', 'fullscreen');
      url.searchParams.set('fileType', 'png');
      url.searchParams.set('transparent', 'true');

      const img = await this.fetchExternalImageAsDataUrl(
        url.toString(),
        { Accept: 'image/png,image/webp' },
        fetchImpl
      );
      if (img) return img;
    }

    // 3B. Custom authorized automotive catalog API (strictly requires BOTH brand and model/line)
    const baseUrl = (process.env.VEHICLE_STUDIO_IMAGE_API_URL ?? '').trim();
    if (
      !baseUrl ||
      !isSafeVehicleImageProviderUrl(baseUrl) ||
      !hasSufficientSpecsForGemini(spec)
    ) {
      return null;
    }

    const url = new URL(baseUrl);
    url.searchParams.set('type', spec.vehicleType);
    url.searchParams.set('brand', spec.brand);
    if (spec.line || spec.model) url.searchParams.set('line', spec.line || spec.model);
    if (spec.year) url.searchParams.set('year', spec.year);
    if (spec.bodywork) url.searchParams.set('bodywork', spec.bodywork);
    if (spec.version) url.searchParams.set('version', spec.version);
    if (spec.color) url.searchParams.set('color', mapPaintToCatalogColor(paint));
    url.searchParams.set('view', 'side_left');
    url.searchParams.set('transparent', 'true');

    const headers: Record<string, string> = { Accept: 'image/webp,image/png,image/jpeg' };
    const apiKey = (process.env.VEHICLE_STUDIO_IMAGE_API_KEY ?? '').trim();
    if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

    return this.fetchExternalImageAsDataUrl(url.toString(), headers, fetchImpl);
  }

  /**
   * Processes any candidate image (OEM, catalog, or Gemini) through VehicleBackgroundRemovalService
   * (Sharp pixel segmentation + dark-studio & checkerboard removal + white-halo decontamination +
   * commercial license gate) so Troppa delivers a verified real transparent RGBA PNG/WebP.
   */
  private async ensureServerTransparentPng(params: {
    dataUrl: string;
    mimeType: string;
    vehicleColorHint?: string;
    vehicleType?: 'carro' | 'moto';
    sourceProvider?:
      | 'user_photo'
      | 'manufacturer_official'
      | 'carimages_api'
      | 'authorized_catalog'
      | 'gemini_representative'
      | 'unknown';
  }): Promise<{
    dataUrl: string;
    mimeType: string;
    buffer: Buffer | null;
    alphaVerified: boolean;
    alphaReport?: AlphaVerificationReport;
    qualityReport?: VehicleImageTransparencyQualityReport;
    segmentationMethod?:
      | SegmentationMethod
      | 'rembg_onnx_api'
      | 'sharp_dark_studio_cutout'
      | 'blocked_by_license';
  }> {
    const base64Idx = params.dataUrl.indexOf(',');
    if (base64Idx < 0) {
      return {
        dataUrl: params.dataUrl,
        mimeType: params.mimeType,
        buffer: null,
        alphaVerified: false,
      };
    }

    const rawBuf = Buffer.from(params.dataUrl.slice(base64Idx + 1), 'base64');
    try {
      const processed = await vehicleBackgroundRemovalService.processVehicleImageBackground(
        rawBuf,
        {
          outputFormat: 'png',
          vehicleColorHint: params.vehicleColorHint,
          vehicleType: params.vehicleType,
          sourceProvider: params.sourceProvider ?? 'unknown',
        }
      );
      return {
        dataUrl: `data:${processed.mimeType};base64,${processed.buffer.toString('base64')}`,
        mimeType: processed.mimeType,
        buffer: processed.buffer,
        alphaVerified: processed.alphaReport.verifiedTransparent,
        alphaReport: processed.alphaReport,
        qualityReport: processed.qualityReport,
        segmentationMethod: processed.segmentationMethod,
      };
    } catch {
      return {
        dataUrl: params.dataUrl,
        mimeType: params.mimeType,
        buffer: null,
        alphaVerified: false,
      };
    }
  }

  /**
   * Priority 4: Representative studio image generated via Gemini image model
   * using ONLY available vehicle attributes, with server-side alpha removal,
   * multimodal visual validation (+ right-facing auto-flop & single retry),
   * cost controls, and duplicate prevention.
   */
  private async tryGeminiRepresentativeGeneration(
    spec: VehicleVisualSpec,
    callerId: string,
    generator: VehicleImageGeminiGenerator,
    validator: VehicleImageVisualValidator | null,
    fallbackTrail: string[]
  ): Promise<{
    dataUrl: string;
    mimeType: string;
    promptUsed: string;
    model: string;
    verificationStatus: VehicleImageVerificationStatus;
    alphaVerified: boolean;
    alphaReport?: AlphaVerificationReport;
    segmentationMethod?:
      | SegmentationMethod
      | 'rembg_onnx_api'
      | 'sharp_dark_studio_cutout'
      | 'blocked_by_license';
  } | null> {
    if (!hasSufficientSpecsForGemini(spec)) {
      fallbackTrail.push('tier4_gemini:skipped_insufficient_specs');
      return null;
    }
    if (!hasConfiguredGeminiApiKey() && generator === defaultGeminiGenerator) {
      fallbackTrail.push('tier4_gemini:api_key_not_configured');
      return null;
    }

    const basePrompt = buildVehicleImageGenerationPrompt(spec);
    const model = resolveGeminiImageModel();
    let lastCandidate: {
      dataUrl: string;
      mimeType: string;
      promptUsed: string;
      model: string;
      verificationStatus: VehicleImageVerificationStatus;
      alphaVerified: boolean;
      alphaReport?: AlphaVerificationReport;
      segmentationMethod?:
        | SegmentationMethod
        | 'rembg_onnx_api'
        | 'sharp_dark_studio_cutout'
        | 'blocked_by_license';
    } | null = null;

    let retryHint = '';

    for (let attempt = 1; attempt <= 2; attempt++) {
      const quota = this.canSpendGeminiGeneration(callerId);
      if (!quota.allowed) {
        fallbackTrail.push(`tier4_gemini:${quota.reason ?? 'cost_cap_reached'}`);
        return lastCandidate;
      }

      const prompt = retryHint ? `${basePrompt} ${retryHint}` : basePrompt;

      try {
        const generated = await generator.generate({ model, prompt });
        if (!generated?.dataBase64) {
          fallbackTrail.push(`tier4_gemini:empty_image_response_attempt_${attempt}`);
          if (attempt === 2) return lastCandidate;
          continue;
        }
        const rawMime = ['image/png', 'image/webp', 'image/jpeg'].includes(generated.mimeType)
          ? generated.mimeType
          : 'image/png';
        this.recordGeminiGeneration(callerId);

        const rawDataUrl = `data:${rawMime};base64,${generated.dataBase64}`;
        let segmented = await this.ensureServerTransparentPng({
          dataUrl: rawDataUrl,
          mimeType: rawMime,
          vehicleColorHint: spec.color,
        });

        let verificationStatus: VehicleImageVerificationStatus = 'verified';

        if (validator) {
          const base64ForCheck = segmented.buffer
            ? segmented.buffer.toString('base64')
            : generated.dataBase64;
          const validation = await validator.validate({
            imageBase64: base64ForCheck,
            mimeType: segmented.mimeType,
            spec,
          });

          if (validation) {
            const coreMatches =
              validation.matchesVehicleType &&
              validation.matchesBrandModel &&
              validation.isCompleteUnclipped &&
              validation.isCleanIsolated;

            // Auto-flop horizontally if the vehicle is perfect except facing right
            if (coreMatches && validation.facingDirection === 'right' && segmented.buffer) {
              try {
                const flipped = await flipVehicleImageHorizontally(segmented.buffer, 'png');
                segmented = {
                  ...segmented,
                  buffer: flipped,
                  dataUrl: `data:image/png;base64,${flipped.toString('base64')}`,
                  mimeType: 'image/png',
                };
                fallbackTrail.push('tier4_gemini:auto_flipped_left');
              } catch {
                // Keep unflipped buffer if flip fails
              }
            }

            const directionOk =
              validation.facingDirection === 'left' ||
              (validation.facingDirection === 'right' && Boolean(segmented.buffer));

            if (coreMatches && directionOk && validation.matchesColor) {
              verificationStatus = 'verified';
              fallbackTrail.push(`tier4_gemini:visually_verified_attempt_${attempt}`);
              return {
                dataUrl: segmented.dataUrl,
                mimeType: segmented.mimeType,
                promptUsed: basePrompt,
                model,
                verificationStatus,
                alphaVerified: segmented.alphaVerified,
                alphaReport: segmented.alphaReport,
                segmentationMethod: segmented.segmentationMethod,
              };
            }

            verificationStatus = 'representative_unverified';
            lastCandidate = {
              dataUrl: segmented.dataUrl,
              mimeType: segmented.mimeType,
              promptUsed: basePrompt,
              model,
              verificationStatus,
              alphaVerified: segmented.alphaVerified,
              alphaReport: segmented.alphaReport,
              segmentationMethod: segmented.segmentationMethod,
            };

            if (attempt === 1) {
              fallbackTrail.push(
                `tier4_gemini:validation_retry:${validation.reason.slice(0, 80) || 'mismatch'}`
              );
              retryHint = `Strict correction: must strictly depict the exact ${spec.year} ${spec.brand} ${spec.model || spec.line}${spec.color ? ` in ${spec.color}` : ''}, facing left, complete unclipped wheels and mirrors, isolated transparent background.`;
              continue;
            }
            fallbackTrail.push('tier4_gemini:marked_representative_unverified');
            return lastCandidate;
          }
        }

        return {
          dataUrl: segmented.dataUrl,
          mimeType: segmented.mimeType,
          promptUsed: basePrompt,
          model,
          verificationStatus,
          alphaVerified: segmented.alphaVerified,
          alphaReport: segmented.alphaReport,
          segmentationMethod: segmented.segmentationMethod,
        };
      } catch {
        fallbackTrail.push(`tier4_gemini:generation_unavailable_attempt_${attempt}`);
        return lastCandidate;
      }
    }

    return lastCandidate;
  }

  public getStatusSnapshot(callerId?: string) {
    this.rollDayIfNeeded();
    const userLimit = this.getPerUserDailyLimit();
    const globalLimit = this.getGlobalDailyLimit();
    const callerUsed = callerId ? (this.costCounters.byCaller.get(callerId) ?? 0) : 0;

    return {
      service: 'VehicleImageService',
      priorityOrder: VEHICLE_IMAGE_PRIORITY_ORDER,
      tiers: {
        tier1_user_photo: { available: true, label: 'Fotografía real del usuario' },
        tier2_manufacturer_official: {
          available: Boolean(
            (process.env.MANUFACTURER_OFFICIAL_IMAGE_API_URL ?? '').trim() ||
              (process.env.MANUFACTURER_LICENSED_CATALOG_JSON ?? '').trim()
          ),
          label: 'Imagen oficial del fabricante con licencia',
        },
        tier3_authorized_catalog: {
          available: Boolean(
            carImagesService.getPublicSdkConfig().configured ||
              (process.env.IMAGIN_CUSTOMER_KEY ?? '').trim() ||
              (process.env.VEHICLE_STUDIO_IMAGE_API_URL ?? '').trim()
          ),
          carImagesConfigured: carImagesService.getPublicSdkConfig().configured,
          label: 'Catálogo automotriz autorizado API (CarImages / Catálogo oficial)',
        },
        tier4_gemini_representative: {
          available: hasConfiguredGeminiApiKey(),
          model: resolveGeminiImageModel(),
          label: 'Imagen representativa generada con Gemini',
        },
        tier5_generic_silhouette: {
          available: true,
          label: 'Silueta genérica del tipo de vehículo',
        },
      },
      costControl: {
        utcDay: this.costCounters.utcDay,
        userDailyUsed: callerUsed,
        userDailyLimit: userLimit,
        globalDailyUsed: this.costCounters.globalGenerations,
        globalDailyLimit: globalLimit,
        estimatedDailyCostUsd: Number(
          (this.costCounters.globalGenerations * ESTIMATED_USD_PER_GEMINI_IMAGE).toFixed(4)
        ),
        duplicatesPrevented: this.costCounters.duplicatesPrevented,
        memoryCacheSize: this.memoryCache.size,
      },
    };
  }

  public clearCache(): void {
    this.memoryCache.clear();
    this.inFlight.clear();
    this.costCounters = {
      utcDay: getUtcDayString(),
      globalGenerations: 0,
      byCaller: new Map<string, number>(),
      duplicatesPrevented: 0,
    };
  }

  /**
   * Returns a cached transparent PNG/WebP Buffer for the given vehicle spec if already
   * stored in memory or disk cache — enabling PDF reports to embed the exact same
   * personalized vehicle image with zero duplicate Gemini calls.
   */
  public getCachedPngBufferForSpec(spec: VehicleVisualSpec): Buffer | null {
    const plan = resolveVehicleStudioPlan(spec);
    const memHit = this.memoryCache.get(plan.renderKey);
    const candidateUrl =
      memHit && Date.now() < memHit.expiresAt && memHit.value.assetUrl.startsWith('data:image/')
        ? memHit.value.assetUrl
        : this.readDiskCache(plan.renderKey)?.assetUrl ?? null;

    if (!candidateUrl || !candidateUrl.startsWith('data:image/')) return null;
    const commaIdx = candidateUrl.indexOf(',');
    if (commaIdx < 0) return null;
    try {
      const buf = Buffer.from(candidateUrl.slice(commaIdx + 1), 'base64');
      return buf.byteLength >= 64 ? buf : null;
    } catch {
      return null;
    }
  }

  public async resolveVehicleImage(
    input: VehicleImageResolveInput,
    options?: VehicleImageServiceOptions
  ): Promise<VehicleImageResolution> {
    const spec = normalizeVehicleImageInput(input);
    const plan = resolveVehicleStudioPlan(spec);
    const callerId = sanitizeField(input.callerId, 96) || 'anonymous';
    const resolvedAt = new Date().toISOString();
    const bypassCache = Boolean(options?.bypassCache || input.forceRegenerate);

    // =========================================================================
    // PRIORITY 1: Real photograph provided by the user (`user_photo`)
    // =========================================================================
    const rawUserPhotoPath = sanitizeField(input.userPhotoStoragePath, 320);
    const verifiedOwnerUid = callerId.startsWith('fb_')
      ? callerId.slice(3)
      : callerId.startsWith('sess_') || callerId === 'anonymous'
        ? ''
        : callerId;
    const isOwnerScopedPhotoPath =
      Boolean(rawUserPhotoPath) &&
      Boolean(verifiedOwnerUid) &&
      rawUserPhotoPath.startsWith(`users/${verifiedOwnerUid}/`) &&
      !rawUserPhotoPath.includes('..') &&
      !rawUserPhotoPath.includes('\\');
    if (isOwnerScopedPhotoPath) {
      const attr = describeVehicleImageSource('user_photo');
      return {
        ok: true,
        service: 'VehicleImageService',
        priorityTier: 1,
        source: 'user_photo',
        isRepresentative: false,
        representationNotice: attr.notice,
        licenseVerified: true,
        verificationStatus: 'user_confirmed',
        alphaVerified: true,
        renderKey: plan.renderKey,
        archetype: plan.archetype,
        facingDirection: 'left',
        paint: plan.paint,
        assetUrl: '',
        userPhotoStoragePath: rawUserPhotoPath,
        requiresColorTransfer: false,
        requiresTransparencyCutout: false,
        generation: spec.generation || undefined,
        cacheHit: true,
        duplicatePrevented: true,
        fallbackTrail: ['tier1_user_photo:matched'],
        spec,
        createdAt: resolvedAt,
        resolvedAt,
      };
    }

    // =========================================================================
    // CACHE & DUPLICATE GENERATION PREVENTION (Memory -> Disk -> Single-Flight)
    // =========================================================================
    if (!bypassCache) {
      const memHit = this.memoryCache.get(plan.renderKey);
      if (memHit && Date.now() < memHit.expiresAt) {
        this.rollDayIfNeeded();
        this.costCounters.duplicatesPrevented += 1;
        return {
          ...memHit.value,
          cacheHit: true,
          duplicatePrevented: true,
        };
      }

      const diskHit = this.readDiskCache(plan.renderKey);
      if (diskHit) {
        this.rollDayIfNeeded();
        this.costCounters.duplicatesPrevented += 1;
        const attr = describeVehicleImageSource(diskHit.source);
        const restored: VehicleImageResolution = {
          ok: true,
          service: 'VehicleImageService',
          priorityTier: diskHit.priorityTier,
          source: diskHit.source,
          isRepresentative: diskHit.isRepresentative,
          representationNotice: attr.notice,
          licenseVerified: diskHit.licenseVerified,
          verificationStatus: diskHit.verificationStatus ?? 'verified',
          alphaVerified: Boolean(diskHit.alphaVerified),
          segmentationMethod: diskHit.segmentationMethod,
          renderKey: plan.renderKey,
          archetype: plan.archetype,
          facingDirection: 'left',
          paint: plan.paint,
          assetUrl: diskHit.assetUrl,
          requiresColorTransfer: false,
          requiresTransparencyCutout: !diskHit.alphaVerified && diskHit.mimeType === 'image/jpeg',
          promptUsed: diskHit.promptUsed,
          geminiModel: diskHit.geminiModel,
          generation: diskHit.generation ?? (spec.generation || undefined),
          cacheHit: true,
          duplicatePrevented: true,
          fallbackTrail: [`disk_cache_hit:${diskHit.source}`],
          spec,
          createdAt: diskHit.cachedAt,
          resolvedAt: diskHit.cachedAt,
        };
        this.setMemoryCache(plan.renderKey, restored);
        return restored;
      }

      const existingFlight = this.inFlight.get(plan.renderKey);
      if (existingFlight) {
        this.rollDayIfNeeded();
        this.costCounters.duplicatesPrevented += 1;
        const shared = await existingFlight;
        return { ...shared, cacheHit: true, duplicatePrevented: true };
      }
    }

    const fetchImpl = options?.fetchImpl ?? fetch;
    const geminiGenerator = options?.geminiGenerator ?? defaultGeminiGenerator;
    const visualValidator: VehicleImageVisualValidator | null =
      options?.visualValidator !== undefined
        ? options.visualValidator
        : geminiGenerator === defaultGeminiGenerator && hasConfiguredGeminiApiKey()
          ? defaultGeminiVisualValidator
          : null;

    const task = (async (): Promise<VehicleImageResolution> => {
      const fallbackTrail: string[] = ['tier1_user_photo:none'];

      // =======================================================================
      // PRIORITY 2: Licensed official manufacturer image
      // =======================================================================
      const oemImg = await this.tryManufacturerOfficialImage(spec, plan.paint, fetchImpl);
      if (oemImg) {
        const processed = await this.ensureServerTransparentPng({
          dataUrl: oemImg.dataUrl,
          mimeType: oemImg.mimeType,
          vehicleColorHint: spec.color,
          vehicleType: spec.vehicleType,
          sourceProvider: 'manufacturer_official',
        });
        const validationReport = await vehicleImageValidationService.validateVehicleImage({
          expectedVehicle: spec,
          candidateMetadata: spec,
          imageBuffer: processed.buffer,
          sourceProvider: 'manufacturer_official',
          runAdvisoryAiCheck: false,
        });
        const attr = describeVehicleImageSource('manufacturer_official');
        const result: VehicleImageResolution = {
          ok: true,
          service: 'VehicleImageService',
          priorityTier: 2,
          source: 'manufacturer_official',
          isRepresentative: false,
          representationNotice: attr.notice,
          licenseVerified: true,
          verificationStatus: 'verified',
          alphaVerified: processed.alphaVerified,
          alphaReport: processed.alphaReport,
          qualityReport: processed.qualityReport,
          validationReport,
          requiresUserConfirmation: validationReport.requiresUserConfirmation,
          aiValidationIsAdvisory: true,
          segmentationMethod: processed.segmentationMethod,
          renderKey: plan.renderKey,
          archetype: plan.archetype,
          facingDirection: 'left',
          paint: plan.paint,
          assetUrl: processed.dataUrl,
          requiresColorTransfer: false,
          requiresTransparencyCutout: !processed.alphaVerified && processed.mimeType === 'image/jpeg',
          generation: spec.generation || undefined,
          cacheHit: false,
          duplicatePrevented: false,
          fallbackTrail: [...fallbackTrail, 'tier2_manufacturer_official:matched'],
          spec,
          createdAt: resolvedAt,
          resolvedAt,
        };
        this.setMemoryCache(plan.renderKey, result);
        this.writeDiskCache({
          renderKey: plan.renderKey,
          source: 'manufacturer_official',
          priorityTier: 2,
          isRepresentative: false,
          licenseVerified: true,
          verificationStatus: 'verified',
          alphaVerified: processed.alphaVerified,
          segmentationMethod: processed.segmentationMethod,
          assetUrl: processed.dataUrl,
          mimeType: processed.mimeType,
          generation: spec.generation || undefined,
          cachedAt: resolvedAt,
        });
        return result;
      }
      fallbackTrail.push('tier2_manufacturer_official:unavailable');

      // =======================================================================
      // PRIORITY 3: Authorized automotive catalog API
      // =======================================================================
      const catalogImg = await this.tryAuthorizedCatalogApi(spec, plan.paint, fetchImpl);
      if (catalogImg) {
        const processed = await this.ensureServerTransparentPng({
          dataUrl: catalogImg.dataUrl,
          mimeType: catalogImg.mimeType,
          vehicleColorHint: spec.color,
          vehicleType: spec.vehicleType,
          sourceProvider: 'authorized_catalog',
        });
        const validationReport = await vehicleImageValidationService.validateVehicleImage({
          expectedVehicle: spec,
          candidateMetadata: {
            vehicleType: spec.vehicleType,
            brand: spec.brand,
            line: spec.line || spec.model,
            year: spec.year,
            color: spec.color,
          },
          imageBuffer: processed.buffer,
          sourceProvider: 'authorized_catalog',
          runAdvisoryAiCheck: false,
        });
        const attr = describeVehicleImageSource('authorized_catalog');
        const result: VehicleImageResolution = {
          ok: true,
          service: 'VehicleImageService',
          priorityTier: 3,
          source: 'authorized_catalog',
          isRepresentative: true,
          representationNotice: attr.notice,
          licenseVerified: true,
          verificationStatus: 'verified',
          alphaVerified: processed.alphaVerified,
          alphaReport: processed.alphaReport,
          qualityReport: processed.qualityReport,
          validationReport,
          requiresUserConfirmation: validationReport.requiresUserConfirmation,
          aiValidationIsAdvisory: true,
          segmentationMethod: processed.segmentationMethod,
          renderKey: plan.renderKey,
          archetype: plan.archetype,
          facingDirection: 'left',
          paint: plan.paint,
          assetUrl: processed.dataUrl,
          requiresColorTransfer: false,
          requiresTransparencyCutout: !processed.alphaVerified && processed.mimeType === 'image/jpeg',
          generation: spec.generation || undefined,
          cacheHit: false,
          duplicatePrevented: false,
          fallbackTrail: [...fallbackTrail, 'tier3_authorized_catalog:matched'],
          spec,
          createdAt: resolvedAt,
          resolvedAt,
        };
        this.setMemoryCache(plan.renderKey, result);
        this.writeDiskCache({
          renderKey: plan.renderKey,
          source: 'authorized_catalog',
          priorityTier: 3,
          isRepresentative: true,
          licenseVerified: true,
          verificationStatus: 'verified',
          alphaVerified: processed.alphaVerified,
          segmentationMethod: processed.segmentationMethod,
          assetUrl: processed.dataUrl,
          mimeType: processed.mimeType,
          generation: spec.generation || undefined,
          cachedAt: resolvedAt,
        });
        return result;
      }
      fallbackTrail.push('tier3_authorized_catalog:unavailable');

      // =======================================================================
      // PRIORITY 4: Representative Gemini image generation (dynamic prompt)
      // =======================================================================
      if (input.allowAiGeneration !== false) {
        const geminiImg = await this.tryGeminiRepresentativeGeneration(
          spec,
          callerId,
          geminiGenerator,
          visualValidator,
          fallbackTrail
        );
        if (geminiImg) {
          const attr = describeVehicleImageSource('gemini_representative');
          const result: VehicleImageResolution = {
            ok: true,
            service: 'VehicleImageService',
            priorityTier: 4,
            source: 'gemini_representative',
            isRepresentative: true,
            representationNotice: attr.notice,
            licenseVerified: false,
            verificationStatus: geminiImg.verificationStatus,
            alphaVerified: geminiImg.alphaVerified,
            alphaReport: geminiImg.alphaReport,
            requiresUserConfirmation: true,
            aiValidationIsAdvisory: true,
            segmentationMethod: geminiImg.segmentationMethod,
            renderKey: plan.renderKey,
            archetype: plan.archetype,
            facingDirection: 'left',
            paint: plan.paint,
            assetUrl: geminiImg.dataUrl,
            requiresColorTransfer: false,
            requiresTransparencyCutout: !geminiImg.alphaVerified,
            promptUsed: geminiImg.promptUsed,
            geminiModel: geminiImg.model,
            generation: spec.generation || undefined,
            cacheHit: false,
            duplicatePrevented: false,
            fallbackTrail: [...fallbackTrail, 'tier4_gemini:generated'],
            spec,
            createdAt: resolvedAt,
            resolvedAt,
          };
          this.setMemoryCache(plan.renderKey, result);
          this.writeDiskCache({
            renderKey: plan.renderKey,
            source: 'gemini_representative',
            priorityTier: 4,
            isRepresentative: true,
            licenseVerified: false,
            verificationStatus: geminiImg.verificationStatus,
            alphaVerified: geminiImg.alphaVerified,
            segmentationMethod: geminiImg.segmentationMethod,
            assetUrl: geminiImg.dataUrl,
            mimeType: geminiImg.mimeType,
            promptUsed: geminiImg.promptUsed,
            geminiModel: geminiImg.model,
            generation: spec.generation || undefined,
            cachedAt: resolvedAt,
          });
          return result;
        }
      } else {
        fallbackTrail.push('tier4_gemini:skipped_by_request');
      }

      // =======================================================================
      // PRIORITY 5: Exact model image unavailable -> transparent fallback with
      // explicit needsUserPhoto & missingSpecs (NEVER pretend generic is exact)
      // =======================================================================
      const missingSpecs = getMissingVehicleIdentityFields(spec);
      const attr = describeVehicleImageSource('generic_silhouette');
      const missingNotice =
        missingSpecs.length > 0
          ? `Faltan datos del vehículo (${missingSpecs.join(', ')}) para mostrar su imagen exacta. Completa la ficha técnica o sube una foto real.`
          : 'No se encontró una imagen exacta verificada para esta referencia. Puedes subir la fotografía real de tu vehículo.';
      const fallbackResult: VehicleImageResolution = {
        ok: true,
        service: 'VehicleImageService',
        priorityTier: 5,
        source: 'generic_silhouette',
        isRepresentative: true,
        representationNotice: `${attr.notice} ${missingNotice}`,
        licenseVerified: true,
        verificationStatus: 'representative_unverified',
        alphaVerified: false,
        renderKey: plan.renderKey,
        archetype: plan.archetype,
        facingDirection: 'left',
        paint: plan.paint,
        assetUrl: plan.assetPath,
        requiresColorTransfer: true,
        requiresTransparencyCutout: true,
        generation: spec.generation || undefined,
        cacheHit: false,
        duplicatePrevented: false,
        needsUserPhoto: true,
        requiresManualCorrection: missingSpecs.includes('brand') || missingSpecs.includes('line'),
        missingSpecs,
        fallbackTrail: [...fallbackTrail, 'tier5_generic_silhouette:needs_user_photo_or_specs'],
        spec,
        createdAt: resolvedAt,
        resolvedAt,
      };
      this.setMemoryCache(plan.renderKey, fallbackResult);
      return fallbackResult;
    })().finally(() => {
      this.inFlight.delete(plan.renderKey);
    });

    this.inFlight.set(plan.renderKey, task);
    return task;
  }
}

const defaultGeminiGenerator = createDefaultGeminiGenerator();
const defaultGeminiVisualValidator = createDefaultGeminiVisualValidator();

export const vehicleImageService = new VehicleImageService();
