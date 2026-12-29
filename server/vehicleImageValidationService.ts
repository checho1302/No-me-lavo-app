import { GoogleGenAI } from '@google/genai';
import {
  areVehicleIdentitiesCompatible,
  extractVehicleIdentityProfile,
  type CarImagesNormalizationInput,
  type ExactVehicleIdentityProfile,
  type VehicleIdentityComparisonResult,
} from '../src/utils/carImagesNormalization.ts';
import type { VehicleImageVerificationStatus } from '../src/utils/vehicleSideImageLogic.ts';
import {
  vehicleBackgroundRemovalService,
  type VehicleImageTransparencyQualityReport,
} from './vehicleBackgroundRemovalService.ts';

export type ValidationCheckState = 'pass' | 'fail' | 'unverified';

export interface AdvisoryGeminiVisionAssessment {
  provider: 'gemini_vision_advisory';
  model: string;
  isAdvisoryOnly: true;
  matchesVehicleType: boolean;
  matchesBrandModel: boolean;
  matchesGeneration: boolean | null;
  matchesColor: boolean;
  facingDirection: 'left' | 'right' | 'other';
  isCompleteUnclipped: boolean;
  isCleanIsolated: boolean;
  hasTextOrPeople: boolean;
  confidence: number;
  reason: string;
}

export interface AdvisoryGeminiVisionRunner {
  assess(params: {
    imageBase64: string;
    mimeType: string;
    expected: ExactVehicleIdentityProfile;
  }): Promise<AdvisoryGeminiVisionAssessment | null>;
}

export interface VehicleImageValidationInput {
  /** Expected registered vehicle attributes (all 11 identity fields supported) */
  expectedVehicle: CarImagesNormalizationInput;
  /** Optional metadata returned by the image provider (CarImages, OEM, PlacApi, etc.) */
  candidateMetadata?: CarImagesNormalizationInput | null;
  /** Optional image buffer for pixel-level transparency, resolution, halo & Gemini Vision inspection */
  imageBuffer?: Buffer | null;
  /** Optional base64 image + mimeType alternative when caller passes data URL payloads */
  imageBase64?: string;
  mimeType?: string;
  sourceProvider?:
    | 'user_photo'
    | 'manufacturer_official'
    | 'carimages_api'
    | 'authorized_catalog'
    | 'gemini_representative'
    | 'generic_silhouette'
    | 'unknown';
  /** Enable advisory Gemini Vision check when GEMINI_API_KEY is configured (default: true when buffer present) */
  runAdvisoryAiCheck?: boolean;
  advisoryVisionRunner?: AdvisoryGeminiVisionRunner | null;
}

export interface VehicleImageValidationChecks {
  brandMatch: ValidationCheckState;
  lineMatch: ValidationCheckState;
  generationMatch: ValidationCheckState;
  versionMatch: ValidationCheckState;
  colorMatch: ValidationCheckState;
  vehicleTypeMatch: ValidationCheckState;
  realTransparency: ValidationCheckState;
  sufficientResolution: ValidationCheckState;
  completeVehicle: ValidationCheckState;
  cleanBackground: ValidationCheckState;
}

export interface VehicleImageValidationReport {
  approvedForDisplay: boolean;
  definitiveExactMatch: boolean;
  requiresUserConfirmation: boolean;
  aiValidationIsAdvisory: true;
  recommendedVerificationStatus: VehicleImageVerificationStatus;
  facingDirection: 'left' | 'right' | 'other' | 'unknown';
  checks: VehicleImageValidationChecks;
  expectedIdentity: ExactVehicleIdentityProfile;
  metadataComparison: VehicleIdentityComparisonResult | null;
  pixelQuality: VehicleImageTransparencyQualityReport | null;
  advisoryVision: AdvisoryGeminiVisionAssessment | null;
  rejectionReasons: string[];
  warnings: string[];
  confirmationReason: string | null;
  validatedAt: string;
}

const DEFAULT_ADVISORY_VISION_MODEL = 'gemini-helium';

function hasConfiguredGeminiKey(): boolean {
  const key = (process.env.GEMINI_API_KEY ?? '').trim();
  return key.length >= 16 && key !== 'MY_GEMINI_API_KEY';
}

function toCheckState(val: boolean | 'unverified' | undefined): ValidationCheckState {
  if (val === true) return 'pass';
  if (val === false) return 'fail';
  return 'unverified';
}

export function createAdvisoryGeminiVisionRunner(): AdvisoryGeminiVisionRunner {
  return {
    async assess({ imageBase64, mimeType, expected }) {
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

        const expectedSummary = [
          expected.year,
          expected.brand,
          expected.line,
          expected.version,
          expected.trimLevel && expected.trimLevel !== expected.version ? expected.trimLevel : '',
          expected.generation,
          expected.displacementCc && expected.vehicleType === 'moto'
            ? `${expected.displacementCc}cc`
            : '',
          expected.engineSpec,
        ]
          .filter(Boolean)
          .join(' ');

        const promptText =
          `Eres un auditor visual automotriz auxiliar (advisory) para Troppa Colombia. Analiza la imagen del vehículo frente al objetivo:\n` +
          `- Clase / tipo: ${expected.vehicleClass} (${expected.vehicleType === 'moto' ? 'motocicleta' : 'automóvil / SUV / camioneta'})\n` +
          `- Vehículo exacto esperado: ${expectedSummary}\n` +
          `- Carrocería: ${expected.bodywork || 'no especificada'}\n` +
          `- Color esperado: ${expected.color || 'no especificado'}\n\n` +
          `Devuelve JSON estricto evaluando:\n` +
          `1. matchesVehicleType: true solo si coincide carro vs motocicleta.\n` +
          `2. matchesBrandModel: true solo si la silueta, faros, carenado/carrocería y diseño corresponden al modelo exacto (ej. Mazda CX-5 o Mazda 3 debe ser false para Mazda CX-30; Pulsar NS 160 o RS 200 debe ser false para Pulsar NS 200).\n` +
          `3. matchesGeneration: true si la generación coincide claramente, false si es otra generación evidente, null si no es concluyente.\n` +
          `4. matchesColor: true si el color no está especificado o coincide visualmente.\n` +
          `5. facingDirection: "left" si mira hacia la izquierda, "right" si mira hacia la derecha, "other" en otro ángulo.\n` +
          `6. isCompleteUnclipped: true solo si el vehículo está completo sin recortes en ruedas, espejos, manubrio o defensas.\n` +
          `7. isCleanIsolated: true solo si NO hay fondo visible (ni blanco, gris, negro sólido, cuadrícula falsa, ni escenarios).\n` +
          `8. hasTextOrPeople: true si aparecen personas, texto, placas promocionales o marcas de agua.\n` +
          `9. confidence: número 0..1.\n` +
          `10. reason: explicación breve en español (1 frase).`;

        const interaction = await ai.interactions.create({
          model: DEFAULT_ADVISORY_VISION_MODEL,
          input: [
            {
              type: 'image',
              mime_type: mimeType,
              data: imageBase64,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: {
              type: 'object',
              properties: {
                matchesVehicleType: { type: 'boolean' },
                matchesBrandModel: { type: 'boolean' },
                matchesGeneration: { type: ['boolean', 'null'] },
                matchesColor: { type: 'boolean' },
                facingDirection: { type: 'string', enum: ['left', 'right', 'other'] },
                isCompleteUnclipped: { type: 'boolean' },
                isCleanIsolated: { type: 'boolean' },
                hasTextOrPeople: { type: 'boolean' },
                confidence: { type: 'number' },
                reason: { type: 'string' },
              },
              required: [
                'matchesVehicleType',
                'matchesBrandModel',
                'matchesGeneration',
                'matchesColor',
                'facingDirection',
                'isCompleteUnclipped',
                'isCleanIsolated',
                'hasTextOrPeople',
                'confidence',
                'reason',
              ],
            },
          },
          generation_config: {
            thinking_level: 'low',
          },
          store: false,
        });

        const rawText = (interaction as { output_text?: string }).output_text ?? '';
        if (!rawText) return null;
        const parsed = JSON.parse(rawText) as Record<string, unknown>;
        const dir =
          parsed.facingDirection === 'left' ||
          parsed.facingDirection === 'right' ||
          parsed.facingDirection === 'other'
            ? parsed.facingDirection
            : 'other';

        return {
          provider: 'gemini_vision_advisory',
          model: DEFAULT_ADVISORY_VISION_MODEL,
          isAdvisoryOnly: true,
          matchesVehicleType: Boolean(parsed.matchesVehicleType),
          matchesBrandModel: Boolean(parsed.matchesBrandModel),
          matchesGeneration:
            typeof parsed.matchesGeneration === 'boolean' ? parsed.matchesGeneration : null,
          matchesColor: Boolean(parsed.matchesColor),
          facingDirection: dir,
          isCompleteUnclipped: Boolean(parsed.isCompleteUnclipped),
          isCleanIsolated: Boolean(parsed.isCleanIsolated),
          hasTextOrPeople: Boolean(parsed.hasTextOrPeople),
          confidence:
            typeof parsed.confidence === 'number' && Number.isFinite(parsed.confidence)
              ? Math.max(0, Math.min(1, parsed.confidence))
              : 0.5,
          reason: typeof parsed.reason === 'string' ? parsed.reason.slice(0, 220) : '',
        };
      } catch {
        return null;
      }
    },
  };
}

const defaultAdvisoryVisionRunner = createAdvisoryGeminiVisionRunner();

export class VehicleImageValidationService {
  /**
   * Automatically validates a candidate vehicle image before display across:
   * 1. Exact vehicle identity metadata (brand, line, generation, version/trim, color, type, cc)
   * 2. Pixel-level transparency, format, resolution, checkerboard, white-halo, and unclipped contour
   * 3. Advisory Gemini Vision inspection (NEVER treated as definitive proof of an exact trim/version)
   */
  async validateVehicleImage(
    input: VehicleImageValidationInput
  ): Promise<VehicleImageValidationReport> {
    const validatedAt = new Date().toISOString();
    const expectedIdentity = extractVehicleIdentityProfile(input.expectedVehicle);
    const sourceProvider = input.sourceProvider ?? 'unknown';
    const rejectionReasons: string[] = [];
    const warnings: string[] = [];

    if (!expectedIdentity.isCompleteEnoughForLookup) {
      rejectionReasons.push(
        'Identificación incompleta: se requiere al menos marca y línea comercial exacta (no se permiten búsquedas por marca o categoría).'
      );
    }

    // 1. Metadata identity comparison
    const metadataComparison = input.candidateMetadata
      ? areVehicleIdentitiesCompatible(expectedIdentity, input.candidateMetadata, {
          providerIgnoresMotoColor: sourceProvider === 'carimages_api',
          yearTolerance: 0,
        })
      : null;

    if (metadataComparison && !metadataComparison.compatible) {
      rejectionReasons.push(...metadataComparison.mismatchReasons);
    }

    if (sourceProvider === 'carimages_api' && expectedIdentity.vehicleType === 'moto') {
      warnings.push(
        'CarImages API puede ignorar color y ángulo en motocicletas; se recomienda confirmación visual del usuario.'
      );
    }

    // 2. Pixel-level transparency & visual integrity inspection
    let bufferToInspect: Buffer | null = input.imageBuffer ?? null;
    if (!bufferToInspect && input.imageBase64) {
      try {
        bufferToInspect = Buffer.from(input.imageBase64, 'base64');
      } catch {
        bufferToInspect = null;
      }
    }

    let pixelQuality: VehicleImageTransparencyQualityReport | null = null;
    if (bufferToInspect && bufferToInspect.byteLength > 32) {
      try {
        pixelQuality = await vehicleBackgroundRemovalService.inspectImageTransparencyAndQuality(
          bufferToInspect,
          { vehicleColorHint: expectedIdentity.color }
        );
        if (!pixelQuality.passesMandatoryTransparency) {
          rejectionReasons.push(...pixelQuality.issues);
        }
      } catch {
        rejectionReasons.push('No se pudo decodificar la imagen para verificar transparencia y resolución.');
      }
    }

    // 3. Advisory Gemini Vision check (NEVER definitive proof of exact version/trim)
    let advisoryVision: AdvisoryGeminiVisionAssessment | null = null;
    const shouldRunAi =
      input.runAdvisoryAiCheck !== false &&
      Boolean(bufferToInspect && bufferToInspect.byteLength > 32);
    const runner =
      input.advisoryVisionRunner !== undefined
        ? input.advisoryVisionRunner
        : hasConfiguredGeminiKey()
          ? defaultAdvisoryVisionRunner
          : null;

    if (shouldRunAi && runner && bufferToInspect) {
      const mimeType =
        input.mimeType ||
        (pixelQuality?.format === 'webp'
          ? 'image/webp'
          : pixelQuality?.format === 'jpeg'
            ? 'image/jpeg'
            : 'image/png');
      advisoryVision = await runner.assess({
        imageBase64: bufferToInspect.toString('base64'),
        mimeType,
        expected: expectedIdentity,
      });
    }

    if (advisoryVision) {
      if (!advisoryVision.matchesVehicleType) {
        rejectionReasons.push(
          `Validación visual auxiliar detectó tipo de vehículo incorrecto: ${advisoryVision.reason || 'no coincide carro/moto'}.`
        );
      }
      if (!advisoryVision.matchesBrandModel) {
        rejectionReasons.push(
          `Validación visual auxiliar detectó discrepancia de marca/modelo: ${advisoryVision.reason || 'silueta diferente al modelo registrado'}.`
        );
      }
      if (advisoryVision.matchesGeneration === false) {
        rejectionReasons.push(
          `Validación visual auxiliar detectó otra generación del modelo: ${advisoryVision.reason || 'generación incompatible'}.`
        );
      }
      if (!advisoryVision.isCompleteUnclipped) {
        rejectionReasons.push('La imagen muestra el vehículo recortado o incompleto.');
      }
      if (!advisoryVision.isCleanIsolated || advisoryVision.hasTextOrPeople) {
        rejectionReasons.push(
          'La imagen contiene fondo visible, personas, texto o elementos ajenos al vehículo.'
        );
      }
      if (!advisoryVision.matchesColor && expectedIdentity.color) {
        if (sourceProvider === 'carimages_api' && expectedIdentity.vehicleType === 'moto') {
          warnings.push('El color visual de la motocicleta difiere del registrado (limitación conocida de CarImages API).');
        } else {
          rejectionReasons.push(
            `El color visual no coincide con el color registrado (${expectedIdentity.color}).`
          );
        }
      }
    }

    // 4. Build normalized 10-dimension checks matrix
    const checks: VehicleImageValidationChecks = {
      brandMatch:
        metadataComparison !== null
          ? toCheckState(metadataComparison.brandMatch)
          : advisoryVision
            ? advisoryVision.matchesBrandModel
              ? 'unverified' // AI alone is advisory, NEVER definitive proof!
              : 'fail'
            : 'unverified',
      lineMatch:
        metadataComparison !== null
          ? toCheckState(metadataComparison.lineMatch)
          : advisoryVision
            ? advisoryVision.matchesBrandModel
              ? 'unverified' // AI alone is advisory, NEVER definitive proof!
              : 'fail'
            : 'unverified',
      generationMatch:
        metadataComparison !== null
          ? advisoryVision?.matchesGeneration === false
            ? 'fail'
            : toCheckState(metadataComparison.generationMatch)
          : advisoryVision?.matchesGeneration === false
            ? 'fail'
            : 'unverified',
      versionMatch:
        metadataComparison !== null
          ? metadataComparison.versionMatch === false || metadataComparison.trimMatch === false
            ? 'fail'
            : metadataComparison.versionMatch === true || metadataComparison.trimMatch === true
              ? 'pass'
              : 'unverified'
          : 'unverified',
      colorMatch:
        metadataComparison !== null
          ? advisoryVision && !advisoryVision.matchesColor && expectedIdentity.color
            ? sourceProvider === 'carimages_api' && expectedIdentity.vehicleType === 'moto'
              ? 'unverified'
              : 'fail'
            : toCheckState(metadataComparison.colorMatch)
          : advisoryVision
            ? advisoryVision.matchesColor
              ? 'unverified'
              : 'fail'
            : 'unverified',
      vehicleTypeMatch:
        metadataComparison !== null
          ? advisoryVision && !advisoryVision.matchesVehicleType
            ? 'fail'
            : toCheckState(metadataComparison.vehicleTypeMatch && metadataComparison.displacementMatch !== false)
          : advisoryVision
            ? advisoryVision.matchesVehicleType
              ? 'pass'
              : 'fail'
            : 'unverified',
      realTransparency: pixelQuality
        ? pixelQuality.hasRealAlphaChannel &&
          pixelQuality.supportsAlphaFormat &&
          pixelQuality.alphaReport.verifiedTransparent
          ? 'pass'
          : 'fail'
        : 'unverified',
      sufficientResolution: pixelQuality
        ? pixelQuality.meetsMinResolution
          ? 'pass'
          : 'fail'
        : 'unverified',
      completeVehicle:
        pixelQuality || advisoryVision
          ? pixelQuality?.isCroppedAtEdge ||
            pixelQuality?.subjectPreserved === false ||
            advisoryVision?.isCompleteUnclipped === false
            ? 'fail'
            : 'pass'
          : 'unverified',
      cleanBackground:
        pixelQuality || advisoryVision
          ? pixelQuality?.hasCheckerboardPattern ||
            pixelQuality?.hasWhiteHalo ||
            (pixelQuality && pixelQuality.detectedBackgroundKind !== 'transparent') ||
            advisoryVision?.isCleanIsolated === false ||
            advisoryVision?.hasTextOrPeople === true
            ? 'fail'
            : 'pass'
          : 'unverified',
    };

    const approvedForDisplay = rejectionReasons.length === 0;

    // 5. Determine whether exact match is definitively confirmed or requires user confirmation
    // CRITICAL RULE: Gemini AI validation is strictly advisory and NEVER counts as definitive proof!
    const isUserPhoto = sourceProvider === 'user_photo';
    const isAiGeneratedFallback = sourceProvider === 'gemini_representative';
    const definitiveExactMatch =
      approvedForDisplay &&
      !isAiGeneratedFallback &&
      (isUserPhoto ||
        (metadataComparison !== null &&
          metadataComparison.exactVersionConfirmed &&
          checks.realTransparency === 'pass' &&
          checks.cleanBackground === 'pass'));

    const requiresUserConfirmation =
      !approvedForDisplay ||
      isAiGeneratedFallback ||
      !definitiveExactMatch ||
      Boolean(metadataComparison?.requiresUserConfirmation) ||
      checks.versionMatch === 'unverified' ||
      checks.generationMatch === 'unverified' ||
      checks.colorMatch === 'unverified';

    let confirmationReason: string | null = null;
    if (!approvedForDisplay) {
      confirmationReason = rejectionReasons[0] ?? 'La imagen no superó la validación automática.';
    } else if (isAiGeneratedFallback) {
      confirmationReason =
        'Ilustración representativa generada por IA como último recurso; confirma si corresponde a tu vehículo o sube una foto real.';
    } else if (requiresUserConfirmation) {
      const pendingLabels: string[] = [];
      if (checks.versionMatch === 'unverified') pendingLabels.push('versión/equipamiento');
      if (checks.generationMatch === 'unverified') pendingLabels.push('generación');
      if (checks.colorMatch === 'unverified') pendingLabels.push('color');
      if (checks.brandMatch === 'unverified' || checks.lineMatch === 'unverified') {
        pendingLabels.push('referencia comercial exacta');
      }
      confirmationReason =
        pendingLabels.length > 0
          ? `No hay evidencia suficiente para confirmar de forma definitiva ${pendingLabels.join(', ')}. Por favor confirma si coincide con tu vehículo.`
          : 'Por favor confirma visualmente que esta imagen corresponde a tu vehículo.';
    }

    const recommendedVerificationStatus: VehicleImageVerificationStatus = !approvedForDisplay
      ? 'pending'
      : isUserPhoto
        ? 'user_confirmed'
        : definitiveExactMatch
          ? 'verified'
          : 'representative_unverified';

    return {
      approvedForDisplay,
      definitiveExactMatch,
      requiresUserConfirmation,
      aiValidationIsAdvisory: true,
      recommendedVerificationStatus,
      facingDirection: advisoryVision?.facingDirection ?? 'unknown',
      checks,
      expectedIdentity,
      metadataComparison,
      pixelQuality,
      advisoryVision,
      rejectionReasons,
      warnings,
      confirmationReason,
      validatedAt,
    };
  }
}

export const vehicleImageValidationService = new VehicleImageValidationService();
