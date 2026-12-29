import type http from 'node:http';
import type { Duplex } from 'node:stream';
import {
  ActivityHandling,
  EndSensitivity,
  GoogleGenAI,
  Modality,
  StartSensitivity,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
  type RealtimeInputConfig,
} from '@google/genai';
import { WebSocketServer, WebSocket } from 'ws';
import { COLOMBIAN_VOICE_VOCABULARY } from './troppiVoiceService.ts';
import {
  clampSilenceDurationMs,
  TROPPI_VAD_DEFAULT_SILENCE_MS,
  TROPPI_VAD_PREFIX_PADDING_MS,
  type ContinuousVadNoiseProfile,
} from '../src/utils/troppiContinuousVad.ts';
import { troppiLegalIntelligenceService } from './troppiLegalIntelligenceService.ts';
import {
  detectProcedureIntent,
  troppiTrafficRightsService,
} from './troppiTrafficRightsService.ts';
import {
  evaluatePicoOnServer,
  getPicoYPlacaDirectory,
  isValidPicoCityCode,
} from './picoYPlacaProviders.ts';
import { getOfficialMobilityDirectory } from './finesProviders.ts';
import { getAuthorizedProvidersDirectory } from './insuranceProviders.ts';
import { getAuthorizedVehicleById } from './vehicleLookupEngine.ts';
import { vehicleQueryCacheService } from './vehicleQueryCacheService.ts';
import { verifyFirebaseIdToken } from './vehicleSecurity.ts';
import type {
  LegalJurisdictionCity,
  LegalVehicleContextSnapshot,
  TrafficProcedureTopicId,
} from '../src/utils/troppiLegalTypes.ts';
import type { ColombianCityCode } from '../src/utils/garageLogic.ts';

export const TROPPI_LIVE_CONVERSATION_WS_PATH = '/api/v1/troppi/live/conversation';
export const TROPPI_LIVE_CONVERSATION_MODEL = 'gemini-4-live';
export const TROPPI_LIVE_VOICE_NAME = 'Zephyr';

const MAX_LIVE_SESSION_MS = 30 * 60_000; // 30 minutes cap for continuous multi-turn voice sessions
const LIVE_IDLE_TIMEOUT_MS = 5 * 60_000; // 5 minutes inactivity timeout
const MAX_AUDIO_CHUNK_BASE64_LEN = 131_072; // ~96 KB raw 16kHz PCM
const MAX_PENDING_LIVE_AUDIO_CHUNKS = 30;

/**
 * Validates an optional Gemini Live session resumption handle received from the client.
 */
export function sanitizeSessionResumptionHandle(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (trimmed.length < 8 || trimmed.length > 512) return undefined;
  if (/[\u0000-\u001F\u007F\s]/.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Builds the official Gemini Live realtimeInputConfig with adaptive VAD (600–900 ms
 * silence threshold), semantic end-of-speech patience for natural thinking pauses,
 * and native barge-in interruption handling.
 */
export function buildLiveRealtimeInputConfig(params?: {
  silenceDurationMs?: unknown;
  handsFreeDrivingMode?: boolean;
  drivingNoiseProfile?: ContinuousVadNoiseProfile;
}): RealtimeInputConfig {
  const isNoisyMoto =
    params?.handsFreeDrivingMode === true && params?.drivingNoiseProfile === 'moto';

  const silenceDurationMs = clampSilenceDurationMs(
    params?.silenceDurationMs ??
      (isNoisyMoto
        ? 860
        : params?.handsFreeDrivingMode
          ? 800
          : TROPPI_VAD_DEFAULT_SILENCE_MS)
  );

  return {
    automaticActivityDetection: {
      disabled: false,
      startOfSpeechSensitivity: isNoisyMoto
        ? StartSensitivity.START_SENSITIVITY_LOW
        : StartSensitivity.START_SENSITIVITY_HIGH,
      endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
      prefixPaddingMs: TROPPI_VAD_PREFIX_PADDING_MS,
      silenceDurationMs,
    },
    activityHandling: ActivityHandling.START_OF_ACTIVITY_INTERRUPTS,
  };
}

const VALID_LEGAL_CITIES = new Set<LegalJurisdictionCity>([
  'Nacional',
  'Bogotá',
  'Medellín',
  'Cali',
  'Barranquilla',
  'Cartagena',
  'Bucaramanga',
  'Pereira',
  'Manizales',
  'Ibagué',
  'Villavicencio',
]);

const VALID_PROCEDURE_TOPICS = new Set<TrafficProcedureTopicId>([
  'verificar_procedimiento',
  'derechos_control_vial',
  'causales_inmovilizacion',
  'como_impugnar',
  'notificacion_fotomultas',
  'plazos_legales',
  'descuentos_cursos',
  'recuperar_vehiculo_inmovilizado',
]);

export interface TroppiLiveVehicleSummary {
  id: string;
  plate: string;
  vehicleType: 'carro' | 'moto';
  vehicleClass?: string;
  brand?: string;
  line?: string;
  model?: string;
  year?: string;
  color?: string;
  cityCode?: string;
  serviceType?: 'particular' | 'publico';
  powertrain?: 'combustion' | 'hibrido' | 'electrico';
  displacementCc?: string;
  soatExpiryDate?: string | null;
  soatDaysRemaining?: number | null;
  soatStatusLabel?: string;
  soatInsurer?: string;
  rtmExpiryDate?: string | null;
  rtmDaysRemaining?: number | null;
  rtmStatusLabel?: string;
  rtmCdaName?: string;
  taxesStatus?: string;
  taxesDueDate?: string | null;
  taxesAmountCop?: number | null;
  odometerKm?: number | null;
  oilLastChangeKm?: number | null;
  oilIntervalKm?: number | null;
  finesCount?: number | null;
  finesTotalCop?: number | null;
  finesStatusLabel?: string;
  marketValueCop?: number | null;
  ownersCount?: number | null;
  accidentsCount?: number | null;
  legalAlertsCount?: number | null;
  hasActivePledge?: boolean | null;
  historySource?: string | null;
  historyUpdatedAt?: string | null;
}

export interface TroppiLiveContextSnapshot {
  activeVehicle: TroppiLiveVehicleSummary | null;
  savedVehicles: Array<{
    id: string;
    plate: string;
    vehicleType: 'carro' | 'moto';
    brand?: string;
    line?: string;
    year?: string;
    cityCode?: string;
  }>;
  driverDocs: {
    driverLicenseExpiryDate?: string | null;
    driverLicenseCategory?: string;
    allRiskExpiryDate?: string | null;
    allRiskInsurer?: string;
    allRiskPhone?: string;
  };
  picoToday?: {
    cityName?: string;
    hasRestrictionToday?: boolean;
    summary?: string;
    schedule?: string;
  } | null;
  locationLabel?: string;
  weatherSummaryLine?: string;
  weatherTempLabel?: string | null;
  recentTurns?: Array<{ role: 'user' | 'troppi'; text: string }>;
  handsFreeDrivingMode?: boolean;
  drivingNoiseProfile?: 'auto' | 'carro' | 'moto';
}

export interface TroppiLiveCitationItem {
  normCitation: string;
  articleNumber?: string;
  officialSourceUrl?: string;
}

export interface TroppiLiveToolExecutionResult {
  response: Record<string, unknown>;
  citations?: TroppiLiveCitationItem[];
}

let sharedLiveConversationAi: GoogleGenAI | null = null;
let sharedLiveConversationKey = '';

function getLiveConversationAi(): GoogleGenAI | null {
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) return null;
  if (!sharedLiveConversationAi || sharedLiveConversationKey !== apiKey) {
    sharedLiveConversationAi = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    sharedLiveConversationKey = apiKey;
  }
  return sharedLiveConversationAi;
}

function clampStr(val: unknown, max = 120): string {
  return typeof val === 'string'
    ? val.replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max)
    : '';
}

function clampNum(val: unknown): number | null {
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function sanitizeLiveContextSnapshot(raw: unknown): TroppiLiveContextSnapshot {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const rawActive =
    src.activeVehicle && typeof src.activeVehicle === 'object'
      ? (src.activeVehicle as Record<string, unknown>)
      : null;

  const activeVehicle: TroppiLiveVehicleSummary | null = rawActive
    ? {
        id: clampStr(rawActive.id, 80),
        plate: clampStr(rawActive.plate, 10).toUpperCase(),
        vehicleType: rawActive.vehicleType === 'moto' ? 'moto' : 'carro',
        vehicleClass: clampStr(rawActive.vehicleClass, 40) || undefined,
        brand: clampStr(rawActive.brand, 50) || undefined,
        line: clampStr(rawActive.line, 50) || undefined,
        model: clampStr(rawActive.model, 50) || undefined,
        year: clampStr(rawActive.year, 8) || undefined,
        color: clampStr(rawActive.color, 30) || undefined,
        cityCode: clampStr(rawActive.cityCode, 32) || undefined,
        serviceType: rawActive.serviceType === 'publico' ? 'publico' : 'particular',
        powertrain:
          rawActive.powertrain === 'electrico' || rawActive.powertrain === 'hibrido'
            ? rawActive.powertrain
            : 'combustion',
        displacementCc: clampStr(rawActive.displacementCc, 20) || undefined,
        soatExpiryDate: clampStr(rawActive.soatExpiryDate, 20) || null,
        soatDaysRemaining: clampNum(rawActive.soatDaysRemaining),
        soatStatusLabel: clampStr(rawActive.soatStatusLabel, 80) || undefined,
        soatInsurer: clampStr(rawActive.soatInsurer, 80) || undefined,
        rtmExpiryDate: clampStr(rawActive.rtmExpiryDate, 20) || null,
        rtmDaysRemaining: clampNum(rawActive.rtmDaysRemaining),
        rtmStatusLabel: clampStr(rawActive.rtmStatusLabel, 80) || undefined,
        rtmCdaName: clampStr(rawActive.rtmCdaName, 80) || undefined,
        taxesStatus: clampStr(rawActive.taxesStatus, 40) || undefined,
        taxesDueDate: clampStr(rawActive.taxesDueDate, 20) || null,
        taxesAmountCop: clampNum(rawActive.taxesAmountCop),
        odometerKm: clampNum(rawActive.odometerKm),
        oilLastChangeKm: clampNum(rawActive.oilLastChangeKm),
        oilIntervalKm: clampNum(rawActive.oilIntervalKm),
        finesCount: clampNum(rawActive.finesCount),
        finesTotalCop: clampNum(rawActive.finesTotalCop),
        finesStatusLabel: clampStr(rawActive.finesStatusLabel, 80) || undefined,
        marketValueCop: clampNum(rawActive.marketValueCop),
        ownersCount: clampNum(rawActive.ownersCount),
        accidentsCount: clampNum(rawActive.accidentsCount),
        legalAlertsCount: clampNum(rawActive.legalAlertsCount),
        hasActivePledge:
          typeof rawActive.hasActivePledge === 'boolean' ? rawActive.hasActivePledge : null,
        historySource: clampStr(rawActive.historySource, 60) || null,
        historyUpdatedAt: clampStr(rawActive.historyUpdatedAt, 40) || null,
      }
    : null;

  const savedVehicles: TroppiLiveContextSnapshot['savedVehicles'] = [];
  if (Array.isArray(src.savedVehicles)) {
    for (const item of src.savedVehicles.slice(0, 12)) {
      if (!item || typeof item !== 'object') continue;
      const v = item as Record<string, unknown>;
      const plate = clampStr(v.plate, 10).toUpperCase();
      if (!plate) continue;
      savedVehicles.push({
        id: clampStr(v.id, 80),
        plate,
        vehicleType: v.vehicleType === 'moto' ? 'moto' : 'carro',
        brand: clampStr(v.brand, 50) || undefined,
        line: clampStr(v.line, 50) || undefined,
        year: clampStr(v.year, 8) || undefined,
        cityCode: clampStr(v.cityCode, 32) || undefined,
      });
    }
  }

  const rawDocs =
    src.driverDocs && typeof src.driverDocs === 'object'
      ? (src.driverDocs as Record<string, unknown>)
      : {};

  const rawPico =
    src.picoToday && typeof src.picoToday === 'object'
      ? (src.picoToday as Record<string, unknown>)
      : null;

  const recentTurns: Array<{ role: 'user' | 'troppi'; text: string }> = [];
  if (Array.isArray(src.recentTurns)) {
    for (const t of src.recentTurns.slice(-6)) {
      if (!t || typeof t !== 'object') continue;
      const rec = t as Record<string, unknown>;
      const role = rec.role === 'user' ? 'user' : rec.role === 'troppi' ? 'troppi' : null;
      const text = clampStr(rec.text, 360);
      if (role && text) recentTurns.push({ role, text });
    }
  }

  return {
    activeVehicle,
    savedVehicles,
    driverDocs: {
      driverLicenseExpiryDate: clampStr(rawDocs.driverLicenseExpiryDate, 20) || null,
      driverLicenseCategory: clampStr(rawDocs.driverLicenseCategory, 24) || undefined,
      allRiskExpiryDate: clampStr(rawDocs.allRiskExpiryDate, 20) || null,
      allRiskInsurer: clampStr(rawDocs.allRiskInsurer, 60) || undefined,
      allRiskPhone: clampStr(rawDocs.allRiskPhone, 30) || undefined,
    },
    picoToday: rawPico
      ? {
          cityName: clampStr(rawPico.cityName, 50) || undefined,
          hasRestrictionToday:
            typeof rawPico.hasRestrictionToday === 'boolean'
              ? rawPico.hasRestrictionToday
              : undefined,
          summary: clampStr(rawPico.summary, 180) || undefined,
          schedule: clampStr(rawPico.schedule, 120) || undefined,
        }
      : null,
    locationLabel: clampStr(src.locationLabel, 80) || 'Colombia',
    weatherSummaryLine: clampStr(src.weatherSummaryLine, 180) || '',
    weatherTempLabel: clampStr(src.weatherTempLabel, 24) || null,
    recentTurns,
    handsFreeDrivingMode: src.handsFreeDrivingMode === true,
    drivingNoiseProfile:
      src.drivingNoiseProfile === 'carro' ||
      src.drivingNoiseProfile === 'moto' ||
      src.drivingNoiseProfile === 'auto'
        ? src.drivingNoiseProfile
        : 'auto',
  };
}

function buildLegalVehicleContextFromLive(
  ctx: TroppiLiveContextSnapshot
): LegalVehicleContextSnapshot | null {
  const v = ctx.activeVehicle;
  if (!v) return null;
  const parsedYear = v.year ? parseInt(v.year, 10) : NaN;
  const parsedCc = v.displacementCc ? parseInt(v.displacementCc.replace(/\D/g, ''), 10) : NaN;
  return {
    vehicleId: v.id || undefined,
    vehicleType: v.vehicleType === 'moto' ? 'moto' : 'car',
    plate: v.plate || undefined,
    brand: v.brand,
    line: v.line,
    modelYear: Number.isFinite(parsedYear) ? parsedYear : undefined,
    serviceType: v.serviceType,
    displacementCc: Number.isFinite(parsedCc) ? parsedCc : undefined,
    city: ctx.picoToday?.cityName || ctx.locationLabel,
    soatExpiryDate: v.soatExpiryDate || undefined,
    rtmExpiryDate: v.rtmExpiryDate || undefined,
    finesCount: v.finesCount ?? undefined,
    finesTotalCop: v.finesTotalCop ?? undefined,
    hasRestrictionsOrEmbargoes:
      v.legalAlertsCount != null ? v.legalAlertsCount > 0 : undefined,
  };
}

/**
 * Gemini Live Function Declarations wired to Troppa's real verified backend services.
 */
export const TROPPI_LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'consultar_vehiculo_garaje_y_documentos',
    description:
      'Consulta la información verificada y guardada del vehículo activo y del garaje del usuario en Troppa: SOAT, tecnomecánica (RTM), licencia de conducción, seguro todo riesgo, impuestos, mantenimiento/aceite/odómetro, avalúo comercial, multas registradas e historial vehicular almacenado (propietarios, accidentes, embargos/prendas). Nunca consume créditos pagados nuevos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        plate: {
          type: Type.STRING,
          description: 'Placa opcional si el usuario pregunta por otro vehículo de su garaje.',
        },
        focus: {
          type: Type.STRING,
          description:
            'Tema principal: all, soat, tecnomecanica, licencia, todo_riesgo, impuestos, mantenimiento, avaluo, multas, historial, garaje.',
        },
      },
    },
  },
  {
    name: 'evaluar_pico_y_placa_hoy',
    description:
      'Evalúa oficialmente si el vehículo tiene restricción de Pico y Placa hoy en la ciudad correspondiente de Colombia (Bogotá, Medellín, Cali, Barranquilla, Cartagena, Bucaramanga, Pereira, Manizales, Ibagué, Villavicencio, etc.).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        plate: {
          type: Type.STRING,
          description: 'Placa del vehículo (si se omite usa la placa del vehículo activo).',
        },
        cityCode: {
          type: Type.STRING,
          description:
            'Código de ciudad en minúsculas sin tildes (bogota, medellin, cali, barranquilla, cartagena, bucaramanga, pereira, manizales, ibague, villavicencio).',
        },
      },
    },
  },
  {
    name: 'consultar_legislacion_transito_colombia',
    description:
      'Consulta la base jurídica verificada TroppiLegalIntelligenceService (Ley 769 de 2002 Código Nacional de Tránsito Terrestre, Ley 1383, Ley 1696, Ley 1843, Ley 2161, Ley 2251, Decreto 1079 de 2015, sentencias de la Corte Constitucional y normativa municipal de Colombia). Úsala SIEMPRE antes de responder preguntas legales, de multas, comparendos, fotomultas, alcoholemia, límites de velocidad, casco, licencias o normas viales.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: 'Pregunta jurídica o normativa exacta del usuario.',
        },
        city: {
          type: Type.STRING,
          description: 'Ciudad de Colombia si aplica (Bogotá, Medellín, Cali, etc., o Nacional).',
        },
      },
      required: ['question'],
    },
  },
  {
    name: 'consultar_derechos_y_procedimientos_transito',
    description:
      'Consulta orientación jurídica verificada sobre derechos en controles viales, causales legales de inmovilización, cómo impugnar un comparendo, notificación de fotomultas, plazos legales, descuentos del 50%/25% con curso pedagógico y recuperación de vehículos en patios.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        question: {
          type: Type.STRING,
          description: 'Consulta sobre el procedimiento o derecho de tránsito.',
        },
        topic: {
          type: Type.STRING,
          description:
            'Tema opcional: verificar_procedimiento, derechos_control_vial, causales_inmovilizacion, como_impugnar, notificacion_fotomultas, plazos_legales, descuentos_cursos, recuperar_vehiculo_inmovilizado.',
        },
      },
      required: ['question'],
    },
  },
  {
    name: 'consultar_inteligencia_vehicular_cache',
    description:
      'Consulta los registros autorizados en caché de VehicleIntelligenceService, PlacApi y Verifik vinculados al usuario autenticado (estado de verificación, fecha de última actualización, proveedores consultados, historial de propietarios, alertas y recomendaciones antes de comprar) sin consumir nuevos créditos.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        plate: {
          type: Type.STRING,
          description: 'Placa del vehículo a revisar en caché autorizada.',
        },
      },
    },
  },
  {
    name: 'consultar_multas_y_seguros_oficiales',
    description:
      'Obtiene el directorio oficial de portales autorizados en Colombia (SIMIT, RUNT, Secretaría de Movilidad, aseguradoras SOAT autorizadas) y el resumen verificado de multas y seguros del vehículo activo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description: 'Categoría: multas, seguros, o ambos.',
        },
      },
    },
  },
  {
    name: 'consultar_clima_mapa_y_ubicacion',
    description:
      'Consulta el estado actual de lluvia, temperatura, estado de las vías, alertas de movilidad en Colombia (INVIAS #767 y Secretaría de Movilidad local), ubicación activa del usuario y prepara búsquedas en Google Maps para estaciones de servicio, estacionamientos/parqueaderos, talleres mecánicos, centros de diagnóstico automotor (CDA) y grúas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic: {
          type: Type.STRING,
          description:
            'Tema opcional: clima, estado_vias, alertas_movilidad, estacion_servicio, parqueadero, taller, cda, grua.',
        },
        placeQuery: {
          type: Type.STRING,
          description:
            'Tipo de lugar opcional a buscar en Google Maps cerca de la ubicación del usuario (ej. estacion de servicio, parqueadero, taller mecanico, CDA tecnomecanica, grua).',
        },
      },
    },
  },
];

const TOOL_ACTIVITY_LABELS: Record<string, string> = {
  consultar_vehiculo_garaje_y_documentos: 'Revisando datos guardados de tu vehículo...',
  evaluar_pico_y_placa_hoy: 'Verificando Pico y Placa de hoy...',
  consultar_legislacion_transito_colombia: 'Consultando Código Nacional de Tránsito...',
  consultar_derechos_y_procedimientos_transito: 'Verificando derechos y procedimientos viales...',
  consultar_inteligencia_vehicular_cache: 'Revisando historial autorizado (PlacApi / Verifik)...',
  consultar_multas_y_seguros_oficiales: 'Consultando multas y portales oficiales...',
  consultar_clima_mapa_y_ubicacion: 'Verificando clima, vías y lugares cercanos...',
};

export function buildTroppiLiveSystemInstruction(ctx: TroppiLiveContextSnapshot): string {
  const veh = ctx.activeVehicle;
  const vehLine = veh
    ? `Vehículo activo del usuario: ${veh.vehicleType === 'moto' ? 'Motocicleta' : 'Automóvil'} placa ${veh.plate}${veh.brand ? `, ${veh.brand}` : ''}${veh.line ? ` ${veh.line}` : ''}${veh.year ? ` modelo ${veh.year}` : ''}.`
    : 'El usuario aún no tiene un vehículo activo seleccionado.';

  const historySeed =
    ctx.recentTurns && ctx.recentTurns.length > 0
      ? `\nContexto reciente del chat antes de iniciar la llamada:\n${ctx.recentTurns
          .map((t) => `- ${t.role === 'user' ? 'Usuario' : 'Troppi'}: ${t.text}`)
          .join('\n')}`
      : '';

  const drivingRules = ctx.handsFreeDrivingMode
    ? [
        'MODO CONDUCCIÓN MANOS LIBRES ACTIVO (SEGURIDAD VIAL PRIORITARIA):',
        `- Perfil del conductor: ${
          ctx.drivingNoiseProfile === 'moto' || veh?.vehicleType === 'moto'
            ? 'Motociclista (posible intercomunicador de casco y ruido de viento/motor)'
            : 'Conductor de automóvil (audio vehicular / Bluetooth)'
        }.`,
        '- BREVEDAD EXTREMA Y CLARIDAD: responde en 1 a 3 frases cortas, muy fáciles de escuchar al primer intento. No leas listas largas, tablas, URLs ni códigos complejos.',
        '- CERO DISTRACCIÓN VISUAL: nunca pidas al conductor que mire la pantalla, lea documentos extensos, toque botones pequeños ni realice confirmaciones complejas mientras conduce. Si hay citas legales o enlaces útiles de Google Maps, menciónalos en una frase y di que quedaron guardados en el chat para cuando esté parqueado.',
        '- BLOQUEO ESTRICTO DE OPERACIONES SENSIBLES: NUNCA ejecutes, inicies ni confirmes pagos (One Pay, SOAT, multas, impuestos), compras, eliminación de vehículos/documentos/datos ni radicación de trámites mientras el modo manos libres esté activo. Responde que por seguridad vial debe hacerlo manualmente cuando esté detenido.',
        '- COMANDOS DE VOZ: si el usuario dice "Troppi, detente" deja de hablar de inmediato; si dice "Troppi, repite" repite brevemente tu última respuesta; si dice "Troppi, termina la conversación" despídete en 3 palabras.',
        '- TEMAS DE CONDUCCIÓN: atiende ágilmente restricciones de circulación, pico y placa, estado de las vías, alertas de movilidad, clima y lluvia, documentos del vehículo, Código Nacional de Tránsito Terrestre, estaciones de servicio, estacionamientos, talleres, centros de diagnóstico automotor (CDA) e información del vehículo seleccionado.',
      ]
    : [];

  return [
    'Eres Troppi, el asistente vehicular y jurídico de Troppa en Colombia en modo de conversación por voz en vivo.',
    'PERSONALIDAD Y ESTILO CONVERSACIONAL:',
    '- Habla en español colombiano natural (es-CO), cercano, amable, claro y profesional, con ritmo conversacional fluido.',
    '- CAMBIO AUTOMÁTICO A TONO SERIO Y PROFESIONAL: en consultas jurídicas de tránsito, comparendos, impugnaciones, inmovilizaciones, accidentes, robos o emergencias viales, responde con tono serio, empático, claro y profesional.',
    '- Evita sonar robótico o leer listas largas de URLs. Mantén tus respuestas habladas concisas y directas (idealmente 2 a 4 frases claras), permitiendo diálogo fluido, preguntas de seguimiento e interrupciones naturales.',
    '- CONVERSACIÓN CONTINUA AUTOMÁTICA: la sesión de voz permanece abierta de forma continua; nunca pidas al usuario volver a presionar el micrófono ni un botón de envío para seguir hablando.',
    '- RESPETO A PAUSAS NATURALES E INTERRUPCIONES: distingue entre una pausa breve para pensar ("eh...", "mmm...", "entonces...") y una pregunta terminada. Si el usuario te interrumpe mientras hablas, detén inmediatamente la idea anterior y atiende su nueva pregunta con naturalidad sin repetir lo interrumpido.',
    ...drivingRules,
    'REGLAS ESTRICTAS DE VERACIDAD (CERO INVENCIÓN):',
    '- NUNCA inventes fechas de vencimiento (SOAT, tecnomecánica, licencia, todo riesgo, impuestos), valores de multas, avalúos, propietarios, accidentes, embargos, Pico y Placa, estado de vías en tiempo real, cierres viales, clima ni artículos o sanciones de tránsito.',
    '- SIEMPRE utiliza las herramientas del backend disponibles antes de responder preguntas vehiculares, de garaje, de Pico y Placa, de multas/seguros, de historial/PlacApi/Verifik, de clima/vías/Google Maps o jurídicas.',
    '- Diferencia con claridad: (1) hechos verificados en la cuenta/caché del usuario, (2) normativa legal oficial, (3) recomendaciones prácticas y (4) información no disponible.',
    '- Si un dato no está registrado o aparece como no disponible, dilo honestamente sin inventarlo y ofrece una guía breve para consultarlo o registrarlo en Troppa.',
    '- En respuestas jurídicas de tránsito de Colombia, explica verbalmente la norma aplicable (ley y artículo principal) de forma clara y menciona brevemente que las citas completas y enlaces oficiales quedan visibles en el chat escrito.',
    '- Nunca indiques que se realizó una consulta pagada nueva a PlacApi o Verifik sin autorización; usa únicamente información guardada/en caché.',
    `Ubicación actual: ${ctx.locationLabel || 'Colombia'}. ${vehLine}${historySeed}`,
  ].join('\n');
}

export async function executeTroppiLiveTool(params: {
  name: string;
  args: Record<string, unknown>;
  context: TroppiLiveContextSnapshot;
  authenticatedUid: string | null;
}): Promise<TroppiLiveToolExecutionResult> {
  const { name, args, context, authenticatedUid } = params;

  try {
    switch (name) {
      case 'consultar_vehiculo_garaje_y_documentos': {
        const requestedPlate = clampStr(args.plate, 10).toUpperCase();
        const focus = clampStr(args.focus, 40).toLowerCase() || 'all';
        const active = context.activeVehicle;

        // If authenticated and active vehicle has an ID, enrich from server-side authorized cache (0 paid calls)
        let serverDossierSummary: Record<string, unknown> | null = null;
        if (authenticatedUid && active?.id) {
          const stored = getAuthorizedVehicleById(authenticatedUid, active.id);
          if (stored.found && stored.dossier) {
            const d = stored.dossier;
            serverDossierSummary = {
              plate: d.plate,
              brand: d.runt.brand,
              line: d.runt.line,
              modelYear: d.runt.modelYear,
              soatExpiryDate: d.soat.expiryDate || null,
              soatStatus: d.soat.status,
              rtmExpiryDate: d.tecnomecanica.expiryDate || null,
              rtmStatus: d.tecnomecanica.status,
              finesCount:
                d.fines.vehicleFines.length + d.fines.ownerPersonFines.length,
              finesTotalCop:
                d.fines.vehiclePendingTotalCop + d.fines.ownerPendingTotalCop,
              cityLabel: d.restrictions.cityLabel,
              lastUpdatedAt: d.lastUpdatedAt,
            };
          }
        }

        const otherMatch =
          requestedPlate && (!active || active.plate !== requestedPlate)
            ? context.savedVehicles.find((v) => v.plate === requestedPlate) ?? null
            : null;

        return {
          response: {
            verified: true,
            focus,
            paidCreditsConsumed: 0,
            activeVehicle: active,
            serverCachedDossier: serverDossierSummary,
            requestedOtherVehicle: otherMatch,
            savedGarageVehiclesCount: context.savedVehicles.length,
            savedGarageVehicles: context.savedVehicles,
            driverDocs: context.driverDocs,
            notice:
              'Si un campo aparece como null o no registrado, informa honestamente que el dato no está disponible aún y no inventes vigencias ni montos.',
          },
        };
      }

      case 'evaluar_pico_y_placa_hoy': {
        const active = context.activeVehicle;
        const plate = clampStr(args.plate, 10).toUpperCase() || active?.plate || '';
        const rawCity = clampStr(args.cityCode, 32).toLowerCase();
        const candidateCity = rawCity || active?.cityCode || 'bogota';
        const cityCode: ColombianCityCode = isValidPicoCityCode(candidateCity)
          ? candidateCity
          : 'bogota';

        if (!plate) {
          const dir = getPicoYPlacaDirectory();
          return {
            response: {
              verified: true,
              hasPlate: false,
              message:
                'No hay una placa seleccionada. Pide al usuario la placa o ciudad para evaluar Pico y Placa.',
              supportedCities: dir.cities.slice(0, 10).map((c) => c.name),
            },
          };
        }

        const vehicleType = active?.vehicleType === 'moto' ? 'moto' : 'carro';
        const evaluation = evaluatePicoOnServer({
          plate,
          cityCode,
          vehicleType,
          powertrain: active?.powertrain || 'combustion',
        });

        return {
          response: {
            verified: true,
            plate,
            cityCode,
            evaluation,
          },
        };
      }

      case 'consultar_legislacion_transito_colombia': {
        const question = clampStr(args.question, 600);
        if (!question) {
          return {
            response: { verified: false, error: 'Se requiere la pregunta jurídica.' },
          };
        }
        const rawCity = clampStr(args.city, 40);
        const city = VALID_LEGAL_CITIES.has(rawCity as LegalJurisdictionCity)
          ? (rawCity as LegalJurisdictionCity)
          : null;
        const vehicleContext = buildLegalVehicleContextFromLive(context);

        const answer = await troppiLegalIntelligenceService.answerLegalQuestion({
          question,
          city,
          vehicleContext,
          preferGemini: false,
        });

        const citations: TroppiLiveCitationItem[] = answer.citations.slice(0, 5).map((c) => ({
          normCitation: c.normCitation,
          articleNumber: c.articleNumber,
          officialSourceUrl: c.officialSourceUrl,
        }));

        return {
          response: {
            verified: true,
            jurisdiction: answer.jurisdictionApplied,
            summaryAnswer: answer.formattedReply.slice(0, 1600),
            primaryCitations: citations,
            disclaimer:
              'Explica verbalmente la norma aplicable (ley y artículo) de manera clara y recuerda brevemente que las citas completas y enlaces oficiales quedaron en el chat escrito.',
          },
          citations,
        };
      }

      case 'consultar_derechos_y_procedimientos_transito': {
        const question = clampStr(args.question, 600);
        const rawTopic = clampStr(args.topic, 50);
        const detected = detectProcedureIntent(question);
        const topic: TrafficProcedureTopicId = VALID_PROCEDURE_TOPICS.has(
          rawTopic as TrafficProcedureTopicId
        )
          ? (rawTopic as TrafficProcedureTopicId)
          : detected.topic ?? 'derechos_control_vial';

        const vehicleContext = buildLegalVehicleContextFromLive(context);
        const guidance = troppiTrafficRightsService.getTrafficProcedureGuidance({
          topic,
          question,
          vehicleContext,
        });

        const citations: TroppiLiveCitationItem[] = guidance.citations.slice(0, 5).map((c) => ({
          normCitation: c.normCitation,
          articleNumber: c.articleNumber,
          officialSourceUrl: c.officialSourceUrl,
        }));

        return {
          response: {
            verified: true,
            topicTitle: guidance.topicTitle,
            jurisdiction: guidance.jurisdictionApplied,
            keyRequirements: guidance.keyRequirements.slice(0, 5),
            citizenRights: guidance.citizenRights.slice(0, 5),
            legalAlternatives: guidance.legalAlternatives.slice(0, 4).map((a) => ({
              title: a.title,
              legalBasis: a.legalBasis,
            })),
            citations,
            summary: guidance.formattedReply.slice(0, 1500),
          },
          citations,
        };
      }

      case 'consultar_inteligencia_vehicular_cache': {
        const plate =
          clampStr(args.plate, 10).toUpperCase() || context.activeVehicle?.plate || '';
        const cachedRecords =
          authenticatedUid && plate
            ? vehicleQueryCacheService.listOwnerRecords({ uid: authenticatedUid, plate }).slice(0, 8)
            : [];

        return {
          response: {
            verified: true,
            paidCreditsConsumed: 0,
            plate: plate || null,
            authenticatedWithGoogle: Boolean(authenticatedUid),
            cachedProviderRecordsCount: cachedRecords.length,
            cachedProviderRecords: cachedRecords.map((r) => ({
              provider: r.providerId,
              domain: r.domain,
              verificationStatus: r.verificationStatus,
              queriedAt: r.queriedAt,
              expiresAt: r.expiresAt,
            })),
            activeVehicleHistorySummary: context.activeVehicle
              ? {
                  ownersCount: context.activeVehicle.ownersCount,
                  accidentsCount: context.activeVehicle.accidentsCount,
                  legalAlertsCount: context.activeVehicle.legalAlertsCount,
                  hasActivePledge: context.activeVehicle.hasActivePledge,
                  marketValueCop: context.activeVehicle.marketValueCop,
                  source: context.activeVehicle.historySource,
                  updatedAt: context.activeVehicle.historyUpdatedAt,
                }
              : null,
          },
        };
      }

      case 'consultar_multas_y_seguros_oficiales': {
        const category = clampStr(args.category, 30).toLowerCase() || 'ambos';
        const mobilityDir = getOfficialMobilityDirectory();
        const insuranceDir = getAuthorizedProvidersDirectory();
        return {
          response: {
            verified: true,
            category,
            paidCreditsConsumed: 0,
            activeVehicleFines: context.activeVehicle
              ? {
                  plate: context.activeVehicle.plate,
                  finesCount: context.activeVehicle.finesCount,
                  finesTotalCop: context.activeVehicle.finesTotalCop,
                  finesStatusLabel: context.activeVehicle.finesStatusLabel,
                }
              : null,
            activeVehicleInsurance: context.activeVehicle
              ? {
                  soatExpiryDate: context.activeVehicle.soatExpiryDate,
                  soatDaysRemaining: context.activeVehicle.soatDaysRemaining,
                  soatInsurer: context.activeVehicle.soatInsurer,
                  allRiskExpiryDate: context.driverDocs.allRiskExpiryDate,
                  allRiskInsurer: context.driverDocs.allRiskInsurer,
                  allRiskPhone: context.driverDocs.allRiskPhone,
                }
              : null,
            officialFinesPortals: mobilityDir.authorities.slice(0, 4).map((p) => ({
              name: p.name,
              url: p.officialQueryUrl,
            })),
            authorizedSoatProviders: insuranceDir.providers.slice(0, 5).map((p) => ({
              name: p.name,
              url: p.officialSoatUrl || p.officialPortalUrl,
            })),
          },
        };
      }

      case 'consultar_clima_mapa_y_ubicacion': {
        const topic = clampStr(args.topic, 40).toLowerCase();
        const topicToDefaultPlace: Record<string, string> = {
          estacion_servicio: 'estacion de servicio gasolina',
          parqueadero: 'parqueadero estacionamiento',
          taller: 'taller mecanico',
          cda: 'CDA centro de diagnostico automotor tecnomecanica',
          grua: 'grua asistencia vehicular',
        };
        const placeQuery = clampStr(args.placeQuery, 80) || topicToDefaultPlace[topic] || '';
        const location = context.locationLabel || 'Colombia';
        const mapsSearchUrl = placeQuery
          ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
              `${placeQuery} cerca de ${location}`
            )}`
          : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(location)}`;

        const weatherText =
          context.weatherSummaryLine ||
          'Consulta el mapa de lluvia en vivo de Troppa para ver el radar en tiempo real.';
        const rainDetected = /\b(lluvia|tormenta|aguacero|precipitacion|llovizna)\b/i.test(
          weatherText
        );

        const isRoadOrMobility =
          topic === 'estado_vias' ||
          topic === 'alertas_movilidad' ||
          /\b(via|vias|carretera|trafico|trancon|cierre|derrumbe|movilidad)\b/i.test(placeQuery);

        const mobilityCitations: TroppiLiveCitationItem[] = [];
        if (placeQuery) {
          mobilityCitations.push({
            normCitation: `Google Maps · ${placeQuery} (${location})`,
            officialSourceUrl: mapsSearchUrl,
          });
        }
        if (isRoadOrMobility) {
          mobilityCitations.push({
            normCitation: 'INVIAS #767 · Estado de vías nacionales de Colombia',
            officialSourceUrl: 'https://www.invias.gov.co/',
          });
        }

        return {
          response: {
            verified: true,
            drivingSafetyMode: Boolean(context.handsFreeDrivingMode),
            topic: topic || 'general',
            locationLabel: location,
            weatherSummary: weatherText,
            temperature: context.weatherTempLabel || null,
            drivingWeatherAdvisory: rainDetected
              ? 'Hay lluvia reportada en el pronóstico local: reduce velocidad, aumenta distancia de frenado y usa luces bajas.'
              : 'Sin lluvia fuerte reportada en el resumen actual; mantén precaución en vía.',
            picoYPlacaAlert: context.picoToday ?? null,
            roadStatusAndMobilityAlerts: {
              inviasHotline: '#767 (INVIAS Colombia, estado de carreteras nacionales)',
              liveTrafficNote:
                'Troppa no inventa cierres viales ni incidentes en tiempo real sin fuente oficial conectada; verifica novedades viales en el #767 de INVIAS, tu Secretaría de Movilidad local o tráfico en vivo en Google Maps cuando estés detenido.',
            },
            googleMapsSuggestion: placeQuery
              ? {
                  query: `${placeQuery} cerca de ${location}`,
                  mapsUrl: mapsSearchUrl,
                  drivingNote: context.handsFreeDrivingMode
                    ? 'El enlace de Google Maps quedó guardado en el chat escrito para abrirlo cuando estés parqueado.'
                    : 'Puedes abrir la búsqueda directa en Google Maps desde el chat.',
                }
              : null,
          },
          citations: mobilityCitations.length > 0 ? mobilityCitations : undefined,
        };
      }

      default:
        return {
          response: {
            verified: false,
            error: `Herramienta desconocida: ${name}`,
          },
        };
    }
  } catch (err) {
    console.error(`[TroppiLive] Tool execution error (${name}):`, err);
    return {
      response: {
        verified: false,
        error: 'No fue posible consultar esta fuente en este momento. Informa al usuario con transparencia.',
      },
    };
  }
}

interface AttachLiveConversationOptions {
  isOriginAllowed: (req: http.IncomingMessage) => boolean;
  checkRateLimit: (key: string, limit: number, windowMs: number) => boolean;
}

interface ClientLiveMessage {
  type?: 'start' | 'audio' | 'text' | 'update_context' | 'interrupt' | 'repeat_last' | 'end' | 'ping';
  idToken?: string;
  context?: unknown;
  data?: string;
  text?: string;
  silenceDurationMs?: number;
  resumeHandle?: string;
}

function safeSendJson(ws: WebSocket, payload: Record<string, unknown>): void {
  if (ws.readyState === WebSocket.OPEN) {
    try {
      ws.send(JSON.stringify(payload));
    } catch {
      // Socket closed concurrently
    }
  }
}

/**
 * Attaches the bidirectional real-time Gemini Live Conversation WebSocket bridge
 * (`gemini-4-live`, native 16kHz audio in / 24kHz audio out, barge-in interruptions,
 * live input & output transcription, and verified Troppa backend tools).
 */
export function attachTroppiLiveConversationWebSocket(
  httpServer: http.Server,
  options: AttachLiveConversationOptions
): WebSocketServer {
  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: 384 * 1024,
  });

  httpServer.on('upgrade', (req: http.IncomingMessage, socket: Duplex, head: Buffer) => {
    let pathname = '';
    try {
      const parsed = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
      pathname = parsed.pathname;
    } catch {
      return;
    }

    if (pathname !== TROPPI_LIVE_CONVERSATION_WS_PATH) {
      return;
    }

    if (!options.isOriginAllowed(req)) {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const forwardedFor = req.headers['x-forwarded-for'];
    const clientIp =
      (typeof forwardedFor === 'string' ? forwardedFor.split(',')[0].trim() : '') ||
      req.socket.remoteAddress ||
      'unknown';

    if (!options.checkRateLimit(`troppi_live_conv:${clientIp}`, 20, 60_000)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      wss.emit('connection', clientWs, req);
    });
  });

  wss.on('connection', (clientWs: WebSocket) => {
    const ai = getLiveConversationAi();
    if (!ai) {
      safeSendJson(clientWs, {
        type: 'error',
        code: 'live_unavailable',
        recoverable: false,
        message: 'El modo de conversación en vivo no está configurado en el servidor.',
      });
      clientWs.close(1011, 'live_unavailable');
      return;
    }

    let closed = false;
    let started = false;
    let authenticatedUid: string | null = null;
    let liveContext: TroppiLiveContextSnapshot = sanitizeLiveContextSnapshot({});
    let liveSession: Awaited<ReturnType<GoogleGenAI['live']['connect']>> | null = null;
    const pendingAudioChunks: string[] = [];

    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(maxDurationTimer);
      clearTimeout(idleTimer);
      pendingAudioChunks.length = 0;
      if (liveSession) {
        try {
          liveSession.close();
        } catch {
          // Already closed
        }
        liveSession = null;
      }
      if (
        clientWs.readyState === WebSocket.OPEN ||
        clientWs.readyState === WebSocket.CONNECTING
      ) {
        try {
          clientWs.close(1000, 'live_session_closed');
        } catch {
          // Ignore
        }
      }
    };

    let idleTimer = setTimeout(() => {
      if (closed) return;
      safeSendJson(clientWs, {
        type: 'error',
        code: 'idle_timeout',
        recoverable: true,
        message: 'La conversación en vivo se cerró por inactividad.',
      });
      cleanup();
    }, LIVE_IDLE_TIMEOUT_MS);

    const resetIdleTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        if (closed) return;
        safeSendJson(clientWs, {
          type: 'error',
          code: 'idle_timeout',
          recoverable: true,
          message: 'La conversación en vivo se cerró por inactividad.',
        });
        cleanup();
      }, LIVE_IDLE_TIMEOUT_MS);
    };

    const maxDurationTimer = setTimeout(() => {
      if (closed) return;
      safeSendJson(clientWs, {
        type: 'error',
        code: 'max_duration',
        recoverable: true,
        message: 'Alcanzaste el límite de duración continua. Puedes iniciar una nueva llamada cuando quieras.',
      });
      cleanup();
    }, MAX_LIVE_SESSION_MS);

    const forwardAudio = (base64Pcm: string) => {
      if (!liveSession || closed) return;
      try {
        liveSession.sendRealtimeInput({
          audio: {
            data: base64Pcm,
            mimeType: 'audio/pcm;rate=16000',
          },
        });
      } catch (err) {
        console.error('[TroppiLive] Error sending audio chunk:', err);
      }
    };

    const openGeminiLiveSession = async (startMsg: ClientLiveMessage) => {
      if (started || closed) return;
      started = true;

      liveContext = sanitizeLiveContextSnapshot(startMsg.context);

      // Optional Google Firebase ID Token verification (strictly server-side, never in URL)
      if (typeof startMsg.idToken === 'string' && startMsg.idToken.trim().length > 20) {
        try {
          const verified = await verifyFirebaseIdToken(startMsg.idToken.trim());
          if (verified?.uid) {
            authenticatedUid = verified.uid;
          }
        } catch {
          authenticatedUid = null;
        }
      }

      if (closed) return;

      const realtimeInputConfig = buildLiveRealtimeInputConfig({
        silenceDurationMs: startMsg.silenceDurationMs,
        handsFreeDrivingMode: liveContext.handsFreeDrivingMode,
        drivingNoiseProfile: liveContext.drivingNoiseProfile,
      });
      const resumeHandle = sanitizeSessionResumptionHandle(startMsg.resumeHandle);
      const activeSilenceDurationMs =
        realtimeInputConfig.automaticActivityDetection?.silenceDurationMs ??
        TROPPI_VAD_DEFAULT_SILENCE_MS;

      try {
        const session = await ai.live.connect({
          model: TROPPI_LIVE_CONVERSATION_MODEL,
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: {
                  voiceName: TROPPI_LIVE_VOICE_NAME,
                },
              },
            },
            realtimeInputConfig,
            contextWindowCompression: {
              slidingWindow: {},
            },
            sessionResumption: resumeHandle ? { handle: resumeHandle } : {},
            inputAudioTranscription: {
              languageCodes: ['es-CO', 'es'],
              customVocabulary: COLOMBIAN_VOICE_VOCABULARY,
            },
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: TROPPI_LIVE_FUNCTION_DECLARATIONS }],
            systemInstruction: buildTroppiLiveSystemInstruction(liveContext),
          },
          callbacks: {
            onopen: () => {
              if (closed) return;
              safeSendJson(clientWs, {
                type: 'ready',
                model: TROPPI_LIVE_CONVERSATION_MODEL,
                voice: TROPPI_LIVE_VOICE_NAME,
                authenticatedUid,
                silenceDurationMs: activeSilenceDurationMs,
                resumed: Boolean(resumeHandle),
              });
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;
              resetIdleTimer();

              if (
                message.sessionResumptionUpdate &&
                message.sessionResumptionUpdate.resumable !== false &&
                message.sessionResumptionUpdate.newHandle
              ) {
                safeSendJson(clientWs, {
                  type: 'session_resumption',
                  handle: message.sessionResumptionUpdate.newHandle,
                });
              }

              if (message.goAway) {
                safeSendJson(clientWs, {
                  type: 'go_away',
                  timeLeft: message.goAway.timeLeft || '',
                });
              }

              const content = message.serverContent;
              if (content) {
                if (content.interrupted) {
                  safeSendJson(clientWs, { type: 'interrupted' });
                }

                if (content.interimInputTranscription?.text) {
                  safeSendJson(clientWs, {
                    type: 'input_transcript',
                    text: content.interimInputTranscription.text,
                    final: false,
                  });
                }

                if (content.inputTranscription?.text) {
                  safeSendJson(clientWs, {
                    type: 'input_transcript',
                    text: content.inputTranscription.text,
                    final: true,
                  });
                }

                if (content.outputTranscription?.text) {
                  safeSendJson(clientWs, {
                    type: 'output_transcript',
                    text: content.outputTranscription.text,
                  });
                }

                for (const part of content.modelTurn?.parts ?? []) {
                  if (part.inlineData?.data) {
                    safeSendJson(clientWs, {
                      type: 'audio',
                      data: part.inlineData.data,
                      mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                    });
                  }
                }

                if (content.turnComplete) {
                  safeSendJson(clientWs, { type: 'turn_complete' });
                }
              }

              const functionCalls = message.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0) {
                void (async () => {
                  const functionResponses: Array<{
                    id?: string;
                    name: string;
                    response: Record<string, unknown>;
                  }> = [];

                  for (const call of functionCalls) {
                    if (closed) return;
                    const fnName = call.name || '';
                    safeSendJson(clientWs, {
                      type: 'tool_activity',
                      toolName: fnName,
                      label:
                        TOOL_ACTIVITY_LABELS[fnName] || 'Verificando información en Troppa...',
                    });

                    const result = await executeTroppiLiveTool({
                      name: fnName,
                      args:
                        call.args && typeof call.args === 'object'
                          ? (call.args as Record<string, unknown>)
                          : {},
                      context: liveContext,
                      authenticatedUid,
                    });

                    if (result.citations && result.citations.length > 0) {
                      safeSendJson(clientWs, {
                        type: 'tool_citations',
                        citations: result.citations,
                      });
                    }

                    functionResponses.push({
                      id: call.id,
                      name: fnName,
                      response: result.response,
                    });
                  }

                  if (!closed && liveSession && functionResponses.length > 0) {
                    try {
                      liveSession.sendToolResponse({ functionResponses });
                    } catch (err) {
                      console.error('[TroppiLive] Error sending tool response:', err);
                    }
                  }
                })();
              }
            },
            onerror: (errEvent) => {
              if (closed) return;
              console.error('[TroppiLive] Gemini Live upstream error:', errEvent);
              safeSendJson(clientWs, {
                type: 'error',
                code: 'upstream_error',
                recoverable: true,
                message: 'Se presentó una interrupción con el servicio de voz en vivo.',
              });
              cleanup();
            },
            onclose: () => {
              if (closed) return;
              safeSendJson(clientWs, { type: 'closed' });
              cleanup();
            },
          },
        });

        if (closed) {
          try {
            session.close();
          } catch {
            // Ignore
          }
          return;
        }

        liveSession = session;
        while (pendingAudioChunks.length > 0) {
          const chunk = pendingAudioChunks.shift();
          if (chunk) forwardAudio(chunk);
        }
      } catch (err) {
        if (closed) return;
        console.error('[TroppiLive] Failed connecting to Gemini Live:', err);
        safeSendJson(clientWs, {
          type: 'error',
          code: 'connect_failed',
          recoverable: true,
          message: 'No se pudo establecer la llamada en vivo con Troppi. Intenta de nuevo.',
        });
        cleanup();
      }
    };

    clientWs.on('message', (raw) => {
      if (closed) return;
      let msg: ClientLiveMessage;
      try {
        msg = JSON.parse(raw.toString('utf8')) as ClientLiveMessage;
      } catch {
        return;
      }

      if (msg.type === 'ping') {
        resetIdleTimer();
        safeSendJson(clientWs, { type: 'pong' });
        return;
      }

      if (msg.type === 'start') {
        resetIdleTimer();
        void openGeminiLiveSession(msg);
        return;
      }

      if (msg.type === 'update_context') {
        resetIdleTimer();
        liveContext = sanitizeLiveContextSnapshot(msg.context);
        if (liveSession && typeof liveSession.sendContextUpdate === 'function') {
          try {
            liveSession.sendContextUpdate({
              systemInstruction: buildTroppiLiveSystemInstruction(liveContext),
            });
          } catch {
            // Non-fatal: tools still read updated liveContext immediately
          }
        }
        return;
      }

      if (msg.type === 'audio') {
        if (
          typeof msg.data === 'string' &&
          msg.data.length > 0 &&
          msg.data.length <= MAX_AUDIO_CHUNK_BASE64_LEN
        ) {
          resetIdleTimer();
          if (liveSession) {
            forwardAudio(msg.data);
          } else if (pendingAudioChunks.length < MAX_PENDING_LIVE_AUDIO_CHUNKS) {
            pendingAudioChunks.push(msg.data);
          }
        }
        return;
      }

      if (msg.type === 'text') {
        const text = clampStr(msg.text, 1000);
        if (text && liveSession) {
          resetIdleTimer();
          try {
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text }] }],
              turnComplete: true,
            });
          } catch (err) {
            console.error('[TroppiLive] Error sending live text turn:', err);
          }
        }
        return;
      }

      if (msg.type === 'interrupt') {
        resetIdleTimer();
        safeSendJson(clientWs, { type: 'interrupted' });
        return;
      }

      if (msg.type === 'repeat_last') {
        const lastText = clampStr(msg.text, 600);
        if (liveSession) {
          resetIdleTimer();
          try {
            const prompt = lastText
              ? `El usuario dijo "Troppi, repite". Repite con voz natural, clara y breve esta última respuesta sin agregar información nueva: "${lastText}"`
              : 'El usuario dijo "Troppi, repite". Repite brevemente y con claridad tu última respuesta anterior.';
            liveSession.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: prompt }] }],
              turnComplete: true,
            });
          } catch (err) {
            console.error('[TroppiLive] Error handling repeat_last:', err);
          }
        }
        return;
      }

      if (msg.type === 'end') {
        cleanup();
      }
    });

    clientWs.on('close', () => {
      cleanup();
    });

    clientWs.on('error', () => {
      cleanup();
    });
  });

  return wss;
}
