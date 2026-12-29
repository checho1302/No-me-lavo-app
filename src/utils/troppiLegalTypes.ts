/**
 * Shared legal knowledge schema, RAG response structures, official sources catalog,
 * and per-UID legal bookmark/preference types for TroppiLegalIntelligenceService
 * and LegalKnowledgeUpdater.
 */

export type LegalNormType =
  | 'ley'
  | 'decreto'
  | 'resolucion'
  | 'jurisprudencia'
  | 'acto_territorial'
  | 'reglamentacion_territorial';

export type LegalValidityStatus =
  | 'vigente'
  | 'modificado'
  | 'parcialmente_derogado'
  | 'derogado'
  | 'exequible_condicionado'
  | 'inexequible_parcial';

export type LegalJurisdictionScope = 'nacional' | 'territorial';

export type LegalJurisdictionCity =
  | 'Nacional'
  | 'Bogotá'
  | 'Medellín'
  | 'Cali'
  | 'Barranquilla'
  | 'Cartagena'
  | 'Bucaramanga'
  | 'Pereira'
  | 'Manizales'
  | 'Ibagué'
  | 'Villavicencio'
  | 'Otros municipios';

export interface LegalHistoricalVersion {
  versionLabel: string;
  validFrom: string | null; // YYYY-MM-DD
  validUntil: string | null; // YYYY-MM-DD
  modifyingNorm: string;
  text: string;
}

/**
 * Canonical structured legal record covering EVERY mandatory field required
 * by TroppiLegalIntelligenceService. Full articles are NEVER split in a way
 * that loses their legal context, numerals, or paragraphs.
 */
export interface LegalKnowledgeRecord {
  id: string;
  normType: LegalNormType;
  normTypeLabel: string;
  normNumber: string;
  year: number;
  normCitation: string;
  title: string;
  chapter: string;
  articleNumber: string;
  articleHeading: string;
  fullText: string;
  numeralsAndParagraphs: string[];
  legalExceptions: string[];
  issueDate: string;
  effectiveDate: string;
  validityStatus: LegalValidityStatus;
  modifications: string[];
  derogations: string[];
  relatedJurisprudence: string[];
  historicalVersions: LegalHistoricalVersion[];
  jurisdictionScope: LegalJurisdictionScope;
  jurisdictionCity: LegalJurisdictionCity | string;
  topics: string[];
  officialSourceName: string;
  officialSourceUrl: string;
  lastVerifiedAt: string;
  contentSha256: string;
}

export interface LegalCorpusMetadata {
  schemaVersion: '1.0';
  generatedAt: string;
  lastVerifiedAt: string;
  totalRecords: number;
  ley769ArticleCount: number;
  ley769Complete: boolean;
  normsSummary: Array<{
    normCitation: string;
    normType: LegalNormType;
    year: number;
    jurisdictionCity: string;
    articleCount: number;
    officialSourceUrl: string;
    lastVerifiedAt: string;
  }>;
  officialSourcesVerified: string[];
}

export interface LegalKnowledgeBundle {
  metadata: LegalCorpusMetadata;
  records: LegalKnowledgeRecord[];
}

export interface LegalVehicleContextSnapshot {
  vehicleId?: string;
  vehicleType?: 'car' | 'moto' | 'carro';
  plate?: string;
  brand?: string;
  line?: string;
  modelYear?: number;
  serviceType?: string;
  displacementCc?: number;
  city?: string;
  soatStatus?: 'valid' | 'expiring_soon' | 'expired' | 'unknown';
  soatExpiryDate?: string;
  rtmStatus?: 'valid' | 'expiring_soon' | 'expired' | 'unknown';
  rtmExpiryDate?: string;
  finesCount?: number;
  finesTotalCop?: number;
  hasRestrictionsOrEmbargoes?: boolean;
}

export interface LegalCitationReference {
  recordId: string;
  normCitation: string;
  articleNumber: string;
  validityStatus: LegalValidityStatus;
  jurisdictionCity: string;
  officialSourceName: string;
  officialSourceUrl: string;
  lastVerifiedAt: string;
}

export interface TroppiLegalAnswerResult {
  formattedReply: string;
  structured: {
    directAnswer: string;
    legalExplanation: string;
    applicableNorm: string;
    exactArticle: string;
    paragraphOrNumeral: string;
    legalExceptions: string[];
    practicalRecommendations: string[];
    vehiclePersonalizedNote: string | null;
    historicalValidityNote: string | null;
    officialSources: Array<{ name: string; url: string }>;
    lastVerifiedAt: string;
    disclaimer: string;
  };
  citations: LegalCitationReference[];
  jurisdictionApplied: LegalJurisdictionCity;
  cityClarificationNeeded: boolean;
  sufficientVerifiedInfo: boolean;
  usedGeminiSynthesis: boolean;
  zeroPaidApiCallsMade: true;
  staleSourceWarning: string | null;
}

export interface UserLegalBookmark {
  id: string;
  ownerId: string;
  kind: 'article' | 'favorite_query';
  recordId?: string;
  normCitation: string;
  articleNumber?: string;
  question?: string;
  summary: string;
  officialSourceUrl: string;
  jurisdictionCity: LegalJurisdictionCity;
  createdAt: string;
  updatedAt: string;
}

export interface LegalUpdateCheckRecord {
  sourceUrl: string;
  checkedAt: string;
  httpStatus: number | null;
  status: 'unchanged' | 'changed_pending_verification' | 'unreachable';
  etag: string | null;
  lastModified: string | null;
  contentSha256: string | null;
  changeDetected: boolean;
  pendingHumanVerification: boolean;
  note: string;
}

export const OFFICIAL_COLOMBIAN_LEGAL_DOMAINS: readonly string[] = [
  'www.suin-juriscol.gov.co',
  'suin-juriscol.gov.co',
  'www.funcionpublica.gov.co',
  'funcionpublica.gov.co',
  'www.secretariasenado.gov.co',
  'secretariasenado.gov.co',
  'www.mintransporte.gov.co',
  'mintransporte.gov.co',
  'www.corteconstitucional.gov.co',
  'corteconstitucional.gov.co',
  'www.consejodeestado.gov.co',
  'consejodeestado.gov.co',
  'www.ansv.gov.co',
  'ansv.gov.co',
  'www.movilidadbogota.gov.co',
  'www.medellin.gov.co',
  'www.cali.gov.co',
  'www.barranquilla.gov.co',
  'www.transitocartagena.gov.co',
  'www.transitobucaramanga.gov.co',
  'www.movilidadpereira.gov.co',
  'www.pereira.gov.co',
  'www.manizales.gov.co',
  'manizales.gov.co',
  'www.ibague.gov.co',
  'www.villavicencio.gov.co',
  'www.imprenta.gov.co',
] as const;

export const LEGAL_ORIENTATION_DISCLAIMER =
  'Aviso orientativo: Esta información se basa en normativa oficial verificada de Colombia con fines informativos y no sustituye la asesoría ni la representación de un abogado especializado en derecho de tránsito.';

export const NO_GUARANTEE_PROCEDURAL_DISCLAIMER =
  'Nota importante: Troppi ofrece orientación jurídica informativa basada exclusivamente en normativa oficial verificada de Colombia. No garantiza resultados favorables ni declara automáticamente la ilegalidad de un comparendo o sanción, y NUNCA radica ni presenta documentos ante autoridades sin autorización expresa y gestión directa del usuario.';

export type TrafficProcedureTopicId =
  | 'verificar_procedimiento'
  | 'derechos_control_vial'
  | 'causales_inmovilizacion'
  | 'como_impugnar'
  | 'notificacion_fotomultas'
  | 'plazos_legales'
  | 'descuentos_cursos'
  | 'recuperar_vehiculo_inmovilizado';

export type LegalDraftDocumentType =
  | 'derecho_peticion'
  | 'solicitud_informacion'
  | 'solicitud_audiencia'
  | 'recurso_administrativo';

export interface ExtractedComparendoData {
  comparendoNumber: string | null;
  infractionDate: string | null; // YYYY-MM-DD
  infractionTime: string | null;
  notificationDate: string | null; // YYYY-MM-DD
  authorityName: string | null;
  city: LegalJurisdictionCity | string | null;
  infractionCode: string | null;
  infractionDescription: string | null;
  plate: string | null;
  modality: 'presencial' | 'fotomulta_sast' | 'no_determinada';
  location: string | null;
  amountCop: number | null;
  vehicleClass: string | null;
  agentOrCameraId: string | null;
  additionalDetails: string[];
  extractionConfidence: 'high' | 'medium' | 'low';
  extractionMethod: 'gemini_multimodal' | 'text_parser';
}

export interface LegalDeadlineItem {
  id: string;
  label: string;
  legalBasis: string;
  deadlineDate: string | null; // YYYY-MM-DD when computable
  businessDaysRule: string;
  status: 'vigente' | 'proximo_a_vencer' | 'vencido' | 'por_verificar';
  detail: string;
}

export interface LegalAlternativeOption {
  id: string;
  title: string;
  applicability: string;
  legalBasis: string;
  considerations: string;
  suggestedDraftType?: LegalDraftDocumentType;
}

export interface TrafficProcedureGuidanceResult {
  topic: TrafficProcedureTopicId;
  topicTitle: string;
  formattedReply: string;
  keyRequirements: string[];
  citizenRights: string[];
  deadlines: LegalDeadlineItem[];
  legalAlternatives: LegalAlternativeOption[];
  citations: LegalCitationReference[];
  jurisdictionApplied: LegalJurisdictionCity;
  lastVerifiedAt: string;
  disclaimer: string;
  zeroPaidApiCallsMade: true;
}

export interface LegalDocumentDraftInput {
  draftType: LegalDraftDocumentType;
  authorityName?: string;
  city?: string;
  plate?: string;
  comparendoNumber?: string;
  infractionCode?: string;
  infractionDate?: string;
  notificationDate?: string;
  modality?: 'presencial' | 'fotomulta_sast' | 'no_determinada';
  factsSummary?: string;
  specificRequest?: string;
  petitionerName?: string;
  petitionerEmail?: string;
  recursoKind?: 'reposicion' | 'reposicion_y_apelacion' | 'revocatoria_directa';
}

export interface LegalDocumentDraftResult {
  draftId: string;
  draftType: LegalDraftDocumentType;
  title: string;
  subject: string;
  authorityTarget: string;
  city: LegalJurisdictionCity;
  plate: string;
  comparendoNumber: string;
  infractionCode: string;
  infractionDate: string;
  bodyText: string;
  formattedReply: string;
  missingFieldsToComplete: string[];
  filingChecklist: string[];
  citations: LegalCitationReference[];
  submissionStatus: 'draft_only_not_submitted';
  requiresExplicitUserSubmission: true;
  historicalNormNote: string | null;
  lastVerifiedAt: string;
  disclaimer: string;
}

export interface ComparendoAnalysisResult {
  analysisId: string;
  extracted: ExtractedComparendoData;
  applicableLegislationOnFactDate: {
    factDateEvaluated: string | null;
    summary: string;
    historicalValidityNote: string | null;
    citations: LegalCitationReference[];
  };
  proceduralChecklist: Array<{
    item: string;
    legalBasis: string;
    status: 'verificable_en_documento' | 'requiere_verificacion_externa' | 'no_consta_en_adjunto';
    note: string;
  }>;
  deadlines: LegalDeadlineItem[];
  legalAlternatives: LegalAlternativeOption[];
  formattedReply: string;
  submissionStatus: 'orientation_only_not_submitted';
  usedGeminiVision: boolean;
  lastVerifiedAt: string;
  disclaimer: string;
  zeroPaidApiCallsMade: true;
}

export interface UserLegalProcedureDoc {
  id: string;
  ownerId: string;
  docCategory: 'draft_document' | 'comparendo_analysis' | 'procedure_consultation';
  draftType?: LegalDraftDocumentType;
  title: string;
  authorityName: string;
  city: LegalJurisdictionCity;
  plate: string;
  comparendoNumber: string;
  infractionCode: string;
  infractionDate: string;
  summary: string;
  contentText: string;
  citationsSummary: string[];
  officialSourceUrls: string[];
  submittedToAuthority: false;
  authorizedByUserAt: string;
  createdAt: string;
  updatedAt: string;
}

