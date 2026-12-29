import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  Copy,
  Download,
  ExternalLink,
  Headphones,
  Mic,
  MicOff,
  Paperclip,
  Pause,
  Phone,
  PhoneOff,
  Play,
  Radio,
  RotateCcw,
  Send,
  SlidersHorizontal,
  Square,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { TroppaSheetShell } from './garage/TroppaSheetShell';
import { useFirebaseAuth } from '../contexts/FirebaseAuthContext';
import { useTroppiVoiceInput } from '../hooks/useTroppiVoiceInput';
import { useTroppiVoiceOutput } from '../hooks/useTroppiVoiceOutput';
import {
  useTroppiLiveConversation,
  type TroppiLiveCommittedTurn,
} from '../hooks/useTroppiLiveConversation';
import {
  readLocalHandsFreePrefs,
  TROPPI_HANDS_FREE_NATIVE_PENDING,
  writeLocalHandsFreePrefs,
  type LocalHandsFreePrefs,
  type TroppiDrivingNoiseProfile,
} from '../utils/troppiHandsFreeLogic';
import type { TroppiLiveContextSnapshot } from '../../server/troppiLiveConversationService';
import {
  buildTroppiReply,
  evaluateAnnualPolicyDoc,
  evaluateLicenseDoc,
  type DriverExtraDocs,
  type TroppiActionId,
  type TroppiAssistantContext,
} from '../utils/troppiAssistantLogic';
import type {
  ComparendoAnalysisResult,
  ExtractedComparendoData,
  LegalDocumentDraftResult,
  LegalDraftDocumentType,
  LegalVehicleContextSnapshot,
  TrafficProcedureGuidanceResult,
  TrafficProcedureTopicId,
  TroppiLegalAnswerResult,
  UserLegalProcedureDoc,
} from '../utils/troppiLegalTypes';

const LEGAL_QUERY_PATTERN =
  /\b(ley\s*\d+|art[ií]culo|art\.?\s*\d+|c[oó]digo\s+(nacional\s+)?de\s+tr[aá]nsito|fotomulta|fotodetecci[oó]n|sast|comparendo|impugn|audiencia|descargos|curso\s+pedag[oó]gico|descuento\s+(de|del|en)\s+(multa|comparendo)|inmoviliz|patios|gr[uú]a|subsanar|60\s+minutos|alcoholemia|embriaguez|alcosensor|casco|choque\s+simple|da[ñn]os\s+materiales|retirar\s+el\s+veh[ií]culo|l[ií]mite\s+de\s+velocidad|velocidad\s+m[aá]xima|zona\s+escolar|ciclista|bicicleta|patineta|veh[ií]culo\s+el[eé]ctrico|prescripci[oó]n|caducidad|cobro\s+coactivo|solidaridad|propietario|c-038|c-321|c-980|c-633|c-530|sentencia|corte\s+constitucional|consejo\s+de\s+estado|decreto\s+\d+|resoluci[oó]n\s+\d+|manual\s+de\s+se[ñn]alizaci[oó]n|se[ñn]al(es)?\s+(reglamentaria|preventiva|informativa|de\s+tr[aá]nsito)|prelaci[oó]n|categor[ií]a\s+(a1|a2|b1|b2|b3|c1|c2|c3|de\s+licencia)|renovaci[oó]n\s+de\s+licencia|primera\s+(revisi[oó]n|tecnomec[aá]nica|rtm)|qu[eé]\s+dice\s+la\s+ley|es\s+legal|me\s+pueden\s+(multar|inmovilizar|quitar|retener)|cu[aá]l\s+es\s+la\s+(multa|sanci[oó]n)|derechos\s+del\s+(conductor|peat[oó]n|ciclista|motociclista)|derechos\s+(en|durante)\s+(un\s+)?(ret[eé]n|control\s+vial)|control\s+vial|ret[eé]n|agente\s+de\s+tr[aá]nsito|polic[ií]a\s+de\s+tr[aá]nsito|parrillero|d[ií]a\s+sin\s+moto|hora\s+valle|pico\s+y\s+placa\s+en\s+(bogot[aá]|medell[ií]n|cali|barranquilla|cartagena|bucaramanga|pereira|manizales|ibagu[eé]|villavicencio)|transporte\s+(p[uú]blico|de\s+carga)|fuec|tarjeta\s+de\s+operaci[oó]n|traspaso\s+a\s+persona\s+indeterminada|c[oó]digo\s+[a-i]\.?\d{2}|derecho\s+de\s+petici[oó]n|solicitud\s+de\s+(informaci[oó]n|audiencia)|recurso\s+(administrativo|de\s+reposici[oó]n|de\s+apelaci[oó]n)|revocatoria\s+directa|borrador(es)?|plazos\s+legales|requisitos\s+legales|procedimiento\s+de\s+tr[aá]nsito|recuperar\s+(mi\s+|un\s+)?veh[ií]culo\s+inmovilizado|sacar\s+(mi\s+|el\s+)?(carro|moto|veh[ií]culo)\s+de\s+patios|mis\s+documentos\s+legales)\b/i;

const ALLOWED_COMPARENDO_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);
const MAX_COMPARENDO_FILE_BYTES = 8 * 1024 * 1024;

type ClientLegalIntent =
  | { kind: 'list_saved_docs' }
  | { kind: 'draft'; draftType: LegalDraftDocumentType }
  | { kind: 'procedure_topic'; topic: TrafficProcedureTopicId }
  | { kind: 'general_legal' };

function detectClientLegalIntent(question: string): ClientLegalIntent {
  const q = question
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (
    /\b(mis\s+borradores|mis\s+documentos\s+legales|borradores\s+guardados|ver\s+mis\s+peticiones)\b/.test(q)
  ) {
    return { kind: 'list_saved_docs' };
  }

  const wantsDraft =
    /\b(borrador|redact|genera|crea|hacer|formato|modelo|plantilla|escribe|escribir|elabora|solicitar|necesito\s+un(a)?)\b/.test(
      q
    );

  if (/\bderecho\s+de\s+peticion\b/.test(q)) {
    return { kind: 'draft', draftType: 'derecho_peticion' };
  }
  if (
    /\bsolicitud\s+de\s+informacion\b/.test(q) ||
    (wantsDraft && /\b(copia\s+del\s+expediente|pruebas|guia\s+de\s+envio|calibracion|soporte)\b/.test(q))
  ) {
    return { kind: 'draft', draftType: 'solicitud_informacion' };
  }
  if (
    /\bsolicitud\s+de\s+audiencia\b/.test(q) ||
    (wantsDraft && /\b(audiencia|descargos|impugnar|impugnacion)\b/.test(q))
  ) {
    return { kind: 'draft', draftType: 'solicitud_audiencia' };
  }
  if (
    /\b(recurso\s+administrativo|recurso\s+de\s+reposicion|recurso\s+de\s+apelacion|revocatoria\s+directa)\b/.test(
      q
    )
  ) {
    return { kind: 'draft', draftType: 'recurso_administrativo' };
  }

  if (
    /\b(recuperar|sacar|retirar)\b.{0,30}\b(inmovilizad|patios)\b/.test(q) ||
    /\borden\s+de\s+(entrega|salida)\b/.test(q)
  ) {
    return { kind: 'procedure_topic', topic: 'recuperar_vehiculo_inmovilizado' };
  }
  if (
    /\b(causal(es)?\s+(legales\s+)?de\s+inmovilizacion|cuando\s+pueden\s+inmovilizar|me\s+pueden\s+inmovilizar|subsanar\s+en\s+60\s+minutos)\b/.test(
      q
    )
  ) {
    return { kind: 'procedure_topic', topic: 'causales_inmovilizacion' };
  }
  if (
    /\b(derechos\s+(en|durante)\s+(un\s+)?(control\s+vial|reten)|control\s+vial|reten\s+de\s+transito|puesto\s+de\s+control)\b/.test(
      q
    )
  ) {
    return { kind: 'procedure_topic', topic: 'derechos_control_vial' };
  }
  if (
    /\b(notificacion\s+de\s+fotomulta|requisitos\s+de\s+fotomulta|fotomulta.{0,25}(notific|plazo|valida|legal|sast))\b/.test(
      q
    )
  ) {
    return { kind: 'procedure_topic', topic: 'notificacion_fotomultas' };
  }
  if (
    /\b(como\s+impugnar|impugnar\s+un\s+comparendo|impugnacion\s+de\s+comparendo|defenderme\s+de\s+un\s+comparendo)\b/.test(
      q
    )
  ) {
    return { kind: 'procedure_topic', topic: 'como_impugnar' };
  }
  if (
    /\b(descuento(s)?\s+(de|del|en)\s+(multa|comparendo)|curso(s)?\s+pedagogico|50%|25%)\b/.test(q)
  ) {
    return { kind: 'procedure_topic', topic: 'descuentos_cursos' };
  }
  if (
    /\b(plazos?\s+legales|dias\s+habiles|cuando\s+prescribe|cuando\s+caduca|termino\s+legal)\b/.test(q)
  ) {
    return { kind: 'procedure_topic', topic: 'plazos_legales' };
  }
  if (
    /\b(procedimiento\s+(de\s+transito\s+)?cumple|requisitos\s+legales\s+de\s+un\s+procedimiento|verificar\s+(un\s+)?procedimiento|es\s+legal\s+este\s+procedimiento)\b/.test(
      q
    )
  ) {
    return { kind: 'procedure_topic', topic: 'verificar_procedimiento' };
  }

  return { kind: 'general_legal' };
}

function isLegalOrNormativeQuery(question: string): boolean {
  return LEGAL_QUERY_PATTERN.test(question);
}

const DRAFT_TYPE_LABELS: Record<LegalDraftDocumentType, string> = {
  derecho_peticion: 'Derecho de petición',
  solicitud_informacion: 'Solicitud de información',
  solicitud_audiencia: 'Solicitud de audiencia',
  recurso_administrativo: 'Recurso administrativo',
};

function buildVehicleSnapshotFromTroppiContext(
  ctx: TroppiAssistantContext
): LegalVehicleContextSnapshot | null {
  const v = ctx.activeVehicle;
  if (!v) return null;

  const parseDaysStatus = (expiryDate: string | null | undefined): 'valid' | 'expiring_soon' | 'expired' | 'unknown' => {
    if (!expiryDate) return 'unknown';
    const ms = Date.parse(`${expiryDate}T23:59:59`);
    if (Number.isNaN(ms)) return 'unknown';
    const days = Math.ceil((ms - Date.now()) / 86_400_000);
    if (days < 0) return 'expired';
    if (days <= 30) return 'expiring_soon';
    return 'valid';
  };

  const pendingFines = (v.meta.fines?.items ?? []).filter((f) => f.status !== 'pagado');
  const finesTotalCop = pendingFines.reduce((sum, f) => sum + (Number(f.amountCop) || 0), 0);
  const ccNum = parseInt(String(v.profile.vehicle.displacementCc ?? '').replace(/\D/g, ''), 10);
  const yearNum = parseInt(String(v.profile.vehicle.year ?? ''), 10);

  const cityMap: Record<string, string> = {
    bogota: 'Bogotá',
    medellin: 'Medellín',
    cali: 'Cali',
    barranquilla: 'Barranquilla',
    bucaramanga: 'Bucaramanga',
    cartagena: 'Cartagena',
    pereira: 'Pereira',
    manizales: 'Manizales',
  };

  return {
    vehicleId: v.id,
    vehicleType: v.profile.vehicle.type === 'moto' ? 'moto' : 'car',
    plate: v.plate,
    brand: v.profile.vehicle.brand || undefined,
    line: v.meta.line || v.profile.vehicle.model || undefined,
    modelYear: Number.isFinite(yearNum) ? yearNum : undefined,
    serviceType: v.meta.serviceType || 'particular',
    displacementCc: Number.isFinite(ccNum) && ccNum > 0 ? ccNum : undefined,
    city: cityMap[v.meta.city] ?? undefined,
    soatStatus: parseDaysStatus(v.profile.documents.soatExpiryDate),
    soatExpiryDate: v.profile.documents.soatExpiryDate ?? undefined,
    rtmStatus: parseDaysStatus(v.profile.documents.rtmExpiryDate),
    rtmExpiryDate: v.profile.documents.rtmExpiryDate ?? undefined,
    finesCount: pendingFines.length,
    finesTotalCop,
  };
}

/** Custom Troppi Mascot inline SVG matching the user's Troppa brand design */
export const TroppiMascotIcon: React.FC<{ className?: string }> = ({ className = 'w-8 h-8' }) => (
  <svg viewBox="0 0 44 44" fill="none" className={className} aria-hidden="true">
    {/* Side headphone pods */}
    <rect x="2.5" y="16" width="5" height="11" rx="2.5" fill="#9EE21E" />
    <rect x="36.5" y="16" width="5" height="11" rx="2.5" fill="#9EE21E" />
    {/* Head shell */}
    <circle cx="22" cy="22" r="16.5" fill="#B5ED33" />
    {/* Subtle top highlight */}
    <path
      d="M12.5 11.5C15.2 8.7 18.5 7.5 22 7.5C25.5 7.5 28.8 8.7 31.5 11.5"
      stroke="#DCFF7A"
      strokeWidth="2.2"
      strokeLinecap="round"
    />
    {/* Glossy dark visor */}
    <rect x="9.5" y="14.5" width="25" height="13.5" rx="6.75" fill="#1F211E" />
    {/* Bright white eyes */}
    <ellipse cx="17.2" cy="20.6" rx="2.2" ry="2.7" fill="#FFFFFF" />
    <ellipse cx="26.8" cy="20.6" rx="2.2" ry="2.7" fill="#FFFFFF" />
    {/* Subtle smile */}
    <path
      d="M19.5 24.4C20.3 25.3 23.7 25.3 24.5 24.4"
      stroke="#B5ED33"
      strokeWidth="1.6"
      strokeLinecap="round"
    />
    {/* Chin accent */}
    <path
      d="M18.5 32.8H25.5"
      stroke="#78A812"
      strokeWidth="2"
      strokeLinecap="round"
    />
  </svg>
);

interface TroppiMessage {
  id: string;
  role: 'user' | 'troppi';
  text: string;
  actionLabel?: string;
  actionId?: TroppiActionId;
  isLegal?: boolean;
  isPending?: boolean;
  legalCitations?: Array<{ normCitation: string; articleNumber?: string }>;
  draftPayload?: LegalDocumentDraftResult;
  analysisPayload?: ComparendoAnalysisResult;
  guidancePayload?: TrafficProcedureGuidanceResult;
  savedDocsList?: UserLegalProcedureDoc[];
  savedToCloud?: boolean;
  savingToCloud?: boolean;
}

const LOCAL_AUTOPLAY_VOICE_KEY = 'troppa_troppi_autoplay_voice';

function readLocalAutoPlayVoicePreference(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(LOCAL_AUTOPLAY_VOICE_KEY);
    if (raw === 'false') return false;
    return true;
  } catch {
    return true;
  }
}

const QUICK_PROMPTS = [
  '¿Tengo pico y placa hoy?',
  '¿Va a llover en mi ubicación?',
  '¿Cómo está mi SOAT?',
  '¿Tengo multas pendientes?',
  'Necesito una grúa o taller',
];

function downloadPlainTextFile(fileName: string, content: string): void {
  try {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'borrador_troppi.txt';
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeName;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Non-fatal fallback
  }
}

export interface TroppiAssistantModalProps {
  open: boolean;
  initialQuery?: string;
  context: TroppiAssistantContext;
  onClose: () => void;
  onExecuteAction: (actionId: TroppiActionId) => void;
}

export const TroppiAssistantModal: React.FC<TroppiAssistantModalProps> = ({
  open,
  initialQuery = '',
  context,
  onClose,
  onExecuteAction,
}) => {
  const {
    user: firebaseUser,
    userProfile,
    cloudData,
    syncTroppiConversation,
    syncUserPreferences,
    saveLegalProcedureDoc,
  } = useFirebaseAuth();
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<TroppiMessage[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [uploadingComparendo, setUploadingComparendo] = useState(false);
  const [localAutoPlayVoice, setLocalAutoPlayVoice] = useState<boolean>(() =>
    readLocalAutoPlayVoicePreference()
  );
  const [localHandsFreePrefs, setLocalHandsFreePrefs] = useState<LocalHandsFreePrefs>(() =>
    readLocalHandsFreePrefs()
  );
  const [showHandsFreeSettings, setShowHandsFreeSettings] = useState(false);
  const conversationIdRef = useRef<string>(`troppi_${Date.now().toString(36)}`);
  const initializedSessionRef = useRef<string | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lastComparendoRef = useRef<ExtractedComparendoData | null>(null);
  const submitQuestionRef = useRef<(questionText: string, source?: 'text' | 'voice') => void>(
    () => {}
  );
  const canSaveTroppi = Boolean(
    firebaseUser && userProfile?.privacySettings.saveTroppiConversations === true
  );

  // Synced with authenticated Google account preferences when signed in; falls back to local preference for guests
  const autoPlayVoice =
    firebaseUser && userProfile
      ? userProfile.preferences.troppiAutoPlayVoice ?? true
      : localAutoPlayVoice;
  const autoPlayVoiceRef = useRef(autoPlayVoice);
  autoPlayVoiceRef.current = autoPlayVoice;

  const handsFreeEnabledPref =
    firebaseUser && userProfile
      ? userProfile.preferences.troppiHandsFreeEnabled ?? localHandsFreePrefs.enabled
      : localHandsFreePrefs.enabled;
  const handsFreeWakeWordPref =
    firebaseUser && userProfile
      ? userProfile.preferences.troppiHandsFreeWakeWord ?? localHandsFreePrefs.wakeWordEnabled
      : localHandsFreePrefs.wakeWordEnabled;
  const drivingNoiseProfilePref: TroppiDrivingNoiseProfile =
    firebaseUser && userProfile
      ? userProfile.preferences.troppiDrivingNoiseProfile ?? localHandsFreePrefs.noiseProfile
      : localHandsFreePrefs.noiseProfile;

  const updateHandsFreePreferences = (patch: Partial<LocalHandsFreePrefs>) => {
    const nextLocal: LocalHandsFreePrefs = {
      enabled: patch.enabled ?? handsFreeEnabledPref,
      wakeWordEnabled: patch.wakeWordEnabled ?? handsFreeWakeWordPref,
      noiseProfile: patch.noiseProfile ?? drivingNoiseProfilePref,
    };
    setLocalHandsFreePrefs(nextLocal);
    writeLocalHandsFreePrefs(nextLocal);
    if (firebaseUser && userProfile) {
      void syncUserPreferences({
        ...userProfile.preferences,
        troppiHandsFreeEnabled: nextLocal.enabled,
        troppiHandsFreeWakeWord: nextLocal.wakeWordEnabled,
        troppiDrivingNoiseProfile: nextLocal.noiseProfile,
      });
    }
  };

  const voiceOutput = useTroppiVoiceOutput({ isOpen: open });

  const messagesRef = useRef<TroppiMessage[]>(messages);
  messagesRef.current = messages;

  const buildLiveContextSnapshot = (): TroppiLiveContextSnapshot => {
    const v = context.activeVehicle;
    const activePlate = (v?.plate || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

    const plateFinesState = activePlate ? context.finesStore?.byPlate?.[activePlate] : undefined;
    const detailedActiveFines = (plateFinesState?.items ?? []).filter(
      (f) => f.status !== 'pagado' && f.status !== 'anulado'
    );
    const metaPendingFines = (v?.meta.fines?.items ?? []).filter((f) => f.status !== 'pagado');
    const finesCount =
      detailedActiveFines.length > 0 ? detailedActiveFines.length : metaPendingFines.length;
    const finesTotalCop =
      detailedActiveFines.length > 0
        ? detailedActiveFines.reduce((sum, f) => sum + (f.pendingAmountCop || 0), 0)
        : metaPendingFines.reduce((sum, f) => sum + (Number(f.amountCop) || 0), 0);
    const finesVerified =
      plateFinesState?.consultationStatus === 'verified' ||
      v?.meta.fines?.consultationStatus === 'verified';

    const matchingHistory = (context.vehicleHistories ?? []).find(
      (h) => h.plate.toUpperCase().replace(/[^A-Z0-9]/g, '') === activePlate
    );

    return {
      activeVehicle: v
        ? {
            id: v.id,
            plate: v.plate,
            vehicleType: v.profile.vehicle.type === 'moto' ? 'moto' : 'carro',
            vehicleClass: v.meta.vehicleClassLabel || undefined,
            brand: v.profile.vehicle.brand || undefined,
            line: v.meta.line || v.profile.vehicle.model || undefined,
            model: v.profile.vehicle.model || undefined,
            year: v.profile.vehicle.year || undefined,
            color: v.meta.color || undefined,
            cityCode: v.meta.city || undefined,
            serviceType: v.meta.serviceType === 'publico' ? 'publico' : 'particular',
            powertrain: v.meta.powertrain || 'combustion',
            displacementCc: v.profile.vehicle.displacementCc || undefined,
            soatExpiryDate: v.profile.documents.soatExpiryDate || null,
            soatDaysRemaining: context.soatEval?.daysRemaining ?? null,
            soatStatusLabel: context.soatEval?.statusLabel || undefined,
            soatInsurer: v.meta.soatInsurer || undefined,
            rtmExpiryDate: v.profile.documents.rtmExpiryDate || null,
            rtmDaysRemaining: context.rtmEval?.daysRemaining ?? null,
            rtmStatusLabel: context.rtmEval?.statusLabel || undefined,
            rtmCdaName: v.meta.rtmCdaName || undefined,
            taxesStatus: v.meta.taxes?.status || undefined,
            taxesDueDate: v.meta.taxes?.dueDate || null,
            taxesAmountCop:
              typeof v.meta.taxes?.amountCop === 'number' && v.meta.taxes.amountCop >= 0
                ? v.meta.taxes.amountCop
                : null,
            odometerKm: v.profile.odometer?.currentKm ?? null,
            oilLastChangeKm: v.profile.oilReminder?.lastChangeKm ?? null,
            oilIntervalKm: v.profile.oilReminder?.intervalKm ?? null,
            finesCount,
            finesTotalCop,
            finesStatusLabel:
              finesCount > 0
                ? `${finesCount} multa(s) pendiente(s)`
                : finesVerified
                  ? 'Sin multas pendientes verificadas'
                  : 'Pendiente de consulta oficial',
            marketValueCop:
              matchingHistory?.marketValueCop ??
              v.meta.authorizedTechnicalInfo?.valorComercialFasecolda ??
              null,
            ownersCount: matchingHistory?.ownersCount ?? null,
            accidentsCount: matchingHistory?.accidentsCount ?? null,
            legalAlertsCount: matchingHistory?.legalAlertsCount ?? null,
            hasActivePledge: matchingHistory?.hasActivePledge ?? null,
            historySource: matchingHistory?.sourceProvider ?? null,
            historyUpdatedAt: matchingHistory?.updatedAt ?? null,
          }
        : null,
      savedVehicles: (context.savedVehicles ?? []).slice(0, 12).map((sv) => ({
        id: sv.id,
        plate: sv.plate,
        vehicleType: sv.profile.vehicle.type === 'moto' ? 'moto' : 'carro',
        brand: sv.profile.vehicle.brand || undefined,
        line: sv.meta.line || sv.profile.vehicle.model || undefined,
        year: sv.profile.vehicle.year || undefined,
        cityCode: sv.meta.city || undefined,
      })),
      driverDocs: {
        driverLicenseExpiryDate: context.driverDocs.driverLicenseExpiryDate,
        driverLicenseCategory: context.driverDocs.driverLicenseCategory,
        allRiskExpiryDate: context.driverDocs.allRiskExpiryDate,
        allRiskInsurer: context.driverDocs.allRiskInsurer,
        allRiskPhone: context.driverDocs.allRiskPhone,
      },
      picoToday: context.picoToday
        ? {
            cityName: context.picoToday.cityName,
            hasRestrictionToday:
              context.picoToday.isRestrictedDay || context.picoToday.isRegionalDay,
            summary: context.picoToday.detail || context.picoToday.headline,
            schedule: context.picoToday.scheduleLabel,
          }
        : null,
      locationLabel: context.locationLabel,
      weatherSummaryLine: context.weatherSummaryLine,
      weatherTempLabel: context.weatherTempLabel,
      recentTurns: messagesRef.current
        .filter((m) => !m.isPending)
        .slice(-6)
        .map((m) => ({ role: m.role, text: m.text.slice(0, 320) })),
    };
  };

  const handleCommitLiveTurn = (turn: TroppiLiveCommittedTurn) => {
    const stamp = Date.now().toString(36);
    const additions: TroppiMessage[] = [];
    if (turn.userText) {
      additions.push({
        id: `u-live-${stamp}`,
        role: 'user',
        text: turn.userText,
      });
    }
    if (turn.troppiText) {
      let fullWritten = turn.troppiText;
      if (turn.citations.length > 0) {
        const citeLines = turn.citations
          .map((c) => {
            const label = c.articleNumber
              ? `${c.normCitation} (Art. ${c.articleNumber})`
              : c.normCitation;
            return c.officialSourceUrl ? `• ${label}: ${c.officialSourceUrl}` : `• ${label}`;
          })
          .join('\n');
        fullWritten = `${turn.troppiText}\n\nFuentes y citas verificadas:\n${citeLines}`;
      }
      additions.push({
        id: `t-live-${stamp}`,
        role: 'troppi',
        text: fullWritten,
        isLegal: turn.citations.length > 0,
        legalCitations: turn.citations.map((c) => ({
          normCitation: c.normCitation,
          articleNumber: c.articleNumber,
        })),
      });
    }

    if (additions.length === 0) return;
    setMessages((prev) => {
      const next = [...prev, ...additions].slice(-40);
      if (canSaveTroppi) {
        persistConversationIfAllowed(turn.userText || 'Conversación en vivo con Troppi', next);
      }
      return next;
    });
  };

  const micInitiatedLiveRef = useRef(false);

  const liveConv = useTroppiLiveConversation({
    isOpen: open,
    authUid: firebaseUser?.uid ?? null,
    getContextSnapshot: buildLiveContextSnapshot,
    getAuthIdToken: async () => {
      if (!firebaseUser) return null;
      try {
        return await firebaseUser.getIdToken();
      } catch {
        return null;
      }
    },
    onCommitTurn: handleCommitLiveTurn,
    onLiveUnavailable: () => {
      if (micInitiatedLiveRef.current) {
        micInitiatedLiveRef.current = false;
        void voice.startListening();
      }
    },
  });

  // Keep active Gemini Live context synced if user switches vehicles mid-session
  useEffect(() => {
    if (liveConv.isActive) {
      liveConv.syncLiveContext();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [context.activeVehicle?.id, context.activeVehicle?.plate, context.locationLabel]);

  const voice = useTroppiVoiceInput({
    isOpen: open,
    onTranscriptChange: (liveText) => {
      setInput(liveText);
    },
    onFinalTranscript: (finalText) => {
      submitQuestionRef.current(finalText, 'voice');
    },
  });

  const handleToggleAutoPlayVoice = () => {
    const nextValue = !autoPlayVoice;
    setLocalAutoPlayVoice(nextValue);
    try {
      window.localStorage.setItem(LOCAL_AUTOPLAY_VOICE_KEY, String(nextValue));
    } catch {
      // Non-fatal storage restriction
    }
    if (firebaseUser && userProfile) {
      void syncUserPreferences({
        ...userProfile.preferences,
        troppiAutoPlayVoice: nextValue,
      });
    }
  };

  const buildLegalRequestHeaders = async (): Promise<Record<string, string>> => {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (firebaseUser) {
      try {
        const idToken = await firebaseUser.getIdToken();
        if (idToken) headers.Authorization = `Bearer ${idToken}`;
      } catch {
        // Continue without bearer token
      }
    }
    return headers;
  };

  const persistConversationIfAllowed = (
    title: string,
    turns: TroppiMessage[]
  ) => {
    if (!canSaveTroppi) return;
    void syncTroppiConversation({
      conversationId: conversationIdRef.current,
      title: title.slice(0, 80),
      vehicleId: context.activeVehicle?.id ?? '',
      plate: context.activeVehicle?.plate ?? '',
      turns: turns.map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        actionLabel: m.actionLabel,
        actionId: m.actionId,
      })),
    });
  };

  const runLegalBackendQuery = async (
    question: string,
    botMsgId: string,
    fallbackAnswer: string,
    autoSpeak = false
  ) => {
    try {
      const intent = detectClientLegalIntent(question);
      const vehicleContext = buildVehicleSnapshotFromTroppiContext(context);

      if (intent.kind === 'list_saved_docs') {
        const savedDocs = cloudData?.legalDocuments ?? [];
        const replyText = !firebaseUser
          ? 'Inicia sesión con tu cuenta de Google para recuperar o guardar tus borradores legales, análisis de comparendos y consultas entre dispositivos.'
          : savedDocs.length === 0
            ? 'Aún no tienes borradores legales ni análisis de comparendos guardados en tu cuenta de Google. Puedes pedirme un borrador (derecho de petición, solicitud de información, solicitud de audiencia o recurso administrativo) o adjuntar un comparendo con el ícono del clip y pulsar "Guardar en mi cuenta Google".'
            : `Encontré ${savedDocs.length} documento(s) legal(es) guardados en tu cuenta personal de Google (ninguno ha sido radicado automáticamente ante autoridades):`;

        setMessages((current) => {
          const updated = current.map((m) =>
            m.id === botMsgId
              ? { ...m, text: replyText, isPending: false, isLegal: true, savedDocsList: savedDocs.slice(0, 8) }
              : m
          );
          persistConversationIfAllowed(question, updated);
          return updated;
        });
        if (autoSpeak && autoPlayVoiceRef.current) {
          void voiceOutput.speakMessage(botMsgId, replyText, { isLegal: true });
        }
        return;
      }

      const headers = await buildLegalRequestHeaders();

      if (intent.kind === 'draft') {
        const cmp = lastComparendoRef.current;
        const resp = await fetch('/api/v1/troppi/legal/draft-document', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            draftType: intent.draftType,
            plate: cmp?.plate ?? vehicleContext?.plate,
            comparendoNumber: cmp?.comparendoNumber ?? undefined,
            infractionCode: cmp?.infractionCode ?? undefined,
            infractionDate: cmp?.infractionDate ?? undefined,
            notificationDate: cmp?.notificationDate ?? undefined,
            authorityName: cmp?.authorityName ?? undefined,
            city: cmp?.city ?? vehicleContext?.city,
            modality: cmp?.modality ?? 'no_determinada',
            petitionerName: userProfile?.displayName ?? firebaseUser?.displayName ?? undefined,
            petitionerEmail: userProfile?.email ?? firebaseUser?.email ?? undefined,
            specificRequest: question,
            vehicleContext,
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as { ok?: boolean; draft?: LegalDocumentDraftResult };
        const draft = data?.draft;
        if (!draft) throw new Error('Empty draft');

        const draftCitations = draft.citations.map((c) => ({
          normCitation: c.normCitation,
          articleNumber: c.articleNumber,
        }));
        setMessages((current) => {
          const updated = current.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: draft.formattedReply,
                  isPending: false,
                  isLegal: true,
                  legalCitations: draftCitations,
                  draftPayload: draft,
                }
              : m
          );
          persistConversationIfAllowed(question, updated);
          return updated;
        });
        if (autoSpeak && autoPlayVoiceRef.current) {
          void voiceOutput.speakMessage(botMsgId, draft.formattedReply, {
            isLegal: true,
            citations: draftCitations,
          });
        }
        return;
      }

      if (intent.kind === 'procedure_topic') {
        const cmp = lastComparendoRef.current;
        const resp = await fetch('/api/v1/troppi/legal/procedure-guidance', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            topic: intent.topic,
            question,
            modality: cmp?.modality ?? 'no_determinada',
            infractionDate: cmp?.infractionDate ?? undefined,
            notificationDate: cmp?.notificationDate ?? undefined,
            vehicleContext,
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as {
          ok?: boolean;
          guidance?: TrafficProcedureGuidanceResult;
        };
        const guidance = data?.guidance;
        if (!guidance) throw new Error('Empty guidance');

        const guidanceCitations = guidance.citations.map((c) => ({
          normCitation: c.normCitation,
          articleNumber: c.articleNumber,
        }));
        setMessages((current) => {
          const updated = current.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: guidance.formattedReply,
                  isPending: false,
                  isLegal: true,
                  legalCitations: guidanceCitations,
                  guidancePayload: guidance,
                }
              : m
          );
          persistConversationIfAllowed(question, updated);
          return updated;
        });
        if (autoSpeak && autoPlayVoiceRef.current) {
          void voiceOutput.speakMessage(botMsgId, guidance.formattedReply, {
            isLegal: true,
            citations: guidanceCitations,
          });
        }
        return;
      }

      const resp = await fetch('/api/v1/troppi/legal/ask', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          question,
          vehicleContext,
        }),
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = (await resp.json()) as { ok?: boolean; answer?: TroppiLegalAnswerResult };
      const legalText = data?.answer?.formattedReply?.trim() || fallbackAnswer;
      const legalCitations = (data?.answer?.citations ?? []).map((c) => ({
        normCitation: c.normCitation,
        articleNumber: c.articleNumber,
      }));

      setMessages((current) => {
        const updated = current.map((m) =>
          m.id === botMsgId
            ? { ...m, text: legalText, isPending: false, isLegal: true, legalCitations }
            : m
        );
        persistConversationIfAllowed(question, updated);
        return updated;
      });
      if (autoSpeak && autoPlayVoiceRef.current) {
        void voiceOutput.speakMessage(botMsgId, legalText, {
          isLegal: true,
          citations: legalCitations,
        });
      }
    } catch {
      setMessages((current) =>
        current.map((m) =>
          m.id === botMsgId ? { ...m, text: fallbackAnswer, isPending: false } : m
        )
      );
      if (autoSpeak && autoPlayVoiceRef.current) {
        void voiceOutput.speakMessage(botMsgId, fallbackAnswer, { isLegal: false });
      }
    }
  };

  useEffect(() => {
    if (!open) {
      initializedSessionRef.current = null;
      return;
    }
    const trimmed = initialQuery.trim();
    const activeVehId = context.activeVehicle?.id ?? '';
    const activePlate = context.activeVehicle?.plate ?? '';
    const sessionKey = `${activeVehId}::${activePlate}::${trimmed}::${canSaveTroppi ? 'cloud' : 'ephemeral'}`;
    if (initializedSessionRef.current === sessionKey) {
      return;
    }
    initializedSessionRef.current = sessionKey;

    const priorConv =
      canSaveTroppi && cloudData?.troppiConversations.length
        ? activeVehId
          ? cloudData.troppiConversations.find(
              (c) =>
                c.vehicleId === activeVehId ||
                (activePlate && c.plate && c.plate.toUpperCase() === activePlate.toUpperCase())
            ) ?? null
          : cloudData.troppiConversations[0]
        : null;

    const priorMessages: TroppiMessage[] =
      priorConv && priorConv.messages.length > 0
        ? priorConv.messages.map((m) => ({
            id: m.id,
            role: m.role,
            text: m.text,
            actionLabel: m.actionLabel,
            actionId: m.actionId,
          }))
        : [];

    if (trimmed) {
      const reply = buildTroppiReply(trimmed, context);
      const shouldUseLegalRag =
        isLegalOrNormativeQuery(trimmed) ||
        reply.answer.startsWith('Puedo responderte con los datos guardados');
      const stamp = Date.now().toString(36);
      const userMsg: TroppiMessage = { id: `u-${stamp}`, role: 'user', text: trimmed };
      const botMsgId = `t-${stamp}`;
      const botMsg: TroppiMessage = {
        id: botMsgId,
        role: 'troppi',
        text: shouldUseLegalRag
          ? 'Consultando la base jurídica oficial de tránsito de Colombia (Ley 769 de 2002 y normativa vigente)...'
          : reply.answer,
        actionLabel: reply.actionLabel,
        actionId: reply.actionId,
      };
      const nextMsgs: TroppiMessage[] = [...priorMessages, userMsg, botMsg].slice(-40);
      conversationIdRef.current = priorConv?.id || `troppi_${activeVehId || 'general'}`;
      setMessages(nextMsgs);
      if (shouldUseLegalRag) {
        void runLegalBackendQuery(trimmed, botMsgId, reply.answer);
      } else if (canSaveTroppi) {
        void syncTroppiConversation({
          conversationId: conversationIdRef.current,
          title: trimmed.slice(0, 80),
          vehicleId: activeVehId,
          plate: activePlate,
          turns: nextMsgs,
        });
      }
    } else if (priorMessages.length > 0) {
      conversationIdRef.current = priorConv!.id;
      setMessages(priorMessages);
    } else {
      conversationIdRef.current = `troppi_${activeVehId || 'general'}`;
      const vehicleHint = context.activeVehicle ? ` de tu ${context.activeVehicle.plate}` : '';
      setMessages([
        {
          id: 't-welcome',
          role: 'troppi',
          text: `¡Hola! Soy Troppi. Pregúntame por tus datos guardados${vehicleHint} (SOAT, tecnomecánica, Pico y Placa, multas, impuestos, mantenimiento, avalúo), sobre tus derechos y procedimientos de tránsito en Colombia (impugnaciones, fotomultas, control vial, inmovilización, plazos, borradores legales) o adjunta una foto/PDF de un comparendo con el ícono del clip para analizarlo.`,
        },
      ]);
    }
    setInput('');
  }, [open, initialQuery, context, canSaveTroppi, cloudData?.troppiConversations, syncTroppiConversation, firebaseUser]);

  useEffect(() => {
    if (!open || !scrollContainerRef.current) return;
    scrollContainerRef.current.scrollTop = scrollContainerRef.current.scrollHeight;
  }, [open, messages]);

  if (!open) return null;

  const submitQuestion = (questionText: string, source: 'text' | 'voice' = 'text') => {
    const cleaned = questionText.trim();
    if (!cleaned) return;
    voiceOutput.stopPlayback();
    const reply = buildTroppiReply(cleaned, context);
    const shouldUseLegalRag =
      isLegalOrNormativeQuery(cleaned) ||
      reply.answer.startsWith('Puedo responderte con los datos guardados');
    const shouldAutoSpeak = source === 'voice' && autoPlayVoiceRef.current;
    const stamp = Date.now().toString(36);
    const botMsgId = `t-${stamp}`;

    setMessages((prev) => {
      const userMsg: TroppiMessage = { id: `u-${stamp}`, role: 'user', text: cleaned };
      const botMsg: TroppiMessage = {
        id: botMsgId,
        role: 'troppi',
        text: shouldUseLegalRag
          ? 'Consultando la base jurídica oficial de tránsito de Colombia (Ley 769 de 2002 y normativa vigente)...'
          : reply.answer,
        isPending: shouldUseLegalRag,
        isLegal: shouldUseLegalRag,
        actionLabel: reply.actionLabel,
        actionId: reply.actionId,
      };
      const next: TroppiMessage[] = [...prev, userMsg, botMsg].slice(-40);
      if (!shouldUseLegalRag && canSaveTroppi) {
        persistConversationIfAllowed(cleaned, next);
      }
      return next;
    });
    setInput('');

    if (shouldUseLegalRag) {
      void runLegalBackendQuery(cleaned, botMsgId, reply.answer, shouldAutoSpeak);
    } else if (shouldAutoSpeak) {
      void voiceOutput.speakMessage(botMsgId, reply.answer, { isLegal: false });
    }
  };
  submitQuestionRef.current = submitQuestion;

  const triggerDraftFromContext = (
    draftType: LegalDraftDocumentType,
    overrideComparendo?: ExtractedComparendoData | null
  ) => {
    if (overrideComparendo) {
      lastComparendoRef.current = overrideComparendo;
    }
    const label = DRAFT_TYPE_LABELS[draftType];
    const stamp = Date.now().toString(36);
    const botMsgId = `t-draft-${stamp}`;
    const userPrompt = `Generar borrador de ${label.toLowerCase()}`;

    setMessages((prev): TroppiMessage[] =>
      [
        ...prev,
        { id: `u-draft-${stamp}`, role: 'user' as const, text: userPrompt },
        {
          id: botMsgId,
          role: 'troppi' as const,
          text: `Elaborando borrador de ${label} con base jurídica verificada (no se radica automáticamente ante ninguna autoridad)...`,
        },
      ].slice(-40)
    );

    void (async () => {
      try {
        const headers = await buildLegalRequestHeaders();
        const vehicleContext = buildVehicleSnapshotFromTroppiContext(context);
        const cmp = overrideComparendo ?? lastComparendoRef.current;
        const resp = await fetch('/api/v1/troppi/legal/draft-document', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            draftType,
            plate: cmp?.plate ?? vehicleContext?.plate,
            comparendoNumber: cmp?.comparendoNumber ?? undefined,
            infractionCode: cmp?.infractionCode ?? undefined,
            infractionDate: cmp?.infractionDate ?? undefined,
            notificationDate: cmp?.notificationDate ?? undefined,
            authorityName: cmp?.authorityName ?? undefined,
            city: cmp?.city ?? vehicleContext?.city,
            modality: cmp?.modality ?? 'no_determinada',
            petitionerName: userProfile?.displayName ?? firebaseUser?.displayName ?? undefined,
            petitionerEmail: userProfile?.email ?? firebaseUser?.email ?? undefined,
            vehicleContext,
          }),
        });
        if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
        const data = (await resp.json()) as { ok?: boolean; draft?: LegalDocumentDraftResult };
        if (!data?.draft) throw new Error('Empty draft');
        setMessages((current) => {
          const updated = current.map((m) =>
            m.id === botMsgId
              ? { ...m, text: data.draft!.formattedReply, draftPayload: data.draft }
              : m
          );
          persistConversationIfAllowed(userPrompt, updated);
          return updated;
        });
      } catch {
        setMessages((current) =>
          current.map((m) =>
            m.id === botMsgId
              ? {
                  ...m,
                  text: `No se pudo generar el borrador de ${label} en este momento. Intenta nuevamente.`,
                }
              : m
          )
        );
      }
    })();
  };

  const handleComparendoFileSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const stamp = Date.now().toString(36);
    if (!ALLOWED_COMPARENDO_MIMES.has(file.type)) {
      setMessages((prev): TroppiMessage[] =>
        [
          ...prev,
          {
            id: `t-fileerr-${stamp}`,
            role: 'troppi' as const,
            text: 'Formato no permitido. Adjunta únicamente una foto (JPG, PNG, WebP) o un documento PDF de tu comparendo.',
          },
        ].slice(-40)
      );
      return;
    }

    if (file.size <= 0 || file.size > MAX_COMPARENDO_FILE_BYTES) {
      setMessages((prev): TroppiMessage[] =>
        [
          ...prev,
          {
            id: `t-filesize-${stamp}`,
            role: 'troppi' as const,
            text: 'El archivo adjunto supera el límite de 8 MB. Reduce el tamaño o sube una foto más ligera del comparendo.',
          },
        ].slice(-40)
      );
      return;
    }

    const userNotes = input.trim();
    const botMsgId = `t-cmp-${stamp}`;
    setInput('');
    setUploadingComparendo(true);

    setMessages((prev): TroppiMessage[] =>
      [
        ...prev,
        {
          id: `u-cmp-${stamp}`,
          role: 'user' as const,
          text: userNotes
            ? `Adjunté comparendo: ${file.name}\nNota: ${userNotes}`
            : `Adjunté comparendo para análisis: ${file.name}`,
        },
        {
          id: botMsgId,
          role: 'troppi' as const,
          text: 'Analizando el comparendo adjunto y consultando la legislación vigente a la fecha de los hechos...',
        },
      ].slice(-40)
    );

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      void (async () => {
        try {
          const headers = await buildLegalRequestHeaders();
          const vehicleContext = buildVehicleSnapshotFromTroppiContext(context);
          const resp = await fetch('/api/v1/troppi/legal/analyze-comparendo', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              base64Data: dataUrl,
              mimeType: file.type,
              fileName: file.name.slice(0, 120),
              userNotes: userNotes || undefined,
              vehicleContext,
            }),
          });
          const data = (await resp.json()) as {
            ok?: boolean;
            analysis?: ComparendoAnalysisResult;
            error?: string;
          };
          if (!resp.ok || !data?.analysis) {
            throw new Error(data?.error || 'No se pudo analizar el comparendo adjunto.');
          }

          lastComparendoRef.current = data.analysis.extracted;
          setMessages((current) => {
            const updated = current.map((m) =>
              m.id === botMsgId
                ? {
                    ...m,
                    text: data.analysis!.formattedReply,
                    analysisPayload: data.analysis,
                  }
                : m
            );
            persistConversationIfAllowed(`Análisis comparendo ${file.name}`, updated);
            return updated;
          });
        } catch (err) {
          const errMsg =
            err instanceof Error && err.message
              ? err.message
              : 'No se pudo procesar el comparendo adjunto. Verifica que la imagen o PDF sea legible e intenta de nuevo.';
          setMessages((current) =>
            current.map((m) => (m.id === botMsgId ? { ...m, text: errMsg } : m))
          );
        } finally {
          setUploadingComparendo(false);
        }
      })();
    };
    reader.onerror = () => {
      setUploadingComparendo(false);
      setMessages((current) =>
        current.map((m) =>
          m.id === botMsgId
            ? { ...m, text: 'No se pudo leer el archivo seleccionado desde tu dispositivo.' }
            : m
        )
      );
    };
    reader.readAsDataURL(file);
  };

  const handleCopyText = async (id: string, textToCopy: string) => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((curr) => (curr === id ? null : curr));
      }, 2000);
    } catch {
      // Clipboard may be unavailable in restricted contexts
    }
  };

  const handleAuthorizedSaveToGoogle = async (msg: TroppiMessage) => {
    if (!firebaseUser) {
      setMessages((prev): TroppiMessage[] =>
        [
          ...prev,
          {
            id: `t-signin-${Date.now().toString(36)}`,
            role: 'troppi' as const,
            text: 'Para guardar borradores, análisis o consultas legales en tu cuenta personal de Google, inicia sesión primero desde el menú de perfil de Troppa.',
          },
        ].slice(-40)
      );
      return;
    }

    setMessages((prev) =>
      prev.map((m) => (m.id === msg.id ? { ...m, savingToCloud: true } : m))
    );

    let saved: UserLegalProcedureDoc | null = null;
    if (msg.draftPayload) {
      const d = msg.draftPayload;
      saved = await saveLegalProcedureDoc({
        docId: d.draftId,
        docCategory: 'draft_document',
        draftType: d.draftType,
        title: d.title,
        authorityName: d.authorityTarget,
        city: d.city,
        plate: d.plate,
        comparendoNumber: d.comparendoNumber,
        infractionCode: d.infractionCode,
        infractionDate: d.infractionDate,
        summary: `${d.title} — ${d.authorityTarget}${d.plate ? ` · Placa ${d.plate}` : ''}`.slice(0, 600),
        contentText: d.bodyText,
        citationsSummary: d.citations.map((c) => `${c.normCitation} Art. ${c.articleNumber}`),
        officialSourceUrls: d.citations.map((c) => c.officialSourceUrl),
      });
    } else if (msg.analysisPayload) {
      const a = msg.analysisPayload;
      saved = await saveLegalProcedureDoc({
        docId: a.analysisId,
        docCategory: 'comparendo_analysis',
        title: `Análisis comparendo ${a.extracted.comparendoNumber || a.extracted.plate || 'adjunto'}`,
        authorityName: a.extracted.authorityName || '',
        city: a.extracted.city || 'Nacional',
        plate: a.extracted.plate || '',
        comparendoNumber: a.extracted.comparendoNumber || '',
        infractionCode: a.extracted.infractionCode || '',
        infractionDate: a.extracted.infractionDate || '',
        summary: a.applicableLegislationOnFactDate.summary.slice(0, 600),
        contentText: a.formattedReply,
        citationsSummary: a.applicableLegislationOnFactDate.citations.map(
          (c) => `${c.normCitation} Art. ${c.articleNumber}`
        ),
        officialSourceUrls: a.applicableLegislationOnFactDate.citations.map(
          (c) => c.officialSourceUrl
        ),
      });
    } else if (msg.guidancePayload) {
      const g = msg.guidancePayload;
      saved = await saveLegalProcedureDoc({
        docCategory: 'procedure_consultation',
        title: g.topicTitle,
        authorityName: '',
        city: g.jurisdictionApplied,
        plate: context.activeVehicle?.plate ?? '',
        summary: g.keyRequirements[0] ?? g.topicTitle,
        contentText: g.formattedReply,
        citationsSummary: g.citations.map((c) => `${c.normCitation} Art. ${c.articleNumber}`),
        officialSourceUrls: g.citations.map((c) => c.officialSourceUrl),
      });
    }

    setMessages((prev) =>
      prev.map((m) =>
        m.id === msg.id
          ? { ...m, savingToCloud: false, savedToCloud: Boolean(saved) }
          : m
      )
    );
  };

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title="PREGÚNTALE A TROPPI"
      titleId="troppi-assistant-title"
      closeLabel="Cerrar asistente Troppi"
      maxWidth="sm"
    >
      {/* Conversation */}
      <div
        ref={scrollContainerRef}
        className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3 safe-scroll-y"
      >
        {messages.map((msg) => (
          <div
            key={msg.id}
            className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[88%] rounded-[20px] px-4 py-3 text-sm leading-relaxed ${
                msg.role === 'user'
                  ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] rounded-br-md'
                  : 'bg-white dark:bg-[#23262E] text-[#22252A] dark:text-[#F3F4F6] shadow-sm border border-black/[0.04] dark:border-white/[0.06] rounded-bl-md'
              }`}
            >
              <p className="whitespace-pre-line">{msg.text}</p>

              {/* Standard Troppi Module Navigation Action */}
              {msg.actionId && msg.actionLabel && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onExecuteAction(msg.actionId!);
                  }}
                  className="mt-2.5 min-h-[38px] px-3.5 py-1.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2411] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{msg.actionLabel}</span>
                  <ArrowUpRight className="w-3.5 h-3.5 stroke-[2.4]" />
                </button>
              )}

              {/* Legal Draft Actions (Copy, Download, Explicit User-Authorized Save to Google Account) */}
              {msg.draftPayload && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => void handleCopyText(msg.id, msg.draftPayload!.bodyText)}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2411] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    {copiedId === msg.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 stroke-[2.4]" />
                        <span>Copiado</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 stroke-[2.2]" />
                        <span>Copiar borrador</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      downloadPlainTextFile(
                        `${msg.draftPayload!.draftType}_${msg.draftPayload!.plate || 'troppi'}.txt`,
                        msg.draftPayload!.bodyText
                      )
                    }
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-xs font-medium border border-black/[0.08] dark:border-white/[0.1] inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Descargar (.txt)</span>
                  </button>
                  <button
                    type="button"
                    disabled={msg.savingToCloud || msg.savedToCloud}
                    onClick={() => void handleAuthorizedSaveToGoogle(msg)}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-xs font-medium border border-black/[0.08] dark:border-white/[0.1] inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70"
                  >
                    {msg.savedToCloud ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5 text-[#4D8B11] dark:text-[#B5ED33]" />
                        <span>Guardado en tu cuenta</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>
                          {msg.savingToCloud ? 'Guardando...' : 'Guardar en mi cuenta Google'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              )}

              {/* Comparendo Analysis Actions (Save Analysis + Draft Generators) */}
              {msg.analysisPayload && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={msg.savingToCloud || msg.savedToCloud}
                    onClick={() => void handleAuthorizedSaveToGoogle(msg)}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2411] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70"
                  >
                    {msg.savedToCloud ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>Análisis guardado</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>
                          {msg.savingToCloud ? 'Guardando...' : 'Guardar análisis en Google'}
                        </span>
                      </>
                    )}
                  </button>
                  {(
                    [
                      'solicitud_informacion',
                      'solicitud_audiencia',
                      'derecho_peticion',
                      'recurso_administrativo',
                    ] as LegalDraftDocumentType[]
                  ).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => triggerDraftFromContext(dt, msg.analysisPayload!.extracted)}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-xs font-medium border border-black/[0.08] dark:border-white/[0.1] transition-colors cursor-pointer"
                    >
                      Borrador: {DRAFT_TYPE_LABELS[dt]}
                    </button>
                  ))}
                </div>
              )}

              {/* Procedure Guidance Actions (Save Consultation + Suggested Drafts) */}
              {msg.guidancePayload && (
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={msg.savingToCloud || msg.savedToCloud}
                    onClick={() => void handleAuthorizedSaveToGoogle(msg)}
                    className="min-h-[36px] px-3 py-1.5 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2411] text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-70"
                  >
                    {msg.savedToCloud ? (
                      <>
                        <BookmarkCheck className="w-3.5 h-3.5" />
                        <span>Consulta guardada</span>
                      </>
                    ) : (
                      <>
                        <BookmarkPlus className="w-3.5 h-3.5" />
                        <span>
                          {msg.savingToCloud ? 'Guardando...' : 'Guardar en mi cuenta Google'}
                        </span>
                      </>
                    )}
                  </button>
                  {Array.from(
                    new Set(
                      msg.guidancePayload.legalAlternatives
                        .map((a) => a.suggestedDraftType)
                        .filter((t): t is LegalDraftDocumentType => Boolean(t))
                    )
                  ).map((dt) => (
                    <button
                      key={dt}
                      type="button"
                      onClick={() => triggerDraftFromContext(dt)}
                      className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-xs font-medium border border-black/[0.08] dark:border-white/[0.1] transition-colors cursor-pointer"
                    >
                      Borrador: {DRAFT_TYPE_LABELS[dt]}
                    </button>
                  ))}
                </div>
              )}

              {/* Saved Google Account Legal Docs List */}
              {msg.savedDocsList && msg.savedDocsList.length > 0 && (
                <div className="mt-2.5 space-y-2">
                  {msg.savedDocsList.map((docItem) => (
                    <div
                      key={docItem.id}
                      className="rounded-[14px] bg-[#F6F7F8] dark:bg-[#17191E] px-3 py-2 text-xs space-y-1.5"
                    >
                      <p className="font-semibold text-[#22252A] dark:text-white">
                        {docItem.title}
                      </p>
                      <p className="text-[11px] text-[#6B7280] dark:text-[#9CA3AF]">
                        {docItem.city}
                        {docItem.plate ? ` · ${docItem.plate}` : ''}
                        {docItem.comparendoNumber ? ` · Comparendo ${docItem.comparendoNumber}` : ''}
                        {' · Borrador local (sin radicación automática)'}
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyText(docItem.id, docItem.contentText)}
                          className="min-h-[32px] px-2.5 py-1 rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] text-[#1D2411] text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          {copiedId === docItem.id ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>Copiado</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3 h-3" />
                              <span>Copiar</span>
                            </>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            downloadPlainTextFile(
                              `${docItem.draftType || docItem.docCategory}_${docItem.plate || 'troppi'}.txt`,
                              docItem.contentText
                            )
                          }
                          className="min-h-[32px] px-2.5 py-1 rounded-full bg-white dark:bg-[#23262E] text-[#2B2B2B] dark:text-[#E5E7EB] text-[11px] font-medium border border-black/[0.08] dark:border-white/[0.1] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Descargar</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {/* Spoken Audio Playback Controls (Play / Pause / Stop / Replay) */}
              {msg.role === 'troppi' && !msg.isPending && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  {(() => {
                    const isCurrent = voiceOutput.activeMessageId === msg.id;
                    const isLoadingAudio = isCurrent && voiceOutput.playbackStatus === 'loading';
                    const isPlayingAudio = isCurrent && voiceOutput.playbackStatus === 'playing';
                    const isPausedAudio = isCurrent && voiceOutput.playbackStatus === 'paused';
                    const wasPlayed = voiceOutput.playedMessageIds.has(msg.id);
                    const speakOpts = {
                      isLegal: Boolean(
                        msg.isLegal || msg.draftPayload || msg.guidancePayload || msg.analysisPayload
                      ),
                      citations:
                        msg.legalCitations ??
                        msg.guidancePayload?.citations.map((c) => ({
                          normCitation: c.normCitation,
                          articleNumber: c.articleNumber,
                        })) ??
                        msg.draftPayload?.citations.map((c) => ({
                          normCitation: c.normCitation,
                          articleNumber: c.articleNumber,
                        })),
                    };

                    return (
                      <>
                        <button
                          type="button"
                          disabled={isLoadingAudio}
                          data-testid={`troppi-audio-toggle-${msg.id}`}
                          onClick={() => {
                            if (isPlayingAudio) {
                              voiceOutput.pausePlayback();
                            } else if (isPausedAudio) {
                              voiceOutput.resumePlayback();
                            } else {
                              if (liveConv.isActive) {
                                liveConv.stopSpeaking();
                              }
                              void voiceOutput.speakMessage(msg.id, msg.text, speakOpts);
                            }
                          }}
                          aria-label={
                            isPlayingAudio
                              ? 'Pausar respuesta hablada'
                              : isPausedAudio
                                ? 'Continuar respuesta hablada'
                                : wasPlayed
                                  ? 'Volver a escuchar respuesta'
                                  : 'Escuchar respuesta de Troppi'
                          }
                          className="min-h-[30px] px-2.5 py-1 rounded-full bg-[#F6F7F8] dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-[11px] font-medium border border-black/[0.06] dark:border-white/[0.08] inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-60"
                        >
                          {isLoadingAudio ? (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span>Preparando voz...</span>
                            </>
                          ) : isPlayingAudio ? (
                            <>
                              <Pause className="w-3 h-3" />
                              <span>Pausar</span>
                            </>
                          ) : isPausedAudio ? (
                            <>
                              <Play className="w-3 h-3" />
                              <span>Continuar</span>
                            </>
                          ) : wasPlayed ? (
                            <>
                              <RotateCcw className="w-3 h-3" />
                              <span>Volver a escuchar</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3" />
                              <span>Escuchar</span>
                            </>
                          )}
                        </button>

                        {(isPlayingAudio || isPausedAudio || isLoadingAudio) && (
                          <button
                            type="button"
                            data-testid={`troppi-audio-stop-${msg.id}`}
                            onClick={voiceOutput.stopPlayback}
                            aria-label="Detener respuesta hablada"
                            className="min-h-[30px] px-2.5 py-1 rounded-full bg-[#F6F7F8] dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-[11px] font-medium border border-black/[0.06] dark:border-white/[0.08] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <Square className="w-2.5 h-2.5 fill-current" />
                            <span>Detener</span>
                          </button>
                        )}

                        {(isPlayingAudio || isPausedAudio) && (
                          <button
                            type="button"
                            data-testid={`troppi-audio-replay-${msg.id}`}
                            onClick={() => void voiceOutput.replayMessage(msg.id, msg.text, speakOpts)}
                            aria-label="Volver a escuchar desde el inicio"
                            className="min-h-[30px] px-2.5 py-1 rounded-full bg-[#F6F7F8] dark:bg-[#17191E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-[11px] font-medium border border-black/[0.06] dark:border-white/[0.08] inline-flex items-center gap-1 transition-colors cursor-pointer"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Reiniciar</span>
                          </button>
                        )}
                      </>
                    );
                  })()}
                </div>
              )}
            </div>
          </div>
        ))}

        {/* Real-time Bidirectional Live Transcripts & Tool Verification Status */}
        {liveConv.isActive && (liveConv.liveUserTranscript || liveConv.liveTroppiTranscript || liveConv.toolActivityLabel) && (
          <div className="space-y-3">
            {liveConv.liveUserTranscript && (
              <div className="flex flex-col items-end">
                <div className="max-w-[88%] rounded-[20px] px-4 py-3 text-sm leading-relaxed bg-[#2B2B2B] dark:bg-[#B5ED33] text-white dark:text-[#1D2215] rounded-br-md opacity-90">
                  <p className="whitespace-pre-line">{liveConv.liveUserTranscript}</p>
                </div>
              </div>
            )}
            {(liveConv.toolActivityLabel || liveConv.liveTroppiTranscript) && (
              <div className="flex flex-col items-start">
                <div className="max-w-[88%] rounded-[20px] px-4 py-3 text-sm leading-relaxed bg-white dark:bg-[#23262E] text-[#22252A] dark:text-[#F3F4F6] shadow-sm border border-black/[0.04] dark:border-white/[0.06] rounded-bl-md">
                  {liveConv.toolActivityLabel && !liveConv.liveTroppiTranscript && (
                    <p className="text-xs text-[#6B7280] dark:text-[#9CA3AF]">
                      {liveConv.toolActivityLabel}
                    </p>
                  )}
                  {liveConv.liveTroppiTranscript && (
                    <p className="whitespace-pre-line">{liveConv.liveTroppiTranscript}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Quick Suggested Prompts */}
        <div className="pt-2 flex flex-wrap gap-2">
          {QUICK_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              onClick={() => {
                if (liveConv.isActive) {
                  liveConv.sendLiveText(prompt);
                } else {
                  submitQuestion(prompt);
                }
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-full bg-white dark:bg-[#23262E] hover:bg-[#ECF9CC] dark:hover:bg-[#2F3440] text-[#2B2B2B] dark:text-[#E5E7EB] text-xs font-medium border border-black/[0.07] dark:border-white/[0.08] transition-colors cursor-pointer"
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>

      {/* Input Form */}
      <div className="bg-white dark:bg-[#21242C] border-t border-black/[0.05] dark:border-white/[0.06] shrink-0 pb-safe">
        {liveConv.isActive ? (
          <div className="px-3.5 pt-2 space-y-1 text-[11.5px] text-[#22252A] dark:text-[#F3F4F6]">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 truncate font-medium min-w-0">
                {liveConv.handsFreeActive ? (
                  <Headphones className="w-3.5 h-3.5 shrink-0 text-[#4D8B11] dark:text-[#B5ED33]" />
                ) : (
                  <Radio className="w-3.5 h-3.5 shrink-0 text-[#4D8B11] dark:text-[#B5ED33]" />
                )}
                <span className="truncate">
                  {liveConv.lastCommandFeedback
                    ? liveConv.lastCommandFeedback
                    : liveConv.status === 'standby_wake'
                      ? 'Manos libres · Di "Hola, Troppi"...'
                      : liveConv.status === 'connecting'
                        ? liveConv.handsFreeActive
                          ? 'Conectando manos libres...'
                          : 'Conectando conversación en vivo...'
                        : liveConv.status === 'reconnecting'
                          ? 'Reconectando conversación...'
                          : liveConv.isMuted
                            ? `${liveConv.handsFreeActive ? 'Manos libres' : 'En vivo'} · Silenciado`
                            : liveConv.toolActivityLabel
                              ? liveConv.toolActivityLabel
                              : liveConv.status === 'speaking'
                                ? liveConv.handsFreeActive
                                  ? 'Manos libres · Hablando ("Troppi, detente")'
                                  : 'En vivo · Troppi hablando (puedes interrumpir)'
                                : liveConv.handsFreeActive
                                  ? 'Manos libres · Escuchando...'
                                  : 'En vivo · Escuchando...'}
                </span>
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                {liveConv.handsFreeActive &&
                  liveConv.canRepeatLast &&
                  liveConv.status !== 'standby_wake' && (
                    <button
                      type="button"
                      data-testid="troppi-live-repeat-btn"
                      onClick={liveConv.repeatLastResponse}
                      aria-label="Repetir última respuesta de Troppi"
                      title='Repetir ("Troppi, repite")'
                      className="px-2 py-0.5 rounded-full text-[11px] font-medium border border-black/[0.06] dark:border-white/[0.08] bg-[#F1F2F3] dark:bg-[#17191E] text-[#2B2B2B] dark:text-[#E5E7EB] inline-flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Repetir</span>
                    </button>
                  )}
                {liveConv.status !== 'standby_wake' && (
                  <button
                    type="button"
                    data-testid="troppi-live-mute-btn"
                    onClick={liveConv.toggleMute}
                    aria-pressed={liveConv.isMuted}
                    aria-label={liveConv.isMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer ${
                      liveConv.isMuted
                        ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] border-transparent text-white dark:text-[#1C2112]'
                        : 'bg-[#F1F2F3] dark:bg-[#17191E] border-black/[0.06] dark:border-white/[0.08] text-[#2B2B2B] dark:text-[#E5E7EB]'
                    }`}
                  >
                    {liveConv.isMuted ? (
                      <>
                        <MicOff className="w-3 h-3" />
                        <span>Silenciado</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-3 h-3" />
                        <span>Silenciar</span>
                      </>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  data-testid="troppi-live-end-btn"
                  onClick={liveConv.endConversation}
                  aria-label="Finalizar conversación por voz"
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-black/[0.08] dark:border-white/[0.1] bg-[#2B2B2B] dark:bg-[#F1F2F3] text-white dark:text-[#1C2112] inline-flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <PhoneOff className="w-3 h-3" />
                  <span>Finalizar</span>
                </button>
              </div>
            </div>
            {liveConv.handsFreeActive && (
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-[10.5px] text-[#6B7280] dark:text-[#9CA3AF]">
                <span className="truncate">
                  {liveConv.activeAudioDevice?.label || 'Audio del dispositivo'}
                  {liveConv.activeNoisePresetLabel ? ` · ${liveConv.activeNoisePresetLabel}` : ''}
                </span>
                <span className="truncate">
                  Comandos: &quot;Troppi, detente&quot; · &quot;repite&quot; · &quot;termina la conversación&quot;
                </span>
              </div>
            )}
          </div>
        ) : (
          <div className="px-3.5 pt-2 space-y-2 text-[11.5px] text-[#6B7280] dark:text-[#9CA3AF]">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  data-testid="troppi-live-mode-btn"
                  disabled={uploadingComparendo || voice.status !== 'idle'}
                  onClick={() => {
                    micInitiatedLiveRef.current = false;
                    voice.cancelListening();
                    voiceOutput.stopPlayback();
                    setShowHandsFreeSettings(false);
                    void liveConv.startConversation({ handsFree: false });
                  }}
                  aria-label="Iniciar conversación por voz en vivo con Troppi"
                  className="px-2.5 py-0.5 rounded-full text-[11px] font-medium border border-[#B5ED33]/50 bg-[#ECF9CC] dark:bg-[#B5ED33]/15 text-[#1D2411] dark:text-[#B5ED33] inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0"
                >
                  <Radio className="w-3 h-3" />
                  <span>Modo en vivo</span>
                </button>
                <button
                  type="button"
                  data-testid="troppi-hands-free-btn"
                  disabled={uploadingComparendo || voice.status !== 'idle'}
                  onClick={() => {
                    micInitiatedLiveRef.current = false;
                    voice.cancelListening();
                    voiceOutput.stopPlayback();
                    setShowHandsFreeSettings(false);
                    if (!handsFreeEnabledPref) {
                      updateHandsFreePreferences({ enabled: true });
                    }
                    void liveConv.startConversation({
                      handsFree: true,
                      startInStandby: handsFreeWakeWordPref && liveConv.wakeWordSupported,
                      noiseProfile: drivingNoiseProfilePref,
                    });
                  }}
                  aria-label="Iniciar modo conducción manos libres con Troppi"
                  title="Conversación manos libres para conducción (carro y moto)"
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-medium border inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50 shrink-0 ${
                    handsFreeEnabledPref
                      ? 'border-[#B5ED33]/50 bg-[#ECF9CC] dark:bg-[#B5ED33]/15 text-[#1D2411] dark:text-[#B5ED33]'
                      : 'border-black/[0.06] dark:border-white/[0.08] bg-[#F1F2F3] dark:bg-[#17191E] text-[#2B2B2B] dark:text-[#E5E7EB]'
                  }`}
                >
                  <Headphones className="w-3 h-3" />
                  <span>Manos libres</span>
                </button>
                <button
                  type="button"
                  data-testid="troppi-hands-free-settings-btn"
                  onClick={() => setShowHandsFreeSettings((prev) => !prev)}
                  aria-expanded={showHandsFreeSettings}
                  aria-label="Configurar preferencias del modo manos libres"
                  title="Preferencias de manos libres"
                  className={`p-1 rounded-full border transition-colors cursor-pointer ${
                    showHandsFreeSettings
                      ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] border-transparent text-white dark:text-[#1C2112]'
                      : 'bg-[#F1F2F3] dark:bg-[#17191E] border-black/[0.06] dark:border-white/[0.08] text-[#6B7280] dark:text-[#9CA3AF]'
                  }`}
                >
                  <SlidersHorizontal className="w-3 h-3" />
                </button>
              </div>
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="inline-flex items-center gap-1 truncate">
                  {autoPlayVoice ? (
                    <Volume2 className="w-3 h-3 shrink-0 text-[#4D8B11] dark:text-[#B5ED33]" />
                  ) : (
                    <VolumeX className="w-3 h-3 shrink-0" />
                  )}
                  <span className="truncate">Auto-voz{firebaseUser ? ' · Google' : ''}</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoPlayVoice}
                  data-testid="troppi-autoplay-voice-toggle"
                  onClick={handleToggleAutoPlayVoice}
                  className={`px-2 py-0.5 rounded-full text-[11px] font-medium border transition-colors cursor-pointer shrink-0 ${
                    autoPlayVoice
                      ? 'bg-[#ECF9CC] dark:bg-[#B5ED33]/15 border-[#B5ED33]/50 text-[#1D2411] dark:text-[#B5ED33]'
                      : 'bg-[#F1F2F3] dark:bg-[#17191E] border-black/[0.06] dark:border-white/[0.08] text-[#6B7280] dark:text-[#9CA3AF]'
                  }`}
                >
                  {autoPlayVoice ? 'Sí' : 'No'}
                </button>
              </div>
            </div>

            {showHandsFreeSettings && (
              <div
                data-testid="troppi-hands-free-settings-panel"
                className="rounded-[14px] bg-[#F7F8F9] dark:bg-[#17191E] border border-black/[0.06] dark:border-white/[0.08] p-2.5 space-y-2 text-[11px] text-[#4B5563] dark:text-[#D1D5DB]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#1F2328] dark:text-white">
                    Preferencias Manos Libres{firebaseUser ? ' · Cuenta Google' : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowHandsFreeSettings(false)}
                    aria-label="Cerrar preferencias de manos libres"
                    className="p-0.5 rounded-full hover:bg-black/[0.05] dark:hover:bg-white/[0.08] cursor-pointer"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span>Esperar comando &quot;Hola, Troppi&quot; (sesión abierta)</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={handsFreeWakeWordPref}
                    disabled={!liveConv.wakeWordSupported}
                    onClick={() =>
                      updateHandsFreePreferences({ wakeWordEnabled: !handsFreeWakeWordPref })
                    }
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium border cursor-pointer disabled:opacity-50 ${
                      handsFreeWakeWordPref && liveConv.wakeWordSupported
                        ? 'bg-[#ECF9CC] dark:bg-[#B5ED33]/15 border-[#B5ED33]/50 text-[#1D2411] dark:text-[#B5ED33]'
                        : 'bg-white dark:bg-[#21242C] border-black/[0.08] dark:border-white/[0.1] text-[#6B7280]'
                    }`}
                  >
                    {!liveConv.wakeWordSupported
                      ? 'No disponible'
                      : handsFreeWakeWordPref
                        ? 'Activo'
                        : 'Directo'}
                  </button>
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span>Filtro ruido motor / viento</span>
                  <div className="flex items-center gap-1">
                    {(['auto', 'carro', 'moto'] as const).map((profile) => (
                      <button
                        key={profile}
                        type="button"
                        onClick={() => updateHandsFreePreferences({ noiseProfile: profile })}
                        className={`px-2 py-0.5 rounded-full text-[10.5px] font-medium border capitalize cursor-pointer ${
                          drivingNoiseProfilePref === profile
                            ? 'bg-[#ECF9CC] dark:bg-[#B5ED33]/15 border-[#B5ED33]/50 text-[#1D2411] dark:text-[#B5ED33]'
                            : 'bg-white dark:bg-[#21242C] border-black/[0.08] dark:border-white/[0.1] text-[#6B7280]'
                        }`}
                      >
                        {profile === 'auto' ? 'Auto' : profile === 'carro' ? 'Carro' : 'Moto'}
                      </button>
                    ))}
                  </div>
                </div>

                <p className="text-[10.5px] leading-snug text-[#6B7280] dark:text-[#9CA3AF]">
                  Comandos activos: <strong>&quot;Hola, Troppi&quot;</strong>,{' '}
                  <strong>&quot;Troppi, detente&quot;</strong>,{' '}
                  <strong>&quot;Troppi, repite&quot;</strong> y{' '}
                  <strong>&quot;Troppi, termina la conversación&quot;</strong>. Pagos, compras y
                  eliminaciones quedan bloqueados mientras conduces. El micrófono nunca se activa
                  sin tu autorización ni en segundo plano.
                </p>

                <div className="pt-1 border-t border-black/[0.06] dark:border-white/[0.06] space-y-0.5 text-[10px] text-[#6B7280] dark:text-[#9CA3AF]">
                  <p className="font-semibold text-[#4B5563] dark:text-[#D1D5DB]">
                    Pendiente de desarrollo nativo (Android / iOS):
                  </p>
                  {TROPPI_HANDS_FREE_NATIVE_PENDING.map((item) => (
                    <p key={item.id} className="leading-snug">
                      • {item.title}
                    </p>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        {(liveConv.errorMessage || voice.errorMessage || voiceOutput.playbackError) && (
          <div
            role="status"
            aria-live="polite"
            className="px-3.5 pt-1.5 flex items-center justify-between gap-2 text-xs text-[#6B7280] dark:text-[#9CA3AF]"
          >
            <span className="leading-snug">
              {liveConv.errorMessage || voice.errorMessage || voiceOutput.playbackError}
            </span>
            <button
              type="button"
              onClick={() => {
                liveConv.clearError();
                voice.clearError();
                voiceOutput.clearPlaybackError();
              }}
              aria-label="Cerrar aviso de audio"
              className="p-1 rounded-full hover:bg-[#F1F2F3] dark:hover:bg-[#17191E] shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (liveConv.isActive) {
              if (liveConv.sendLiveText(input)) {
                setInput('');
              }
              return;
            }
            if (voice.status === 'listening') {
              voice.stopListening();
              return;
            }
            submitQuestion(input, 'text');
          }}
          className="p-3 flex items-center gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            onChange={handleComparendoFileSelected}
            className="hidden"
            aria-label="Adjuntar fotografía o PDF de comparendo"
          />
          {voice.status === 'listening' || voice.status === 'requesting_permission' ? (
            <button
              type="button"
              data-testid="troppi-voice-cancel-btn"
              onClick={voice.cancelListening}
              aria-label="Cancelar grabación de voz"
              title="Cancelar grabación"
              className="min-h-[42px] min-w-[42px] rounded-full bg-[#F1F2F3] dark:bg-[#17191E] dark:border dark:border-white/[0.08] hover:bg-[#E7E9ED] dark:hover:bg-[#23262E] text-[#222222] dark:text-[#E5E7EB] flex items-center justify-center shrink-0 transition-colors cursor-pointer"
            >
              <X className="w-4 h-4 stroke-[2.2]" />
            </button>
          ) : (
            <button
              type="button"
              disabled={uploadingComparendo || voice.status === 'processing'}
              onClick={() => fileInputRef.current?.click()}
              aria-label="Adjuntar foto o PDF de comparendo para analizar"
              title="Adjuntar foto o PDF de comparendo"
              className="min-h-[42px] min-w-[42px] rounded-full bg-[#F1F2F3] dark:bg-[#17191E] dark:border dark:border-white/[0.08] hover:bg-[#E7E9ED] dark:hover:bg-[#23262E] text-[#222222] dark:text-[#E5E7EB] flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50"
            >
              <Paperclip className="w-4 h-4 stroke-[2.1]" />
            </button>
          )}
          <input
            type="text"
            value={input}
            onChange={(e) => {
              if (voice.errorMessage) voice.clearError();
              setInput(e.target.value);
            }}
            readOnly={!liveConv.isActive && (voice.status === 'listening' || voice.status === 'processing')}
            placeholder={
              liveConv.isActive
                ? 'Habla naturalmente o escribe aquí...'
                : voice.status === 'requesting_permission'
                  ? 'Solicitando permiso de micrófono...'
                  : voice.status === 'listening'
                    ? 'Escuchando en español (CO)...'
                    : voice.status === 'processing'
                      ? 'Transcribiendo pregunta...'
                      : 'Escribe tu pregunta para Troppi...'
            }
            className="flex-1 h-[42px] rounded-full bg-[#F1F2F3] dark:bg-[#17191E] dark:border dark:border-white/[0.08] px-4 text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
          />
          <button
            type="button"
            data-testid="troppi-voice-mic-btn"
            disabled={
              !liveConv.isActive &&
              (uploadingComparendo ||
                voice.status === 'requesting_permission' ||
                voice.status === 'processing')
            }
            onClick={() => {
              if (liveConv.isActive) {
                liveConv.toggleMute();
                return;
              }
              if (voice.status === 'listening') {
                voice.stopListening();
              } else {
                voice.cancelListening();
                voiceOutput.stopPlayback();
                setShowHandsFreeSettings(false);
                micInitiatedLiveRef.current = true;
                void liveConv.startConversation({ handsFree: false });
              }
            }}
            aria-label={
              liveConv.isActive
                ? liveConv.isMuted
                  ? 'Reactivar micrófono en llamada'
                  : 'Silenciar micrófono en llamada'
                : voice.status === 'listening'
                  ? 'Detener micrófono y enviar pregunta'
                  : 'Hablar con Troppi usando el micrófono'
            }
            aria-pressed={liveConv.isActive ? !liveConv.isMuted : voice.status === 'listening'}
            title={
              liveConv.isActive
                ? liveConv.isMuted
                  ? 'Reactivar micrófono'
                  : 'Silenciar micrófono'
                : voice.status === 'listening'
                  ? 'Detener grabación y enviar'
                  : 'Preguntar por voz (español de Colombia)'
            }
            className={`min-h-[42px] min-w-[42px] rounded-full flex items-center justify-center shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
              (liveConv.isActive && !liveConv.isMuted) || voice.status === 'listening'
                ? 'bg-[#2B2B2B] dark:bg-[#B5ED33] text-white dark:text-[#1C2112]'
                : 'bg-[#F1F2F3] dark:bg-[#17191E] dark:border dark:border-white/[0.08] hover:bg-[#E7E9ED] dark:hover:bg-[#23262E] text-[#222222] dark:text-[#E5E7EB]'
            }`}
          >
            {liveConv.isActive ? (
              liveConv.isMuted ? (
                <MicOff className="w-4 h-4 stroke-[2.1]" />
              ) : (
                <Mic className="w-4 h-4 stroke-[2.1]" />
              )
            ) : voice.status === 'listening' ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Mic className="w-4 h-4 stroke-[2.1]" />
            )}
          </button>
          <button
            type="submit"
            disabled={
              !liveConv.isActive &&
              (voice.status === 'processing' || voice.status === 'requesting_permission')
            }
            aria-label="Enviar pregunta a Troppi"
            className="min-h-[42px] min-w-[42px] rounded-full bg-[#B5ED33] hover:bg-[#A5DF26] text-[#1C2112] flex items-center justify-center shrink-0 active:scale-95 transition-transform cursor-pointer disabled:opacity-50"
          >
            <Send className="w-4 h-4 stroke-[2.2]" />
          </button>
        </form>
      </div>
    </TroppaSheetShell>
  );
};

export interface DriverDocsEditorModalProps {
  open: boolean;
  focusField: 'license' | 'all_risk';
  vehicleKey?: string;
  docs: DriverExtraDocs;
  onSave: (next: DriverExtraDocs) => void;
  onClose: () => void;
}

export const DriverDocsEditorModal: React.FC<DriverDocsEditorModalProps> = ({
  open,
  focusField,
  vehicleKey,
  docs,
  onSave,
  onClose,
}) => {
  const [licenseDate, setLicenseDate] = useState(docs.driverLicenseExpiryDate ?? '');
  const [licenseCategory, setLicenseCategory] = useState(docs.driverLicenseCategory);
  const [allRiskDate, setAllRiskDate] = useState(docs.allRiskExpiryDate ?? '');
  const [allRiskInsurer, setAllRiskInsurer] = useState(docs.allRiskInsurer);
  const [allRiskPolicyNumber, setAllRiskPolicyNumber] = useState(docs.allRiskPolicyNumber ?? '');
  const [allRiskPhone, setAllRiskPhone] = useState(docs.allRiskPhone ?? '');

  useEffect(() => {
    if (!open) return;
    setLicenseDate(docs.driverLicenseExpiryDate ?? '');
    setLicenseCategory(docs.driverLicenseCategory);
    setAllRiskDate(docs.allRiskExpiryDate ?? '');
    setAllRiskInsurer(docs.allRiskInsurer);
    setAllRiskPolicyNumber(docs.allRiskPolicyNumber ?? '');
    setAllRiskPhone(docs.allRiskPhone ?? '');
  }, [open, docs, focusField, vehicleKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const isLicense = focusField === 'license';
  const liveEval = isLicense
    ? evaluateLicenseDoc(licenseDate.trim() || null)
    : evaluateAnnualPolicyDoc(allRiskDate.trim() || null, 'Sin póliza registrada');

  const statusToneClass =
    liveEval.status === 'expired'
      ? 'bg-rose-50 dark:bg-rose-950/50 border-rose-200 dark:border-rose-500/40 text-rose-800 dark:text-rose-200'
      : liveEval.status === 'expiring'
        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-200 dark:border-amber-500/40 text-amber-800 dark:text-amber-200'
        : liveEval.status === 'active'
          ? 'bg-[#ECF9CC] dark:bg-[#B5ED33]/15 border-[#9BD61D] dark:border-[#B5ED33]/40 text-[#1D2411] dark:text-[#DDFB8E]'
          : 'bg-white dark:bg-[#23262E] border-black/[0.06] dark:border-white/[0.08] text-[#4B5563] dark:text-[#D1D5DB]';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isLicense) {
      onSave({
        ...docs,
        driverLicenseExpiryDate: licenseDate.trim() || null,
        driverLicenseCategory: licenseCategory.trim() || 'A2 / B1',
      });
    } else {
      onSave({
        ...docs,
        allRiskExpiryDate: allRiskDate.trim() || null,
        allRiskInsurer: allRiskInsurer.trim(),
        allRiskPolicyNumber: allRiskPolicyNumber.trim(),
        allRiskPhone: allRiskPhone.trim(),
      });
    }
    onClose();
  };

  return (
    <TroppaSheetShell
      open={open}
      onClose={onClose}
      title={isLicense ? 'LICENCIA DE CONDUCCIÓN' : 'SEGURO TODO RIESGO'}
      titleId="driver-docs-modal-title"
      closeLabel={isLicense ? 'Cerrar Licencia de conducción' : 'Cerrar Seguro todo riesgo'}
      testId={isLicense ? 'focused-modal-license' : 'focused-modal-all-risk'}
      maxWidth="sm"
    >
      <form
        onSubmit={handleSubmit}
        className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3.5 pb-safe"
      >
        {/* Live Status Summary Card (ONLY for this apartado) */}
        <div className={`rounded-[20px] border p-4 space-y-1 ${statusToneClass}`}>
          <p className="text-[11px] font-bold uppercase tracking-wider opacity-75">
            {isLicense ? 'Estado de tu licencia' : 'Estado de tu póliza todo riesgo'}
          </p>
          <p className="text-base font-extrabold font-display leading-snug">
            {liveEval.subtitle}
          </p>
          {isLicense && licenseCategory.trim() && (
            <p className="text-xs opacity-85">Categoría registrada: {licenseCategory.trim()}</p>
          )}
          {!isLicense && allRiskInsurer.trim() && (
            <p className="text-xs opacity-85">Aseguradora: {allRiskInsurer.trim()}</p>
          )}
        </div>

        {/* ONLY Licencia de conducción fields */}
        {isLicense ? (
          <div className="space-y-3.5 rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <h3 className="text-[15px] font-display font-normal text-[#262626] dark:text-white tracking-[-0.015em]">
              Datos de tu <strong className="font-semibold">licencia</strong>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Fecha de vencimiento</span>
                <input
                  type="date"
                  data-testid="license-expiry-input"
                  value={licenseDate}
                  onChange={(e) => setLicenseDate(e.target.value)}
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Categoría</span>
                <input
                  type="text"
                  data-testid="license-category-input"
                  value={licenseCategory}
                  onChange={(e) => setLicenseCategory(e.target.value.slice(0, 24))}
                  placeholder="Ej. A2 / B1 / C1"
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
            </div>

            <div className="pt-1 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#7D828A] dark:text-[#9CA3AF]">¿No recuerdas la fecha exacta?</span>
              <a
                href="https://www.runt.gov.co/consultaCiudadana/#/consultaPersona"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-[#222222] dark:text-[#B5ED33] hover:underline inline-flex items-center gap-1"
              >
                Consultar en RUNT
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        ) : (
          /* ONLY Seguro todo riesgo fields */
          <div className="space-y-3.5 rounded-[22px] bg-white dark:bg-[#23262E] border border-transparent dark:border-white/[0.06] p-4 shadow-[0_2px_12px_rgba(0,0,0,0.03)]">
            <h3 className="text-[15px] font-display font-normal text-[#262626] dark:text-white tracking-[-0.015em]">
              Datos de tu <strong className="font-semibold">póliza</strong>
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Vencimiento póliza</span>
                <input
                  type="date"
                  data-testid="all-risk-expiry-input"
                  value={allRiskDate}
                  onChange={(e) => setAllRiskDate(e.target.value)}
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Aseguradora</span>
                <input
                  type="text"
                  data-testid="all-risk-insurer-input"
                  value={allRiskInsurer}
                  onChange={(e) => setAllRiskInsurer(e.target.value.slice(0, 60))}
                  placeholder="Ej. SURA, Bolívar, Allianz"
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Número de póliza (opcional)</span>
                <input
                  type="text"
                  value={allRiskPolicyNumber}
                  onChange={(e) => setAllRiskPolicyNumber(e.target.value.slice(0, 40))}
                  placeholder="Ej. POL-904821"
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-[12px] text-[#7D828A] dark:text-[#9CA3AF]">Línea de asistencia (opcional)</span>
                <input
                  type="tel"
                  value={allRiskPhone}
                  onChange={(e) => setAllRiskPhone(e.target.value.slice(0, 24))}
                  placeholder="Ej. #888 o #322"
                  className="w-full h-[42px] rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] dark:border dark:border-white/[0.08] px-3.5 text-[13.5px] text-[#222222] dark:text-white placeholder:text-[#A4A8AF] dark:placeholder:text-[#6B7280] focus:outline-none focus:ring-2 focus:ring-[#B5ED33]"
                />
              </label>
            </div>

            {allRiskPhone.trim() && (
              <a
                href={`tel:${allRiskPhone.trim().replace(/\s+/g, '')}`}
                className="w-full min-h-[40px] px-3.5 rounded-[12px] bg-[#F1F2F3] dark:bg-[#191C22] hover:bg-[#E7E9ED] dark:hover:bg-[#2C303A] text-[#1F2328] dark:text-white text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors"
              >
                <Phone className="w-3.5 h-3.5 text-[#4D8B11] dark:text-[#B5ED33]" />
                Llamar asistencia {allRiskInsurer.trim() || 'aseguradora'} ({allRiskPhone.trim()})
              </a>
            )}
          </div>
        )}

        <button
          type="submit"
          data-testid={isLicense ? 'license-save-btn' : 'all-risk-save-btn'}
          className="w-full min-h-[48px] rounded-full bg-[#B5ED33] hover:bg-[#A6DF24] active:scale-[0.99] text-[#1D2215] text-[14.5px] font-bold font-display tracking-[0.04em] uppercase shadow-[0_6px_18px_rgba(181,237,51,0.38)] transition-all cursor-pointer"
        >
          {isLicense ? 'GUARDAR LICENCIA' : 'GUARDAR PÓLIZA TODO RIESGO'}
        </button>
      </form>
    </TroppaSheetShell>
  );
};
