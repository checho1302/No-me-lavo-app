import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';
import {
  NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
  type ComparendoAnalysisResult,
  type ExtractedComparendoData,
  type LegalAlternativeOption,
  type LegalCitationReference,
  type LegalDeadlineItem,
  type LegalDocumentDraftInput,
  type LegalDocumentDraftResult,
  type LegalDraftDocumentType,
  type LegalJurisdictionCity,
  type LegalKnowledgeRecord,
  type LegalVehicleContextSnapshot,
  type TrafficProcedureGuidanceResult,
  type TrafficProcedureTopicId,
} from '../src/utils/troppiLegalTypes.ts';
import {
  detectCityFromQuery,
  normalizeSpanishText,
  troppiLegalIntelligenceService,
} from './troppiLegalIntelligenceService.ts';

const ALLOWED_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_ATTACHMENT_BYTES = 8 * 1024 * 1024; // 8 MB strict cap

/**
 * Validates binary magic bytes so spoofed MIME headers are rejected before AI processing.
 */
export function verifyAttachmentMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (!buffer || buffer.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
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
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'application/pdf') {
    return buffer.subarray(0, 5).toString('ascii') === '%PDF-';
  }
  return false;
}

export function isAllowedAttachmentMime(mimeType: string): boolean {
  return ALLOWED_ATTACHMENT_MIMES.has(mimeType);
}

/**
 * Adds business days (Mon–Fri; excludes weekends, notes Colombian public holidays caveat).
 */
export function addColombianBusinessDays(isoDate: string, businessDays: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  let remaining = Math.max(0, Math.round(businessDays));
  while (remaining > 0) {
    parsed.setUTCDate(parsed.getUTCDate() + 1);
    const day = parsed.getUTCDay();
    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }
  return parsed.toISOString().slice(0, 10);
}

export function addYearsIso(isoDate: string, years: number): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const parsed = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  parsed.setUTCFullYear(parsed.getUTCFullYear() + years);
  return parsed.toISOString().slice(0, 10);
}

function evaluateDateStatus(
  deadlineDate: string | null,
  nowMs: number = Date.now()
): LegalDeadlineItem['status'] {
  if (!deadlineDate) return 'por_verificar';
  const ms = Date.parse(`${deadlineDate}T23:59:59Z`);
  if (Number.isNaN(ms)) return 'por_verificar';
  const diffDays = Math.ceil((ms - nowMs) / 86_400_000);
  if (diffDays < 0) return 'vencido';
  if (diffDays <= 5) return 'proximo_a_vencer';
  return 'vigente';
}

function toCitationReference(record: LegalKnowledgeRecord): LegalCitationReference {
  return {
    recordId: record.id,
    normCitation: record.normCitation,
    articleNumber: record.articleNumber,
    validityStatus: record.validityStatus,
    jurisdictionCity: record.jurisdictionCity,
    officialSourceName: record.officialSourceName,
    officialSourceUrl: record.officialSourceUrl,
    lastVerifiedAt: record.lastVerifiedAt,
  };
}

function collectVerifiedRecords(
  specs: Array<{ type: 'exact'; norm: string; article: string } | { type: 'id'; id: string }>
): LegalKnowledgeRecord[] {
  troppiLegalIntelligenceService.ensureInitialized();
  const seen = new Set<string>();
  const out: LegalKnowledgeRecord[] = [];
  for (const spec of specs) {
    const rec =
      spec.type === 'exact'
        ? troppiLegalIntelligenceService.findExactArticle(spec.norm, spec.article)
        : troppiLegalIntelligenceService.getArticleById(spec.id);
    if (rec && !seen.has(rec.id)) {
      seen.add(rec.id);
      out.push(rec);
    }
  }
  return out;
}

/**
 * Computes real applicable Colombian traffic deadlines from fact/notification dates
 * without inventing dates when missing.
 */
export function computeTrafficLegalDeadlines(params: {
  modality: 'presencial' | 'fotomulta_sast' | 'no_determinada';
  infractionDate?: string | null;
  notificationDate?: string | null;
  nowMs?: number;
}): LegalDeadlineItem[] {
  const nowMs = params.nowMs ?? Date.now();
  const isFotomulta = params.modality === 'fotomulta_sast';
  const anchorDate =
    (isFotomulta ? params.notificationDate || params.infractionDate : params.infractionDate || params.notificationDate) ||
    null;

  const discount50Days = isFotomulta ? 11 : 5;
  const discount25EndDays = isFotomulta ? 26 : 20;
  const impugnacionDays = isFotomulta ? 11 : 5;

  const deadline50 = anchorDate ? addColombianBusinessDays(anchorDate, discount50Days) : null;
  const deadline25 = anchorDate ? addColombianBusinessDays(anchorDate, discount25EndDays) : null;
  const deadlineImpugn = anchorDate ? addColombianBusinessDays(anchorDate, impugnacionDays) : null;
  const caducidadDate = params.infractionDate ? addYearsIso(params.infractionDate, 1) : null;
  const prescripcionDate = params.infractionDate ? addYearsIso(params.infractionDate, 3) : null;

  const items: LegalDeadlineItem[] = [
    {
      id: 'descuento_50',
      label: `Descuento del 50% con curso pedagógico (${discount50Days} días hábiles)`,
      legalBasis: 'Art. 136 Ley 769 de 2002 (mod. Ley 1383/2010, D.L. 019/2012 art. 205 y Ley 1843/2017)',
      deadlineDate: deadline50,
      businessDaysRule: isFotomulta
        ? 'Dentro de los 11 días hábiles siguientes a la notificación de la fotomulta'
        : 'Dentro de los 5 días hábiles siguientes a la orden de comparendo presencial',
      status: evaluateDateStatus(deadline50, nowMs),
      detail: deadline50
        ? `Fecha estimada de referencia (sin descontar festivos nacionales de Colombia): ${deadline50}. Requiere realizar el curso pedagógico en un CIA autorizado.`
        : 'Requiere confirmar la fecha exacta de imposición o notificación en SIMIT/organismo de tránsito para calcular el límite exacto.',
    },
    {
      id: 'descuento_25',
      label: `Descuento del 25% con curso pedagógico (hasta el día hábil ${discount25EndDays})`,
      legalBasis: 'Art. 136 numeral 2 Ley 769 de 2002',
      deadlineDate: deadline25,
      businessDaysRule: isFotomulta
        ? 'Entre el día hábil 12 y el día hábil 26 siguiente a la notificación'
        : 'Entre el día hábil 6 y el día hábil 20 siguiente a la orden de comparendo',
      status: evaluateDateStatus(deadline25, nowMs),
      detail: deadline25
        ? `Fecha estimada de referencia (sin descontar festivos): ${deadline25}. Aplica si se acepta la comisión de la infracción y se realiza el curso pedagógico.`
        : 'Aplica una vez vencido el plazo del 50%, realizando curso pedagógico y pago dentro del rango legal.',
    },
    {
      id: 'impugnacion_audiencia',
      label: `Plazo para solicitar audiencia pública e impugnar (${impugnacionDays} días hábiles)`,
      legalBasis: 'Arts. 135 y 136 Ley 769 de 2002',
      deadlineDate: deadlineImpugn,
      businessDaysRule: isFotomulta
        ? 'Dentro de los 11 días hábiles siguientes a la notificación efectiva'
        : 'Dentro de los 5 días hábiles siguientes a la imposición presencial',
      status: evaluateDateStatus(deadlineImpugn, nowMs),
      detail: deadlineImpugn
        ? `Referencia estimada (sin festivos): ${deadlineImpugn}. Si rechazas la infracción dentro de este término, se programa audiencia pública para ejercer defensa y aportar pruebas.`
        : 'Verifica la fecha exacta de notificación en SIMIT o en la guía de correo para determinar si aún estás en término de solicitar audiencia.',
    },
    {
      id: 'caducidad_accion',
      label: 'Caducidad de la acción contravencional (1 año)',
      legalBasis: 'Art. 161 Ley 769 de 2002 (mod. Ley 1843 de 2017 art. 11)',
      deadlineDate: caducidadDate,
      businessDaysRule: '1 año contado desde la ocurrencia de los hechos (se interrumpe con la celebración efectiva de la audiencia)',
      status: evaluateDateStatus(caducidadDate, nowMs),
      detail: caducidadDate
        ? `Referencia de 1 año desde la fecha de los hechos: ${caducidadDate}. Solo aplica si la autoridad no celebró efectivamente la audiencia dentro de ese año.`
        : 'Para verificar caducidad se requiere confirmar la fecha de los hechos y si existió audiencia o resolución sancionatoria dentro del año siguiente.',
    },
    {
      id: 'prescripcion_sancion',
      label: 'Prescripción de las sanciones (3 años)',
      legalBasis: 'Art. 159 Ley 769 de 2002 (mod. D.L. 019 de 2012 art. 206) y jurisprudencia Consejo de Estado',
      deadlineDate: prescripcionDate,
      businessDaysRule: '3 años desde la ocurrencia del hecho (interrumpible por notificación válida del mandamiento de pago en cobro coactivo)',
      status: evaluateDateStatus(prescripcionDate, nowMs),
      detail: prescripcionDate
        ? `Referencia de 3 años desde los hechos: ${prescripcionDate}. Debe verificarse si se notificó mandamiento de pago de cobro coactivo dentro de ese término.`
        : 'Requiere revisar en SIMIT y en el organismo de tránsito la fecha del comparendo y si existe mandamiento de pago debidamente notificado.',
    },
  ];

  if (isFotomulta) {
    const validationDeadline = params.infractionDate
      ? addColombianBusinessDays(params.infractionDate, 10)
      : null;
    const mailingDeadline = validationDeadline
      ? addColombianBusinessDays(validationDeadline, 3)
      : null;
    items.unshift({
      id: 'fotomulta_validacion_envio',
      label: 'Término legal de validación y envío de fotomulta (10 + 3 días hábiles)',
      legalBasis: 'Art. 8 Ley 1843 de 2017 y Art. 135 Ley 769 de 2002; Sentencias C-980/2010 y C-038/2020',
      deadlineDate: mailingDeadline,
      businessDaysRule:
        'Validación dentro de los 10 días hábiles siguientes a la infracción y envío por correo dentro de los 3 días hábiles siguientes a la validación',
      status: evaluateDateStatus(mailingDeadline, nowMs),
      detail: mailingDeadline
        ? `Referencia aproximada desde la fecha de hechos (sin festivos): validación hasta ${validationDeadline} y envío hasta ${mailingDeadline}. Verifica la guía de correo y fecha de validación en el expediente.`
        : 'Solicita copia de la guía de envío y del soporte de validación para verificar si la autoridad cumplió los términos del art. 8 de la Ley 1843 de 2017.',
    });
  }

  return items;
}

/**
 * Classifies whether a user prompt targets one of the 8 Traffic Rights & Procedures topics
 * or requests drafting one of the 4 formal Colombian legal documents.
 */
export function detectProcedureIntent(query: string): {
  topic: TrafficProcedureTopicId | null;
  draftType: LegalDraftDocumentType | null;
  wantsSavedDocs: boolean;
} {
  const norm = normalizeSpanishText(query);

  const wantsSavedDocs =
    /\b(mis borradores|mis documentos legales|ver borradores|documentos guardados|peticiones guardadas|historial legal)\b/.test(
      norm
    );

  // Explicit draft generation intent
  const asksDraft =
    /\b(borrador|genera\w*|redacta\w*|crea\w*|hazme|modelo|formato|plantilla|escrib\w*|ayudame a hacer|quiero hacer|elabora\w*)\b/.test(
      norm
    );

  if (asksDraft || /\b(derecho de peticion|solicitud de informacion|solicitud de audiencia|recurso de reposicion|recurso de apelacion|recurso administrativo|revocatoria directa)\b/.test(norm)) {
    if (/\b(solicitud de informacion|pedir copia|copia del expediente|solicitar expediente|pedir pruebas|guia de notificacion)\b/.test(norm) && asksDraft) {
      return { topic: null, draftType: 'solicitud_informacion', wantsSavedDocs };
    }
    if (/\b(solicitud de audiencia|pedir audiencia|agendar audiencia|audiencia de descargos|audiencia de impugnacion)\b/.test(norm) && asksDraft) {
      return { topic: null, draftType: 'solicitud_audiencia', wantsSavedDocs };
    }
    if (/\b(recurso administrativo|recurso de reposicion|recurso de apelacion|revocatoria directa|apelar resolucion)\b/.test(norm) && asksDraft) {
      return { topic: null, draftType: 'recurso_administrativo', wantsSavedDocs };
    }
    if (/\b(derecho de peticion)\b/.test(norm) && (asksDraft || /\b(para|por|sobre|contra|comparendo|fotomulta|prescripcion|caducidad)\b/.test(norm))) {
      return { topic: null, draftType: 'derecho_peticion', wantsSavedDocs };
    }
    if (/\b(solicitud de informacion)\b/.test(norm)) {
      return { topic: null, draftType: 'solicitud_informacion', wantsSavedDocs };
    }
    if (/\b(solicitud de audiencia)\b/.test(norm)) {
      return { topic: null, draftType: 'solicitud_audiencia', wantsSavedDocs };
    }
    if (/\b(recurso administrativo|recurso de reposicion|recurso de apelacion)\b/.test(norm)) {
      return { topic: null, draftType: 'recurso_administrativo', wantsSavedDocs };
    }
  }

  // Procedural guidance topic detection
  if (/\b(recuperar|sacar|retirar|salida).{0,25}\b(patios|inmovilizado|vehiculo inmovilizado|moto inmovilizada|carro inmovilizado)\b/.test(norm)) {
    return { topic: 'recuperar_vehiculo_inmovilizado', draftType: null, wantsSavedDocs };
  }
  if (/\b(causales|cuando pueden|por que|motivos).{0,25}\b(inmoviliz|patios|grua)\b/.test(norm) || /\binmovilizacion\b/.test(norm)) {
    return { topic: 'causales_inmovilizacion', draftType: null, wantsSavedDocs };
  }
  if (/\b(derechos|garantias).{0,30}\b(control vial|reten|agente|policia|puesto de control|parada)\b/.test(norm) || /\b(control vial|reten de transito)\b/.test(norm)) {
    return { topic: 'derechos_control_vial', draftType: null, wantsSavedDocs };
  }
  if (/\b(notificacion|notificar|me llego|requisitos).{0,25}\b(fotomulta|fotodeteccion|sast|camara)\b/.test(norm)) {
    return { topic: 'notificacion_fotomultas', draftType: null, wantsSavedDocs };
  }
  if (/\b(como impugnar|impugnar|impugnacion|defenderme de un comparendo|apelar un comparendo|audiencia contravencional)\b/.test(norm)) {
    return { topic: 'como_impugnar', draftType: null, wantsSavedDocs };
  }
  if (/\b(descuento|descuentos|curso pedagogico|50%|25%|rebaja).{0,25}\b(comparendo|multa|fotomulta|infraccion)?\b/.test(norm)) {
    return { topic: 'descuentos_cursos', draftType: null, wantsSavedDocs };
  }
  if (/\b(plazos|terminos|cuantos dias|caducidad|prescripcion).{0,30}\b(comparendo|multa|fotomulta|impugnar|audiencia|peticion|transito)\b/.test(norm)) {
    return { topic: 'plazos_legales', draftType: null, wantsSavedDocs };
  }
  if (/\b(cumple|requisitos legales|procedimiento de transito|procedimiento legal|es valido el procedimiento|debido proceso)\b/.test(norm)) {
    return { topic: 'verificar_procedimiento', draftType: null, wantsSavedDocs };
  }

  return { topic: null, draftType: null, wantsSavedDocs };
}

interface TopicBlueprint {
  title: string;
  articleRefs: Array<{ type: 'exact'; norm: string; article: string } | { type: 'id'; id: string }>;
  keyRequirements: string[];
  citizenRights: string[];
  legalAlternatives: LegalAlternativeOption[];
}

const TOPIC_BLUEPRINTS: Record<TrafficProcedureTopicId, TopicBlueprint> = {
  verificar_procedimiento: {
    title: 'Verificación de requisitos legales de un procedimiento de tránsito',
    articleRefs: [
      { type: 'exact', norm: '769', article: '3' },
      { type: 'exact', norm: '769', article: '7' },
      { type: 'exact', norm: '769', article: '135' },
      { type: 'exact', norm: '769', article: '136' },
      { type: 'exact', norm: '1843', article: '8' },
      { type: 'id', id: 'jurisprudencia_corte_c038_2020_fotomultas' },
    ],
    keyRequirements: [
      'Competencia de la autoridad: únicamente las autoridades y agentes de tránsito previstos en los arts. 3 y 7 de la Ley 769 de 2002 (y Policía de Tránsito en su jurisdicción) pueden imponer órdenes de comparendo.',
      'Orden formal de comparendo (art. 135 Ley 769/2002): debe indicar fecha, hora, lugar, código exacto de infracción, placa, autoridad, identificación del agente y entrega de copia al presunto infractor.',
      'Debida notificación: en comparendo presencial con entrega en sitio (si se niega a firmar, firma un testigo conforme al art. 135); en fotomultas, validación dentro de 10 días hábiles y envío en 3 días hábiles siguientes a la dirección registrada en el RUNT (art. 8 Ley 1843/2017).',
      'Prueba objetiva y debido proceso (art. 29 C.P. y Sentencia C-038/2020): la autoridad debe contar con soporte probatorio idóneo y permitir descargos en audiencia pública antes de imponer sanción en firme.',
    ],
    citizenRights: [
      'Conocer el código exacto de la infracción y los hechos imputados en la orden de comparendo.',
      'Dejar constancia de observaciones o solicitar audiencia pública de descargos sin perder el derecho al debido proceso.',
      'Acceder a la copia íntegra del expediente contravencional mediante solicitud de información (art. 14 num. 1 Ley 1755/2015).',
      'Presentar pruebas y controvertir las allegadas por la autoridad antes del fallo sancionatorio.',
    ],
    legalAlternatives: [
      {
        id: 'solicitar_expediente',
        title: 'Solicitar copia del expediente y pruebas (Solicitud de información)',
        applicability: 'Cuando faltan soportes o deseas verificar si la autoridad cumplió cada requisito legal.',
        legalBasis: 'Art. 23 C.P. y Art. 14 num. 1 Ley 1755 de 2015 (respuesta en 10 días hábiles)',
        considerations: 'No suspende el plazo del art. 136 para pedir audiencia; úsala en paralelo si el comparendo es reciente.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'pedir_audiencia',
        title: 'Solicitar audiencia pública de descargos / impugnación',
        applicability: 'Si estás dentro de los 5 días hábiles (presencial) u 11 días hábiles (fotomulta) y no aceptas la infracción.',
        legalBasis: 'Arts. 135, 136 y 138 Ley 769 de 2002',
        considerations: 'Permite exponer argumentos y pruebas ante el inspector de tránsito. El resultado depende de la valoración probatoria de la autoridad.',
        suggestedDraftType: 'solicitud_audiencia',
      },
      {
        id: 'acoger_descuento',
        title: 'Evaluar pago con descuento y curso pedagógico',
        applicability: 'Si aceptas la infracción y te encuentras dentro de los plazos de 50% o 25% de descuento.',
        legalBasis: 'Art. 136 Ley 769 de 2002',
        considerations: 'El pago con descuento implica aceptación de la comisión de la infracción y cierra la discusión contravencional.',
      },
    ],
  },

  derechos_control_vial: {
    title: 'Derechos y deberes del conductor durante un control vial en Colombia',
    articleRefs: [
      { type: 'exact', norm: '769', article: '7' },
      { type: 'exact', norm: '769', article: '125' },
      { type: 'exact', norm: '769', article: '135' },
      { type: 'exact', norm: '769', article: '152' },
      { type: 'id', id: 'resolucion_20223040045295_2022_licencias_tramites' },
      { type: 'id', id: 'resolucion_1844_2015_inmlcf_alcoholemia' },
    ],
    keyRequirements: [
      'Identificación visible del agente o policía de tránsito en servicio (art. 7 Ley 769/2002) y trato respetuoso.',
      'Verificación de documentos en línea vía RUNT: conforme a la Resolución Única de Tránsito 20223040045295 de 2022 y circulares del MinTransporte, la consulta en tiempo real en el RUNT acredita vigencia de licencia de conducción, licencia de tránsito, SOAT y RTM.',
      'En pruebas de alcoholemia (Ley 1696/2013 y Resolución 1844/2015 INMLCF): deben cumplirse garantías plenas de información previa, calibración vigente del alcosensor, boquilla nueva desechable y entrega de tirilla impresa (la renuencia injustificada acarrea sanción máxima del art. 152 y Sentencia C-633/2014).',
      'Si el procedimiento concluye en orden de comparendo, debe entregarse copia al conductor (art. 135 Ley 769/2002).',
    ],
    citizenRights: [
      'Exigir la identificación del funcionario y la indicación clara del código de infracción atribuido.',
      'Acreditar la vigencia de licencia de tránsito, licencia de conducción, SOAT y RTM mediante consulta en línea en el RUNT cuando no se porten en físico.',
      'Grabar en audio o video el procedimiento en vía pública siempre que no se obstruya, agreda ni impida la labor de la autoridad.',
      'Contar con hasta 60 minutos para subsanar la causa en sitio cuando la infracción admite subsanación conforme al art. 125 de la Ley 769 de 2002 (ej. traer conductor habilitado o corregir falla subsanable cuando proceda).',
      'No ser obligado a firmar el comparendo si estás en desacuerdo: la firma no implica aceptación, solo notificación; si no firmas, firma un testigo (art. 135 Ley 769/2002).',
      'Exigir acta de inventario detallada del estado del vehículo antes de que sea subido a grúa en caso de inmovilización (art. 125).',
    ],
    legalAlternatives: [
      {
        id: 'solicitar_audiencia_control',
        title: 'Solicitar audiencia pública si consideras irregular el procedimiento',
        applicability: 'Dentro de los 5 días hábiles siguientes a la imposición presencial del comparendo.',
        legalBasis: 'Arts. 135 y 136 Ley 769 de 2002',
        considerations: 'Conserva videos, fotos, copia del comparendo y datos de testigos para aportarlos en audiencia.',
        suggestedDraftType: 'solicitud_audiencia',
      },
      {
        id: 'derecho_peticion_control',
        title: 'Radicar derecho de petición o solicitud de información sobre el operativo',
        applicability: 'Para solicitar copia del acta de inventario, orden de comparendo o soporte técnico (ej. calibración de alcosensor).',
        legalBasis: 'Art. 23 C.P. y Ley 1755 de 2015',
        considerations: 'La entidad tiene 10 días hábiles para entregar documentos e información y 15 días hábiles para peticiones generales.',
        suggestedDraftType: 'solicitud_informacion',
      },
    ],
  },

  causales_inmovilizacion: {
    title: 'Causales legales de inmovilización de vehículos en Colombia',
    articleRefs: [
      { type: 'exact', norm: '769', article: '125' },
      { type: 'exact', norm: '769', article: '127' },
      { type: 'exact', norm: '769', article: '131' },
      { type: 'exact', norm: '769', article: '152' },
    ],
    keyRequirements: [
      'Principio de legalidad (art. 125 Ley 769/2002): la inmovilización SOLO procede en los casos expresamente previstos en el Código Nacional de Tránsito (principalmente art. 131 y art. 152).',
      'Principales causales vigentes (art. 131 y art. 152): circular sin SOAT vigente (D.02), sin Revisión Técnico-Mecánica vigente (C.35), conducir sin haber obtenido licencia (D.01) o con licencia vencida/suspendida (B.02 / H.02 según caso), incumplir Pico y Placa (C.14), conducir en estado de embriaguez o sustancias psicoactivas (art. 152), estacionar en sitio prohibido sin presencia del conductor (art. 127 y C.02), prestar servicio público no autorizado (D.12), transitar sin placas o con placas adulteradas (B.03/B.04).',
      'Subsanación en sitio (art. 125 Ley 769/2002): cuando la falta que da lugar a la inmovilización pueda subsanarse en el lugar de los hechos dentro de los 60 minutos siguientes (por ejemplo, allegando un conductor con licencia vigente en caso de licencia vencida o corrigiendo luces), NO debe trasladarse el vehículo a patios, sin perjuicio del comparendo.',
      'Vehículo mal estacionado con conductor presente (art. 127): si el conductor llega antes de que el vehículo sea retirado por la grúa, procede la imposición del comparendo pero no el traslado a patios si el conductor retira el vehículo.',
    ],
    citizenRights: [
      'Verificar que la infracción imputada contemple expresamente la sanción accesoria de inmovilización en el art. 131 o art. 152 de la Ley 769 de 2002.',
      'Subsanar la causa en el sitio dentro del término legal de hasta 60 minutos cuando la infracción sea subsanable (art. 125).',
      'Recibir copia del acta de inventario vehicular detallada (rayones, espejos, accesorios, kilometraje y pertenencias) antes del traslado a patios.',
      'Reclamar formalmente por daños causados durante el traslado en grúa o la custodia en patios con base en el inventario de ingreso.',
    ],
    legalAlternatives: [
      {
        id: 'solicitud_info_inmovilizacion',
        title: 'Solicitar copia del acta de inventario, orden de grúa y comparendo',
        applicability: 'Si requieres verificar el soporte de la inmovilización o reclamar inconsistencias en patios/grúa.',
        legalBasis: 'Art. 125 Ley 769 de 2002 y Art. 14 num. 1 Ley 1755 de 2015',
        considerations: 'Permite obtener soporte documental oficial en 10 días hábiles.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'impugnar_comparendo_inmovilizacion',
        title: 'Solicitar audiencia pública frente al comparendo origen de la inmovilización',
        applicability: 'Dentro de los 5 días hábiles siguientes si consideras que no se configuró la infracción o se negó indebidamente la subsanación.',
        legalBasis: 'Arts. 125, 135 y 136 Ley 769 de 2002',
        considerations: 'En caso de exoneración posterior en audiencia, revisa ante el organismo de tránsito la devolución/reliquidación de costos según el fallo.',
        suggestedDraftType: 'solicitud_audiencia',
      },
    ],
  },

  como_impugnar: {
    title: 'Cómo impugnar un comparendo de tránsito en Colombia',
    articleRefs: [
      { type: 'exact', norm: '769', article: '135' },
      { type: 'exact', norm: '769', article: '136' },
      { type: 'exact', norm: '769', article: '137' },
      { type: 'exact', norm: '769', article: '138' },
      { type: 'exact', norm: '769', article: '142' },
      { type: 'id', id: 'jurisprudencia_corte_c038_2020_fotomultas' },
      { type: 'id', id: 'jurisprudencia_corte_c321_2022_deberes_propietario' },
    ],
    keyRequirements: [
      'Oportunidad legal (art. 136 Ley 769/2002): si rechazas la comisión de la infracción, debes comparecer o agendar audiencia ante el organismo de tránsito dentro de los 5 días hábiles siguientes (comparendo presencial) o dentro de los 11 días hábiles siguientes a la notificación (fotomulta).',
      'Audiencia pública (art. 136 y 138): en audiencia el presunto infractor rinde descargos, solicita y aporta pruebas (documentos, fotos, videos, testimonios, registros RUNT/GPS) y puede actuar directamente o mediante abogado titulado.',
      'Carga de la prueba y responsabilidad personal (Sentencia C-038/2020): en fotomultas por conductas de conducción (ej. exceso de velocidad, semáforo en rojo), la autoridad debe probar quién conducía; sin embargo, según Sentencia C-321/2022, el propietario sí responde por deberes objetivos de vigilancia sobre SOAT, RTM y mantenimiento salvo prueba de fuerza mayor, caso fortuito o hecho exclusivo de un tercero (ej. hurto denunciado).',
      'Recursos contra el fallo (art. 142 Ley 769/2002): se interponen y sustentan en la misma audiencia (reposición siempre; apelación únicamente cuando proceda segunda instancia conforme al art. 134).',
    ],
    citizenRights: [
      'Presunción de inocencia y derecho al debido proceso administrativo (art. 29 Constitución Política).',
      'Conocer previamente todas las pruebas en las que se funda la orden de comparendo.',
      'Solicitar la práctica de pruebas pertinentes y conducentes en audiencia.',
      'Interponer los recursos legales procedentes contra el fallo sancionatorio (art. 142 Ley 769/2002).',
    ],
    legalAlternatives: [
      {
        id: 'solicitud_audiencia_impugnar',
        title: 'Generar borrador de solicitud de audiencia pública de impugnación',
        applicability: 'Si estás dentro del término de 5 días hábiles (presencial) u 11 días hábiles (fotomulta).',
        legalBasis: 'Arts. 135, 136 y 138 Ley 769 de 2002',
        considerations: 'Debes agendar y radicar la solicitud directamente en los canales oficiales del organismo de tránsito correspondiente. No garantiza exoneración automática.',
        suggestedDraftType: 'solicitud_audiencia',
      },
      {
        id: 'solicitud_pruebas_impugnar',
        title: 'Solicitar copia del expediente y soportes probatorios',
        applicability: 'Previo o paralelo a la audiencia para preparar la defensa con pruebas oficiales.',
        legalBasis: 'Art. 14 num. 1 Ley 1755 de 2015',
        considerations: 'Permite revisar orden de comparendo, guía de envío, señalización y autorización/calibración del equipo.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'recurso_contra_fallo',
        title: 'Preparar borrador de recurso administrativo (si ya existe resolución sancionatoria)',
        applicability: 'Cuando la autoridad ya emitió acto administrativo definitivo o fallo susceptible de reposición/apelación o revocatoria directa.',
        legalBasis: 'Art. 142 Ley 769 de 2002 y Arts. 74–77, 93 CPACA',
        considerations: 'En audiencia contravencional el recurso se interpone y sustenta en la misma audiencia; para actos escritos notificados fuera de audiencia rigen 10 días hábiles del CPACA.',
        suggestedDraftType: 'recurso_administrativo',
      },
    ],
  },

  notificacion_fotomultas: {
    title: 'Requisitos legales de notificación y validez de fotomultas (SAST)',
    articleRefs: [
      { type: 'exact', norm: '1843', article: '4' },
      { type: 'exact', norm: '1843', article: '8' },
      { type: 'exact', norm: '1843', article: '9' },
      { type: 'exact', norm: '1843', article: '10' },
      { type: 'exact', norm: '769', article: '135' },
      { type: 'exact', norm: '769', article: '137' },
      { type: 'id', id: 'jurisprudencia_corte_c038_2020_fotomultas' },
      { type: 'id', id: 'jurisprudencia_corte_c321_2022_deberes_propietario' },
      { type: 'id', id: 'jurisprudencia_corte_c980_2010_notificacion_fotomultas' },
    ],
    keyRequirements: [
      'Validación y envío oportuno (art. 8 Ley 1843/2017): la autoridad dispone de hasta 10 días hábiles desde la detección para validar el comparendo y debe enviarlo por correo certificado (o correo electrónico si el ciudadano autorizó notificación electrónica en RUNT) dentro de los 3 días hábiles siguientes a la validación.',
      'Dirección oficial RUNT (art. 8 Ley 1843/2017 y C-980/2010): el envío debe realizarse a la última dirección registrada por el propietario en el RUNT. Si la entrega personal falla, la autoridad debe agotar la notificación por aviso conforme al CPACA (art. 69 Ley 1437/2011).',
      'Señalización previa y autorización SAST (Ley 1843/2017 arts. 2 y 10): el sistema de fotodetección debe contar con autorización del Ministerio de Transporte / ANSV, señalización visible previa a la zona de detección y calibración metrológica vigente cuando mida velocidad.',
      'Individualización del conductor (Sentencia C-038/2020) vs deberes objetivos del propietario (Sentencia C-321/2022): la notificación del comparendo al propietario es válida para vincularlo al proceso (C-980/2010), pero la sanción por conductas de conducción exige identificar plenamente al infractor en el proceso, salvo las obligaciones propias del propietario (SOAT, RTM y condiciones técnico-mecánicas).',
    ],
    citizenRights: [
      'Recibir el comparendo junto con los soportes probatorios (fotografía/video) que permitan ejercer el derecho de defensa.',
      'Solicitar copia de la guía de envío, constancia de notificación por aviso, autorización del SAST y certificado de calibración vigente.',
      'Solicitar audiencia pública dentro de los 11 días hábiles siguientes a la notificación efectiva.',
      'Contar con descuentos del 50% (días 1–11 hábiles) o 25% (días 12–26 hábiles) con curso pedagógico si decide aceptar la infracción.',
    ],
    legalAlternatives: [
      {
        id: 'solicitud_info_fotomulta',
        title: 'Solicitar soportes de notificación, autorización SAST y calibración',
        applicability: 'Para verificar objetivamente si la fotomulta cumplió los requisitos de la Ley 1843/2017 antes de decidir.',
        legalBasis: 'Ley 1843 de 2017 arts. 8–10 y Art. 14 num. 1 Ley 1755 de 2015',
        considerations: 'Permite revisar fechas exactas de validación, envío postal y notificación por aviso.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'audiencia_fotomulta',
        title: 'Solicitar audiencia de impugnación (dentro de los 11 días hábiles)',
        applicability: 'Si estás dentro del término legal desde la notificación y deseas controvertir la fotomulta.',
        legalBasis: 'Art. 136 Ley 769 de 2002 y Sentencia C-038 de 2020',
        considerations: 'Recuerda actualizar siempre tu dirección y correo en el RUNT para evitar notificaciones por aviso inadvertidas.',
        suggestedDraftType: 'solicitud_audiencia',
      },
      {
        id: 'peticion_indebida_notificacion',
        title: 'Radicar derecho de petición por presunta indebida notificación / revocatoria',
        applicability: 'Si nunca fuiste notificado en tu dirección RUNT vigente y ya figura resolución sancionatoria.',
        legalBasis: 'Art. 23 C.P., Ley 1755/2015, Art. 8 Ley 1843/2017 y Art. 93 CPACA',
        considerations: 'La procedencia depende de que la autoridad no logre acreditar la notificación legalmente surtida conforme al expediente.',
        suggestedDraftType: 'derecho_peticion',
      },
    ],
  },

  plazos_legales: {
    title: 'Plazos y términos legales aplicables en procedimientos de tránsito',
    articleRefs: [
      { type: 'exact', norm: '769', article: '136' },
      { type: 'exact', norm: '769', article: '142' },
      { type: 'exact', norm: '769', article: '159' },
      { type: 'exact', norm: '769', article: '161' },
      { type: 'exact', norm: '1843', article: '8' },
      { type: 'id', id: 'ley_1755_2015_derecho_peticion_transito' },
      { type: 'id', id: 'jurisprudencia_consejo_estado_prescripcion_caducidad' },
    ],
    keyRequirements: [
      'Comparendo presencial (art. 136 Ley 769/2002): 5 días hábiles para 50% de descuento con curso pedagógico o para solicitar audiencia de impugnación; días hábiles 6 a 20 para 25% de descuento con curso.',
      'Fotomulta / medios tecnológicos (art. 136 y Ley 1843/2017): validación en 10 días hábiles + envío en 3 días hábiles; 11 días hábiles desde la notificación para 50% de descuento con curso o para solicitar audiencia; días hábiles 12 a 26 para 25% de descuento con curso.',
      'Caducidad de la acción (art. 161 Ley 769/2002, mod. Ley 1843/2017 art. 11): 1 año desde la ocurrencia de los hechos (se interrumpe con la celebración efectiva de la audiencia).',
      'Prescripción de la sanción (art. 159 Ley 769/2002): 3 años desde los hechos (interrumpible con la notificación del mandamiento de pago en cobro coactivo, tras lo cual corre nuevo término según criterio del Consejo de Estado).',
      'Derechos de petición (art. 14 Ley 1755/2015): 10 días hábiles para documentos e información, 15 días hábiles para peticiones generales y 30 días hábiles para consultas.',
    ],
    citizenRights: [
      'Contar con términos claros en días hábiles para ejercer defensa o acceder a descuentos pedagógicos.',
      'Solicitar la declaratoria de caducidad (art. 161) o prescripción (art. 159) cuando se verifiquen los supuestos legales y no exista interrupción válida.',
      'Recibir respuesta de fondo y oportuna a sus derechos de petición dentro de los plazos de la Ley 1755 de 2015.',
    ],
    legalAlternatives: [
      {
        id: 'peticion_prescripcion_caducidad',
        title: 'Generar borrador de derecho de petición (prescripción o caducidad)',
        applicability: 'Cuando han transcurrido más de 1 año sin audiencia (caducidad) o más de 3 años sin notificación de mandamiento de pago (prescripción).',
        legalBasis: 'Arts. 159 y 161 Ley 769 de 2002; Ley 1755 de 2015',
        considerations: 'Verifica previamente en SIMIT y en el expediente si existió mandamiento de pago notificado que haya interrumpido la prescripción.',
        suggestedDraftType: 'derecho_peticion',
      },
      {
        id: 'solicitud_audiencia_plazos',
        title: 'Generar solicitud de audiencia dentro del término legal',
        applicability: 'Si el comparendo fue impuesto o notificado recientemente (dentro de 5 u 11 días hábiles).',
        legalBasis: 'Art. 136 Ley 769 de 2002',
        considerations: 'Respetar estrictamente el conteo de días hábiles según modalidad presencial o fotomulta.',
        suggestedDraftType: 'solicitud_audiencia',
      },
    ],
  },

  descuentos_cursos: {
    title: 'Descuentos legales en multas y cursos pedagógicos (Art. 136 Ley 769/2002)',
    articleRefs: [
      { type: 'exact', norm: '769', article: '136' },
      { type: 'exact', norm: '1383', article: '24' },
      { type: 'id', id: 'decreto_ley_019_2012_tramites_transito' },
    ],
    keyRequirements: [
      'Descuento del 50% (art. 136 num. 1): asistiendo a curso sobre normas de tránsito en un Centro Integral de Atención (CIA) u organismo autorizado y pagando dentro de los 5 días hábiles siguientes (comparendo presencial) u 11 días hábiles siguientes a la notificación (fotomulta).',
      'Descuento del 25% (art. 136 num. 2): asistiendo a curso pedagógico y pagando entre el día hábil 6 y 20 (presencial) o entre el día hábil 12 y 26 (fotomulta).',
      'Efecto legal del acogimiento al descuento: el art. 136 establece que el descuento aplica cuando el inculpado acepta la comisión de la infracción; por tanto, pagar con descuento implica renunciar a impugnar ese comparendo.',
      'Si el presunto infractor solicita audiencia dentro del término y finalmente resulta sancionado, pierde los descuentos por pronto pago del art. 136.',
    ],
    citizenRights: [
      'Acceder al curso pedagógico en un Centro Integral de Atención (CIA) autorizado y verificar el registro del certificado ante RUNT/SIMIT.',
      'Conocer el valor liquidado oficial en SIMIT antes de efectuar el pago.',
      'Elegir informadamente entre acogerse al descuento pedagógico o ejercer su derecho de defensa en audiencia pública.',
    ],
    legalAlternatives: [
      {
        id: 'curso_y_pago_oportuno',
        title: 'Realizar curso pedagógico en CIA autorizado y pagar con 50% o 25% de descuento',
        applicability: 'Si aceptas la infracción y estás dentro de los plazos hábiles del art. 136.',
        legalBasis: 'Art. 136 Ley 769 de 2002',
        considerations: 'Conserva el comprobante de pago y el certificado del curso pedagógico hasta confirmar el descargue en SIMIT.',
      },
      {
        id: 'evaluar_impugnacion_en_vez_de_descuento',
        title: 'Solicitar audiencia pública si consideras que la infracción no ocurrió',
        applicability: 'Si cuentas con soportes probatorios sólidos y estás dentro de los 5 u 11 días hábiles.',
        legalBasis: 'Arts. 135 y 136 Ley 769 de 2002',
        considerations: 'Impugnar suspende el pago inmediato pero si el fallo es adverso se deberá cancelar el 100% de la multa.',
        suggestedDraftType: 'solicitud_audiencia',
      },
    ],
  },

  recuperar_vehiculo_inmovilizado: {
    title: 'Procedimiento legal para recuperar un vehículo inmovilizado en patios',
    articleRefs: [
      { type: 'exact', norm: '769', article: '125' },
      { type: 'exact', norm: '769', article: '127' },
      { type: 'exact', norm: '769', article: '128' },
      { type: 'id', id: 'resolucion_20223040045295_2022_licencias_tramites' },
    ],
    keyRequirements: [
      'Subsanar la causa de inmovilización (art. 125 Ley 769/2002): acreditar el cumplimiento del requisito faltante (ej. expedición de SOAT vigente en RUNT, cita/aprobación de RTM mediante traslado en grúa si aplica, conductor con licencia vigente, retiro de elementos prohibidos).',
      'Tramitar la orden de entrega ante la autoridad de tránsito competente: comparecer (propietario o autorizado con poder autenticado, según normativa local) con documento de identidad, licencia de tránsito, licencia de conducción vigente, SOAT y RTM vigentes (cuando no sea la causa subsanable por grúa).',
      'Liquidación y pago de grúa y parqueadero (patios): el art. 125 establece que la entrega del vehículo inmovilizado NO está condicionada al pago previo de la multa del comparendo (la multa sigue su trámite contravencional independiente), pero sí al pago de los servicios de grúa y patios causados, salvo que en audiencia se declare exoneración y proceda devolución/exención conforme a la orden de la autoridad.',
      'Revisión física contra inventario de ingreso: al retirar el vehículo de patios, verificar su estado físico frente al inventario levantado al momento de la inmovilización.',
    ],
    citizenRights: [
      'Retirar el vehículo una vez subsanada la causa y emitida la orden de salida SIN que se te exija pagar por adelantado la multa del comparendo (art. 125 Ley 769/2002).',
      'Revisar el vehículo al recibirlo en patios y dejar constancia escrita de cualquier daño o faltante frente al inventario inicial.',
      'Conocer las tarifas oficiales vigentes de grúa y patios fijadas por la autoridad territorial correspondiente.',
      'Evitar el abandono legal (art. 128 Ley 769/2002, mod. Ley 1730/2014): recuerda que después de 1 año sin reclamar el vehículo la autoridad puede iniciar declaratoria de abandono.',
    ],
    legalAlternatives: [
      {
        id: 'solicitud_info_patios',
        title: 'Solicitar copia del acta de inventario y liquidación oficial de patios/grúa',
        applicability: 'Si detectas cobros inconsistentes, demoras injustificadas en la orden de entrega o daños en el vehículo.',
        legalBasis: 'Art. 125 Ley 769 de 2002 y Ley 1755 de 2015',
        considerations: 'Toma fotografías y videos al momento de retirar el vehículo y conserva todos los recibos.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'derecho_peticion_patios',
        title: 'Radicar derecho de petición por retención indebida o daños en custodia',
        applicability: 'Si te exigen el pago de la multa para entregar el vehículo o el vehículo sufrió daños durante grúa/patios.',
        legalBasis: 'Art. 125 Ley 769 de 2002 y Art. 23 C.P.',
        considerations: 'Adjunta copia del inventario inicial, inventario de salida y evidencias fotográficas.',
        suggestedDraftType: 'derecho_peticion',
      },
    ],
  },
};

export class TroppiTrafficRightsService {
  private geminiClient: GoogleGenAI | null | undefined = undefined;

  private getGeminiClient(): GoogleGenAI | null {
    if (this.geminiClient !== undefined) return this.geminiClient;
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      this.geminiClient = null;
      return null;
    }
    this.geminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
    return this.geminiClient;
  }

  /**
   * Provides structured legal orientation for any of the 8 Colombian traffic rights & procedures topics,
   * citing exclusively verified records from TroppiLegalIntelligenceService.
   */
  public getTrafficProcedureGuidance(params: {
    topic: TrafficProcedureTopicId;
    question?: string;
    city?: LegalJurisdictionCity | null;
    modality?: 'presencial' | 'fotomulta_sast' | 'no_determinada';
    infractionDate?: string | null;
    notificationDate?: string | null;
    vehicleContext?: LegalVehicleContextSnapshot | null;
  }): TrafficProcedureGuidanceResult {
    troppiLegalIntelligenceService.ensureInitialized();
    const status = troppiLegalIntelligenceService.getKnowledgeBaseStatus();
    const blueprint = TOPIC_BLUEPRINTS[params.topic] ?? TOPIC_BLUEPRINTS.verificar_procedimiento;

    const detected = detectCityFromQuery(params.question || '', params.vehicleContext?.city);
    const resolvedCity: LegalJurisdictionCity = params.city ?? detected.city ?? 'Nacional';

    const verifiedRecords = collectVerifiedRecords(blueprint.articleRefs);

    // If user also supplied a specific free-form question, enrich with top verified RAG hits
    if (params.question && params.question.trim().length >= 5) {
      const rag = troppiLegalIntelligenceService.retrieveRelevantRecords(params.question, {
        city: resolvedCity !== 'Nacional' ? resolvedCity : null,
        topK: 3,
        vehicleContext: params.vehicleContext,
      });
      const existingIds = new Set(verifiedRecords.map((r) => r.id));
      for (const hit of rag.hits) {
        if (!existingIds.has(hit.record.id)) {
          verifiedRecords.push(hit.record);
          existingIds.add(hit.record.id);
        }
      }
    }

    const citations = verifiedRecords.map(toCitationReference);
    const modality =
      params.modality ??
      (params.topic === 'notificacion_fotomultas' ? 'fotomulta_sast' : 'no_determinada');

    const deadlines = computeTrafficLegalDeadlines({
      modality,
      infractionDate: params.infractionDate,
      notificationDate: params.notificationDate,
    });

    const verifiedDateOnly = status.lastVerifiedAt.slice(0, 10);
    const officialSources = Array.from(
      new Map(citations.map((c) => [c.officialSourceUrl, `${c.officialSourceName}: ${c.officialSourceUrl}`])).values()
    );

    const lines: string[] = [
      `ORIENTACIÓN SOBRE DERECHOS Y PROCEDIMIENTOS DE TRÁNSITO`,
      `Tema: ${blueprint.title}`,
      resolvedCity !== 'Nacional' ? `Jurisdicción de referencia: ${resolvedCity} (normativa nacional aplicable en toda Colombia)` : 'Jurisdicción: Nacional (Colombia)',
      '',
      '1. Requisitos legales verificados',
      ...blueprint.keyRequirements.map((r) => `• ${r}`),
      '',
      '2. Tus derechos y garantías',
      ...blueprint.citizenRights.map((r) => `• ${r}`),
      '',
      '3. Plazos legales aplicables',
      ...deadlines.slice(0, 5).map(
        (d) =>
          `• ${d.label}${d.deadlineDate ? ` (ref. ${d.deadlineDate})` : ''}: ${d.businessDaysRule}. [${d.legalBasis}]`
      ),
      '',
      '4. Alternativas legales disponibles (sin garantizar resultado)',
      ...blueprint.legalAlternatives.map(
        (a) => `• ${a.title} — ${a.applicability} Base: ${a.legalBasis}. ${a.considerations}`
      ),
      '',
      '5. Normativa oficial verificada consultada',
      ...citations.slice(0, 6).map((c) => `• ${c.normCitation} — Art. ${c.articleNumber} (${c.validityStatus.replace(/_/g, ' ')})`),
      '',
      '6. Fuentes oficiales verificadas',
      ...officialSources.slice(0, 5).map((s) => `• ${s}`),
      '',
      `Última verificación base jurídica: ${verifiedDateOnly}.`,
      NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
    ];

    return {
      topic: params.topic,
      topicTitle: blueprint.title,
      formattedReply: lines.join('\n'),
      keyRequirements: blueprint.keyRequirements,
      citizenRights: blueprint.citizenRights,
      deadlines,
      legalAlternatives: blueprint.legalAlternatives,
      citations,
      jurisdictionApplied: resolvedCity,
      lastVerifiedAt: status.lastVerifiedAt,
      disclaimer: NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
      zeroPaidApiCallsMade: true,
    };
  }

  /**
   * Generates a complete Colombian legal draft document (Derecho de Petición,
   * Solicitud de Información, Solicitud de Audiencia, or Recurso Administrativo)
   * grounded exclusively in TroppiLegalIntelligenceService.
   * NEVER files/submits documents to authorities automatically.
   */
  public generateLegalDraft(
    input: LegalDocumentDraftInput,
    vehicleContext?: LegalVehicleContextSnapshot | null
  ): LegalDocumentDraftResult {
    troppiLegalIntelligenceService.ensureInitialized();
    const status = troppiLegalIntelligenceService.getKnowledgeBaseStatus();

    const clean = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const plate = clean(input.plate || vehicleContext?.plate || '', 12).toUpperCase();
    const comparendoNumber = clean(input.comparendoNumber || '', 64);
    const infractionCode = clean(input.infractionCode || '', 24).toUpperCase();
    const infractionDate = /^\d{4}-\d{2}-\d{2}$/.test(clean(input.infractionDate || '', 10))
      ? clean(input.infractionDate || '', 10)
      : '';
    const notificationDate = /^\d{4}-\d{2}-\d{2}$/.test(clean(input.notificationDate || '', 10))
      ? clean(input.notificationDate || '', 10)
      : '';

    const detected = detectCityFromQuery(
      `${input.city || ''} ${input.authorityName || ''}`,
      vehicleContext?.city
    );
    const resolvedCity: LegalJurisdictionCity = detected.city ?? 'Nacional';
    const cityLabel =
      clean(input.city, 48) || (resolvedCity !== 'Nacional' ? resolvedCity : '[CIUDAD / MUNICIPIO]');
    const authorityTarget =
      clean(input.authorityName, 140) ||
      (resolvedCity !== 'Nacional'
        ? `Secretaría de Movilidad / Organismo de Tránsito de ${resolvedCity}`
        : 'Secretaría de Movilidad / Organismo de Tránsito competente');

    const petitionerName = clean(input.petitionerName, 100) || '[NOMBRE COMPLETO DEL SOLICITANTE]';
    const petitionerEmail = clean(input.petitionerEmail, 120) || '[CORREO ELECTRÓNICO DE NOTIFICACIÓN]';
    const factsSummary = clean(input.factsSummary, 1000);
    const specificRequest = clean(input.specificRequest, 800);
    const modality = input.modality ?? 'no_determinada';
    const todayIso = new Date().toISOString().slice(0, 10);

    // Query historical / applicable law for the date of facts if provided
    let historicalNormNote: string | null = null;
    if (infractionDate) {
      const yr = parseInt(infractionDate.slice(0, 4), 10);
      if (yr < 2017 && modality === 'fotomulta_sast') {
        historicalNormNote = `Para hechos ocurridos el ${infractionDate} (antes de la Ley 1843 del 14 de julio de 2017), se aplica la Ley 769 de 2002 con las reformas de la Ley 1383 de 2010 y el Decreto Ley 019 de 2012, junto con la Sentencia C-980 de 2010.`;
      } else if (yr < 2020 && modality === 'fotomulta_sast') {
        historicalNormNote = `Para hechos del ${infractionDate}, rige la Ley 1843 de 2017 junto con la Ley 769 de 2002; la Sentencia C-038 de 2020 (6 de febrero de 2020) precisó la prohibición de solidaridad automática en sanciones de conducción.`;
      } else {
        historicalNormNote = `Legislación verificada para la fecha de los hechos (${infractionDate}): Ley 769 de 2002 con sus modificaciones vigentes a esa fecha (Ley 1383/2010, D.L. 019/2012, Ley 1843/2017, Ley 2161/2021 y Ley 2251/2022 según corresponda).`;
      }
    }

    const citationSpecsByType: Record<
      LegalDraftDocumentType,
      Array<{ type: 'exact'; norm: string; article: string } | { type: 'id'; id: string }>
    > = {
      derecho_peticion: [
        { type: 'id', id: 'ley_1755_2015_derecho_peticion_transito' },
        { type: 'exact', norm: '769', article: '135' },
        { type: 'exact', norm: '769', article: '136' },
        { type: 'exact', norm: '769', article: '159' },
        { type: 'exact', norm: '769', article: '161' },
        { type: 'exact', norm: '1843', article: '8' },
        { type: 'id', id: 'jurisprudencia_corte_c038_2020_fotomultas' },
      ],
      solicitud_informacion: [
        { type: 'id', id: 'ley_1755_2015_derecho_peticion_transito' },
        { type: 'exact', norm: '769', article: '135' },
        { type: 'exact', norm: '1843', article: '8' },
        { type: 'exact', norm: '1843', article: '10' },
        { type: 'exact', norm: '769', article: '125' },
      ],
      solicitud_audiencia: [
        { type: 'exact', norm: '769', article: '135' },
        { type: 'exact', norm: '769', article: '136' },
        { type: 'exact', norm: '769', article: '137' },
        { type: 'exact', norm: '769', article: '138' },
        { type: 'id', id: 'jurisprudencia_corte_c038_2020_fotomultas' },
        { type: 'id', id: 'jurisprudencia_corte_c321_2022_deberes_propietario' },
      ],
      recurso_administrativo: [
        { type: 'exact', norm: '769', article: '134' },
        { type: 'exact', norm: '769', article: '142' },
        { type: 'exact', norm: '769', article: '162' },
        { type: 'id', id: 'ley_1437_2011_cpaca_recursos_administrativos' },
        { type: 'id', id: 'jurisprudencia_corte_c980_2010_notificacion_fotomultas' },
      ],
    };

    const records = collectVerifiedRecords(citationSpecsByType[input.draftType]);
    const citations = records.map(toCitationReference);

    const missingFieldsToComplete: string[] = [];
    if (petitionerName.startsWith('[')) missingFieldsToComplete.push('Nombre completo del solicitante');
    missingFieldsToComplete.push('Número de documento de identidad (cédula de ciudadanía)');
    missingFieldsToComplete.push('Dirección física de notificación y teléfono de contacto');
    if (petitionerEmail.startsWith('[')) missingFieldsToComplete.push('Correo electrónico de notificación');
    if (!comparendoNumber) missingFieldsToComplete.push('Número exacto de orden de comparendo o resolución');
    if (!plate) missingFieldsToComplete.push('Placa exacta del vehículo');
    if (!infractionDate) missingFieldsToComplete.push('Fecha exacta de los hechos');

    const refComp = comparendoNumber || '[NÚMERO DE COMPARENDO / RESOLUCIÓN]';
    const refPlate = plate || '[PLACA DEL VEHÍCULO]';
    const refCode = infractionCode || '[CÓDIGO DE INFRACCIÓN]';
    const refDate = infractionDate || '[FECHA DE LOS HECHOS: AAAA-MM-DD]';
    const refNotif = notificationDate || '[FECHA DE NOTIFICACIÓN, SI APLICA]';

    let title = '';
    let subject = '';
    let bodyText = '';
    let filingChecklist: string[] = [];

    if (input.draftType === 'derecho_peticion') {
      title = `Borrador de Derecho de Petición — Comparendo ${refComp}`;
      subject = `Derecho de petición en interés particular (Art. 23 C.P. y Ley 1755 de 2015) — Comparendo ${refComp} / Placa ${refPlate}`;
      bodyText = [
        `${cityLabel}, ${todayIso}`,
        '',
        'Señores:',
        authorityTarget,
        'Oficina de Atención al Ciudadano / Dirección de Procesos Contravencionales',
        '',
        `ASUNTO: ${subject}`,
        '',
        'Respetados señores:',
        '',
        `Yo, ${petitionerName}, identificado(a) con cédula de ciudadanía No. [NÚMERO DE CÉDULA], obrando en nombre propio, de manera respetuosa presento DERECHO DE PETICIÓN en ejercicio del artículo 23 de la Constitución Política de Colombia y la Ley Estatutaria 1755 de 2015, con relación a la orden de comparendo No. ${refComp}, asociada al vehículo de placa ${refPlate}, código de infracción ${refCode}, con fecha de hechos ${refDate}.`,
        '',
        'I. HECHOS',
        `1. En el sistema SIMIT / notificación del organismo de tránsito figura la orden de comparendo No. ${refComp}, placa ${refPlate}, código ${refCode}, fecha de hechos ${refDate}${notificationDate ? `, con fecha de notificación reportada ${refNotif}` : ''}.`,
        factsSummary
          ? `2. Circunstancias relevantes informadas por el peticionario: ${factsSummary}`
          : '2. [Describa aquí de manera cronológica y objetiva los hechos ocurridos, si recibió o no notificación en su dirección RUNT, o las circunstancias que motivan la petición].',
        historicalNormNote ? `3. Marco temporal de los hechos: ${historicalNormNote}` : '',
        '',
        'II. FUNDAMENTOS DE DERECHO (NORMATIVA OFICIAL VERIFICADA)',
        '• Artículo 23 y Artículo 29 de la Constitución Política de Colombia (derecho de petición y debido proceso administrativo).',
        '• Ley Estatutaria 1755 de 2015, artículos 13, 14 (plazo de 15 días hábiles para petición general y 10 días hábiles para documentos e información) y 16.',
        '• Ley 769 de 2002 (Código Nacional de Tránsito Terrestre), artículos 135, 136, 159 (prescripción) y 161 (caducidad), junto con sus modificaciones vigentes.',
        modality === 'fotomulta_sast'
          ? '• Ley 1843 de 2017 (arts. 8 y 10 sobre validación, envío de notificación a la dirección RUNT, autorización y señalización SAST) y Sentencias C-980 de 2010, C-038 de 2020 y C-321 de 2022 de la Corte Constitucional.'
          : '• Ley 1383 de 2010 y Decreto Ley 019 de 2012 en lo pertinente al procedimiento contravencional.',
        '',
        'III. PETICIONES',
        specificRequest
          ? `1. ${specificRequest}`
          : '1. Se verifique integralmente la legalidad del procedimiento adelantado respecto del comparendo señalado y se informe de fondo el estado actual del expediente contravencional y/o de cobro coactivo.',
        '2. Se remita copia íntegra y legible de la orden de comparendo, pruebas documentales o fotográficas, constancias de notificación (guía de correo y aviso si aplica) y resoluciones expedidas dentro del proceso.',
        '3. En caso de verificarse conforme al expediente el cumplimiento de los presupuestos legales de caducidad (art. 161 Ley 769/2002), prescripción (art. 159 Ley 769/2002) o vicio sustancial de notificación, se proceda según corresponda en derecho y se actualice el registro ante SIMIT.',
        '',
        'IV. ANEXOS',
        '• Copia de documento de identidad del solicitante.',
        '• Copia de la orden de comparendo / pantallazo SIMIT / soportes probatorios [listar los anexos que adjunte].',
        '',
        'V. NOTIFICACIONES',
        `Correo electrónico: ${petitionerEmail}`,
        'Dirección física: [DIRECCIÓN FÍSICA COMPLETA]',
        'Teléfono: [TELÉFONO DE CONTACTO]',
        '',
        'Atentamente,',
        '',
        '_________________________________________',
        petitionerName,
        'C.C. [NÚMERO DE CÉDULA]',
      ]
        .filter((line) => line !== undefined)
        .join('\n');
      filingChecklist = [
        'Completa todos los campos entre corchetes ([...]) antes de radicar.',
        'Adjunta copia de tu cédula y las pruebas que respalden tu solicitud (pantallazo SIMIT, copia de comparendo, certificado RUNT de dirección).',
        'Radica el documento directamente a través de la ventanilla PQRSD oficial (.gov.co) o sede física del organismo de tránsito y guarda el número de radicado.',
        'Recuerda el término legal de respuesta: 15 días hábiles para petición general y 10 días hábiles para solicitud de documentos (art. 14 Ley 1755/2015).',
      ];
    } else if (input.draftType === 'solicitud_informacion') {
      title = `Borrador de Solicitud de Información y Documentos — Comparendo ${refComp}`;
      subject = `Petición de documentos e información (Art. 14 num. 1 Ley 1755 de 2015) — Comparendo ${refComp} / Placa ${refPlate}`;
      bodyText = [
        `${cityLabel}, ${todayIso}`,
        '',
        'Señores:',
        authorityTarget,
        'Oficina de Archivo / Procesos Contravencionales',
        '',
        `ASUNTO: ${subject}`,
        '',
        'Respetados señores:',
        '',
        `Yo, ${petitionerName}, identificado(a) con cédula de ciudadanía No. [NÚMERO DE CÉDULA], con fundamento en el artículo 23 de la Constitución Política y el artículo 14 numeral 1 de la Ley Estatutaria 1755 de 2015 (término especial de diez (10) días hábiles para peticiones de documentos e información), solicito respetuosamente se expida y remita a mi correo electrónico copia digital íntegra de los siguientes documentos relacionados con el comparendo No. ${refComp}, vehículo placa ${refPlate}, código ${refCode}, fecha ${refDate}:`,
        '',
        'DOCUMENTOS E INFORMACIÓN SOLICITADA:',
        '1. Copia íntegra de la orden de comparendo y del expediente contravencional completo.',
        '2. Soporte probatorio que origina la orden de comparendo (fotografías, video, informe del agente o tirilla de equipo técnico si aplica).',
        '3. Constancia de validación y guías de envío postal o notificación electrónica remitidas a la dirección registrada en el RUNT, así como constancia de publicación de aviso si se acudió a este mecanismo (art. 8 Ley 1843/2017 y art. 69 CPACA).',
        '4. En caso de detección electrónica (SAST): copia de la autorización vigente expedida por el Ministerio de Transporte / ANSV para el punto de detección, evidencia de señalización previa y certificado de calibración metrológica vigente para la fecha de los hechos (arts. 2 y 10 Ley 1843/2017).',
        '5. En caso de inmovilización: copia del acta de inventario vehicular y soporte de liquidación de grúa y patios (art. 125 Ley 769/2002).',
        '6. Copia de resoluciones sancionatorias y mandamiento de pago (con constancia de notificación) si el proceso se encuentra en cobro coactivo.',
        specificRequest ? `7. Solicitud adicional: ${specificRequest}` : '',
        '',
        'FUNDAMENTO LEGAL:',
        '• Art. 23 Constitución Política de Colombia.',
        '• Art. 14 numeral 1 Ley Estatutaria 1755 de 2015 (10 días hábiles para resolver peticiones de documentos e información).',
        '• Ley 769 de 2002 arts. 125, 135 y 137; Ley 1843 de 2017 arts. 8 y 10.',
        '',
        'NOTIFICACIONES Y ENVÍO DE COPIAS:',
        `Autorizo el envío de los documentos en formato digital al correo electrónico: ${petitionerEmail}`,
        'Dirección física: [DIRECCIÓN FÍSICA]',
        '',
        'Atentamente,',
        '',
        '_________________________________________',
        petitionerName,
        'C.C. [NÚMERO DE CÉDULA]',
      ]
        .filter(Boolean)
        .join('\n');
      filingChecklist = [
        'Completa tu identificación y correo electrónico antes de radicar.',
        'Conserva el radicado oficial: la entidad cuenta con 10 días hábiles para responder solicitudes de documentos e información (art. 14 num. 1 Ley 1755/2015).',
        'Ten en cuenta que pedir documentos no congela el plazo del art. 136 para solicitar audiencia pública si el comparendo es reciente.',
      ];
    } else if (input.draftType === 'solicitud_audiencia') {
      title = `Borrador de Solicitud de Audiencia Pública — Comparendo ${refComp}`;
      subject = `Solicitud de agendamiento de audiencia pública de descargos / impugnación (Arts. 135 y 136 Ley 769 de 2002) — Comparendo ${refComp}`;
      bodyText = [
        `${cityLabel}, ${todayIso}`,
        '',
        'Señores:',
        authorityTarget,
        'Inspección de Tránsito / Dirección de Procesos Contravencionales',
        '',
        `ASUNTO: ${subject}`,
        '',
        'Respetados señores:',
        '',
        `Yo, ${petitionerName}, identificado(a) con cédula de ciudadanía No. [NÚMERO DE CÉDULA], manifiesto expresamente que NO ACEPTO la comisión de la presunta infracción contenida en la orden de comparendo No. ${refComp}, asociada al vehículo de placa ${refPlate}, código ${refCode}, fecha de hechos ${refDate}${notificationDate ? ` (notificada el ${refNotif})` : ''}, y en ejercicio de mi derecho al debido proceso (art. 29 C.P.) y los artículos 135, 136 y 138 de la Ley 769 de 2002, solicito formalmente se fije fecha y hora para AUDIENCIA PÚBLICA DE DESCARGOS (presencial o virtual según disponibilidad oficial).`,
        '',
        'I. SOLICITUD PRINCIPAL',
        '1. Programar audiencia pública contravencional dentro de los términos legales, notificándome oportunamente la fecha, hora y enlace o lugar de comparecencia.',
        '2. Garantizar el acceso previo al expediente contravencional completo y a la totalidad de pruebas recaudadas por la autoridad para ejercer adecuadamente el derecho de contradicción.',
        '',
        'II. RESUMEN PRELIMINAR DE DESCARGOS Y PRUEBAS A APORTAR',
        factsSummary
          ? `• Manifestación preliminar: ${factsSummary}`
          : '• [Indique brevemente por qué rechaza la infracción; por ejemplo, controversia sobre los hechos, señalización, identificación del conductor o procedimiento en sitio].',
        specificRequest
          ? `• Pruebas o solicitudes probatorias: ${specificRequest}`
          : '• Pruebas que solicito decretar y tener en cuenta en audiencia: [enumerar fotografías, videos, certificados RUNT, documentos, testimonios o soportes técnicos].',
        historicalNormNote ? `• Referencia normativa por fecha de los hechos: ${historicalNormNote}` : '',
        '',
        'III. FUNDAMENTOS NORMATIVOS VERIFICADOS',
        '• Art. 29 Constitución Política (debido proceso, presunción de inocencia y defensa).',
        '• Arts. 135, 136, 137 y 138 de la Ley 769 de 2002 (procedimiento ante comisión de contravención y audiencia pública).',
        modality === 'fotomulta_sast'
          ? '• Ley 1843 de 2017 y Sentencias C-038 de 2020 y C-321 de 2022 de la Corte Constitucional.'
          : '',
        '',
        'IV. DATOS DE NOTIFICACIÓN',
        `Correo electrónico: ${petitionerEmail}`,
        'Teléfono: [TELÉFONO DE CONTACTO]',
        'Dirección física: [DIRECCIÓN FÍSICA]',
        '',
        'Atentamente,',
        '',
        '_________________________________________',
        petitionerName,
        'C.C. [NÚMERO DE CÉDULA]',
      ]
        .filter(Boolean)
        .join('\n');
      filingChecklist = [
        'Verifica que estés dentro del plazo legal: 5 días hábiles (comparendo presencial) u 11 días hábiles desde la notificación (fotomulta).',
        'Muchos organismos de tránsito exigen agendar la cita directamente en su plataforma oficial (.gov.co) además de radicar el escrito.',
        'Asiste puntualmente a la audiencia (o conéctate si es virtual) con tus pruebas organizadas; la inasistencia injustificada permite continuar el proceso conforme al art. 136 Ley 769/2002.',
      ];
    } else {
      const recursoKind = input.recursoKind ?? 'reposicion_y_apelacion';
      const recursoLabel =
        recursoKind === 'revocatoria_directa'
          ? 'SOLICITUD DE REVOCATORIA DIRECTA (Art. 93 CPACA)'
          : recursoKind === 'reposicion'
            ? 'RECURSO DE REPOSICIÓN (Art. 142 Ley 769/2002 y Art. 74 CPACA)'
            : 'RECURSO DE REPOSICIÓN Y EN SUBSIDIO DE APELACIÓN (Art. 142 Ley 769/2002 y Arts. 74–77 CPACA)';

      title = `Borrador de Recurso Administrativo (${recursoLabel.split('(')[0].trim()}) — Comparendo ${refComp}`;
      subject = `${recursoLabel} — Resolución No. [NÚMERO DE RESOLUCIÓN] / Comparendo ${refComp} / Placa ${refPlate}`;
      bodyText = [
        `${cityLabel}, ${todayIso}`,
        '',
        'Señores:',
        authorityTarget,
        'Inspección de Tránsito / Despacho que profirió el acto administrativo',
        '',
        `ASUNTO: ${subject}`,
        '',
        'Respetados señores:',
        '',
        `Yo, ${petitionerName}, identificado(a) con cédula de ciudadanía No. [NÚMERO DE CÉDULA], actuando en nombre propio dentro de la actuación administrativa correspondiente a la orden de comparendo No. ${refComp} (placa ${refPlate}, código ${refCode}, fecha de hechos ${refDate}), con fundamento en el artículo 29 de la Constitución Política, los artículos 134, 142 y 162 de la Ley 769 de 2002 y los artículos 74, 76, 77 y 93 de la Ley 1437 de 2011 (CPACA), interpongo de manera oportuna ${recursoLabel} contra la Resolución No. [NÚMERO Y FECHA DE LA RESOLUCIÓN], notificada el [FECHA DE NOTIFICACIÓN DEL ACTO].`,
        '',
        'NOTA DE PROCEDENCIA LEGAL A VERIFICAR ANTES DE RADICAR:',
        '• En audiencias contravencionales de tránsito (art. 142 Ley 769/2002), los recursos de reposición y apelación deben interponerse y sustentarse oralmente en la misma audiencia en que se profiere el fallo. En procesos de única instancia (multa hasta 20 SMLDV conforme al art. 134 Ley 769/2002) solo procede recurso de reposición.',
        '• Contra actos administrativos escritos notificados fuera de audiencia (ej. resoluciones sobre prescripción o cobro administrativo regidos por el CPACA), el plazo es de diez (10) días hábiles siguientes a la notificación (art. 76 CPACA).',
        '',
        'I. MOTIVOS CONCRETOS DE INCONFORMIDAD',
        factsSummary
          ? `1. ${factsSummary}`
          : '1. [Exponer con precisión los errores fácticos, probatorios o procedimentales del acto recurrido, citando las piezas del expediente].',
        '2. En virtud del debido proceso (art. 29 C.P.) y la remisión normativa del art. 162 de la Ley 769 de 2002, la decisión sancionatoria debe encontrarse plenamente soportada en pruebas válidamente practicadas y en el estricto cumplimiento de los términos legales.',
        historicalNormNote ? `3. Marco temporal aplicable: ${historicalNormNote}` : '',
        '',
        'II. PETICIÓN',
        specificRequest
          ? `1. ${specificRequest}`
          : recursoKind === 'revocatoria_directa'
            ? '1. Se decrete la revocatoria directa del acto administrativo mencionado por concurrir causal legal manifiesta conforme al artículo 93 del CPACA.'
            : '1. Se revoque o modifique la resolución recurrida mediante el recurso de reposición; y, en caso de mantenerse incólume y proceder legalmente la segunda instancia conforme a los arts. 134 y 142 de la Ley 769 de 2002 (o art. 74 CPACA), se conceda en subsidio el recurso de apelación ante el superior funcional.',
        '',
        'III. PRUEBAS Y ANEXOS',
        '• Copia de la resolución recurrida y constancia de notificación.',
        '• Soportes documentales y probatorios [detallar anexos].',
        '',
        'IV. NOTIFICACIONES',
        `Correo electrónico: ${petitionerEmail}`,
        'Dirección física: [DIRECCIÓN FÍSICA]',
        '',
        'Atentamente,',
        '',
        '_________________________________________',
        petitionerName,
        'C.C. [NÚMERO DE CÉDULA]',
      ]
        .filter(Boolean)
        .join('\n');
      filingChecklist = [
        'Verifica si el fallo fue dictado en audiencia pública (art. 142 Ley 769/2002 exige interposición y sustentación en la misma audiencia) o mediante acto escrito notificado (10 días hábiles del art. 76 CPACA).',
        'Comprueba la cuantía en SMLDV (art. 134 Ley 769/2002) para confirmar si procede apelación o únicamente reposición.',
        'Por el impacto jurídico de un recurso administrativo, considera revisión previa por un abogado especializado en derecho de tránsito.',
      ];
    }

    const draftId = `draft_${input.draftType}_${crypto.randomBytes(4).toString('hex')}`;
    const verifiedDateOnly = status.lastVerifiedAt.slice(0, 10);

    const formattedReply = [
      `BORRADOR GENERADO (NO RADICADO ANTE AUTORIDADES)`,
      title,
      '',
      bodyText,
      '',
      'Campos que debes revisar y completar antes de radicar:',
      ...missingFieldsToComplete.map((f) => `• ${f}`),
      '',
      'Lista de verificación antes de presentar:',
      ...filingChecklist.map((c) => `• ${c}`),
      '',
      `Base jurídica oficial verificada (${verifiedDateOnly}): ${citations
        .slice(0, 5)
        .map((c) => `${c.normCitation} (Art. ${c.articleNumber})`)
        .join('; ')}.`,
      NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
    ].join('\n');

    return {
      draftId,
      draftType: input.draftType,
      title,
      subject,
      authorityTarget,
      city: resolvedCity,
      plate,
      comparendoNumber,
      infractionCode,
      infractionDate,
      bodyText,
      formattedReply,
      missingFieldsToComplete,
      filingChecklist,
      citations,
      submissionStatus: 'draft_only_not_submitted',
      requiresExplicitUserSubmission: true,
      historicalNormNote,
      lastVerifiedAt: status.lastVerifiedAt,
      disclaimer: NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
    };
  }

  /**
   * Deterministic text parser for comparendo details (used when user pastes text
   * or as a resilient fallback if live Gemini vision is unavailable).
   */
  public parseComparendoFromText(rawText: string): ExtractedComparendoData {
    const text = rawText.trim();
    const norm = normalizeSpanishText(text);

    const comparendoMatch =
      text.match(/(?:comparendo|orden|no\.?|n[úu]mero|nro\.?)\s*[:#-]?\s*([0-9]{6,22})/i) ??
      text.match(/\b(\d{10,20})\b/);
    const plateMatch =
      text.match(/(?:placa)\s*[:#-]?\s*([A-Z]{3}\s?-?\s?\d{2}[A-Z0-9])/i) ??
      text.match(/\b([A-Z]{3}\d{2}[A-Z0-9])\b/);
    const codeMatch =
      text.match(/(?:c[óo]digo|infracci[óo]n)\s*[:#-]?\s*([A-I]\.?\d{2})\b/i) ??
      text.match(/\b([A-I]\.\d{2}|[CDEFGHI]\d{2})\b/i);

    const parseDateStr = (m: RegExpMatchArray | null): string | null => {
      if (!m) return null;
      const raw = m[1];
      if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
      const dmy = raw.match(/^(\d{2})[/-](\d{2})[/-](\d{4})$/);
      if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
      return null;
    };

    const factDateMatch =
      text.match(/(?:fecha(?:\s+de\s+(?:los\s+)?hechos|\s+infracci[óo]n|\s+comparendo)?)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i) ??
      text.match(/\b(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})\b/);
    const notifDateMatch = text.match(
      /(?:notificaci[óo]n|notificado)\s*[:#-]?\s*(\d{4}-\d{2}-\d{2}|\d{2}[/-]\d{2}[/-]\d{4})/i
    );
    const timeMatch = text.match(/(?:hora)\s*[:#-]?\s*(\d{1,2}:\d{2}(?:\s?[ap]\.?m\.?)?)/i);

    const authMatch = text.match(
      /(?:autoridad|organismo|secretar[íi]a\s+de\s+(?:movilidad|tr[áa]nsito)[^\n,;.]*|inspecci[óo]n\s+de\s+tr[áa]nsito[^\n,;.]*|datt[^\n,;.]*|polic[íi]a\s+de\s+tr[áa]nsito[^\n,;.]*)/i
    );
    const locMatch = text.match(/(?:lugar|direcci[óo]n|ubicaci[óo]n|v[íi]a)\s*[:#-]?\s*([^\n;]{4,100})/i);
    const amountMatch = text.match(/(?:valor|multa|total|monto)\s*[:#-]?\s*\$?\s*([0-9]{1,3}(?:[.,][0-9]{3})+|[0-9]{5,8})/i);

    const detectedCity = detectCityFromQuery(text).city;
    const isFotomulta = /\b(fotomulta|fotodeteccion|sast|camara|medios tecnologicos|deteccion electronica|salvavidas)\b/.test(norm);
    const isPresencial = /\b(agente|patrullero|en via|presencial|puesto de control|reten|firma del infractor)\b/.test(norm);

    const rawCode = codeMatch ? codeMatch[1].toUpperCase().replace(/^([A-I])(\d{2})$/, '$1.$2') : null;
    const cleanPlate = plateMatch ? plateMatch[1].toUpperCase().replace(/[^A-Z0-9]/g, '') : null;
    const parsedAmount = amountMatch
      ? parseInt(amountMatch[1].replace(/[.,]/g, ''), 10)
      : null;

    const extractedCount = [comparendoMatch, cleanPlate, rawCode, factDateMatch, authMatch].filter(Boolean).length;

    return {
      comparendoNumber: comparendoMatch ? comparendoMatch[1] : null,
      infractionDate: parseDateStr(factDateMatch),
      infractionTime: timeMatch ? timeMatch[1].trim() : null,
      notificationDate: parseDateStr(notifDateMatch),
      authorityName: authMatch ? authMatch[0].trim().slice(0, 120) : null,
      city: detectedCity ?? null,
      infractionCode: rawCode,
      infractionDescription: null,
      plate: cleanPlate,
      modality: isFotomulta ? 'fotomulta_sast' : isPresencial ? 'presencial' : 'no_determinada',
      location: locMatch ? locMatch[1].trim().slice(0, 120) : null,
      amountCop: parsedAmount && Number.isFinite(parsedAmount) && parsedAmount > 0 ? parsedAmount : null,
      vehicleClass: /\bmotocicleta|\bmoto\b/.test(norm)
        ? 'Motocicleta'
        : /\bautomovil|\bcarro|\bcamioneta\b/.test(norm)
          ? 'Automóvil / Camioneta'
          : null,
      agentOrCameraId: null,
      additionalDetails: [],
      extractionConfidence: extractedCount >= 4 ? 'high' : extractedCount >= 2 ? 'medium' : 'low',
      extractionMethod: 'text_parser',
    };
  }

  /**
   * Uses server-side @google/genai Interactions API (`gemini-helium`, `store: false`, structured JSON schema)
   * to extract structured comparendo fields from an image or PDF document.
   */
  private async extractComparendoWithGemini(params: {
    base64Data: string;
    mimeType: string;
    userNotes?: string;
  }): Promise<ExtractedComparendoData | null> {
    const ai = this.getGeminiClient();
    if (!ai || process.env.TROPPI_DISABLE_LIVE_LLM === '1') return null;

    const contentBlock =
      params.mimeType === 'application/pdf'
        ? { type: 'document' as const, mime_type: 'application/pdf', data: params.base64Data }
        : { type: 'image' as const, mime_type: params.mimeType, data: params.base64Data };

    const promptText = [
      'Analiza con precisión técnica esta imagen o documento de un comparendo o fotomulta de tránsito de Colombia.',
      'REGLAS ESTRICTAS:',
      '1. Extrae ÚNICAMENTE lo que sea visible y legible en el documento adjunto. Si un dato NO aparece o es ilegible, devuelve null (NUNCA inventes datos).',
      '2. Normaliza fechas al formato YYYY-MM-DD cuando sean legibles.',
      '3. Normaliza códigos de infracción de la Ley 769 de 2002 (por ejemplo C.02, C.14, C.29, C.35, D.02, F, etc.).',
      '4. Determina si la modalidad es "fotomulta_sast" (detección electrónica/cámara/SAST), "presencial" (impuesto en vía por agente) o "no_determinada".',
      params.userNotes ? `Notas adicionales del usuario: ${params.userNotes.slice(0, 400)}` : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      const interaction = (await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          contentBlock,
          { type: 'text', text: promptText },
        ],
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              comparendoNumber: { type: 'string' },
              infractionDate: { type: 'string' },
              infractionTime: { type: 'string' },
              notificationDate: { type: 'string' },
              authorityName: { type: 'string' },
              city: { type: 'string' },
              infractionCode: { type: 'string' },
              infractionDescription: { type: 'string' },
              plate: { type: 'string' },
              modality: { type: 'string', enum: ['presencial', 'fotomulta_sast', 'no_determinada'] },
              location: { type: 'string' },
              amountCop: { type: 'number' },
              vehicleClass: { type: 'string' },
              agentOrCameraId: { type: 'string' },
              additionalDetails: { type: 'array', items: { type: 'string' } },
              extractionConfidence: { type: 'string', enum: ['high', 'medium', 'low'] },
            },
            required: ['modality', 'extractionConfidence'],
          },
        },
      })) as { output_text?: string; outputs?: Array<{ type?: string; text?: string }> };

      const rawJson =
        interaction.output_text?.trim() ||
        interaction.outputs
          ?.filter((o) => o.type === 'text' && typeof o.text === 'string')
          .map((o) => o.text)
          .join('')
          .trim() ||
        '';

      if (!rawJson) return null;
      const parsed = JSON.parse(rawJson) as Record<string, unknown>;
      const cleanNullStr = (v: unknown, max = 140): string | null =>
        typeof v === 'string' && v.trim() && v.trim().toLowerCase() !== 'null'
          ? v.trim().slice(0, max)
          : null;
      const cleanIso = (v: unknown): string | null => {
        const s = cleanNullStr(v, 16);
        return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
      };
      const rawPlate = cleanNullStr(parsed.plate, 12);
      const normPlate = rawPlate ? rawPlate.toUpperCase().replace(/[^A-Z0-9]/g, '') : null;
      const rawCode = cleanNullStr(parsed.infractionCode, 16);
      const normCode = rawCode ? rawCode.toUpperCase().replace(/^([A-I])(\d{2})$/, '$1.$2') : null;

      return {
        comparendoNumber: cleanNullStr(parsed.comparendoNumber, 64),
        infractionDate: cleanIso(parsed.infractionDate),
        infractionTime: cleanNullStr(parsed.infractionTime, 24),
        notificationDate: cleanIso(parsed.notificationDate),
        authorityName: cleanNullStr(parsed.authorityName, 140),
        city: cleanNullStr(parsed.city, 48),
        infractionCode: normCode,
        infractionDescription: cleanNullStr(parsed.infractionDescription, 300),
        plate: normPlate && /^[A-Z]{3}[0-9]{2}[A-Z0-9]?$/.test(normPlate) ? normPlate : normPlate,
        modality:
          parsed.modality === 'presencial' || parsed.modality === 'fotomulta_sast'
            ? parsed.modality
            : 'no_determinada',
        location: cleanNullStr(parsed.location, 140),
        amountCop:
          typeof parsed.amountCop === 'number' && Number.isFinite(parsed.amountCop) && parsed.amountCop > 0
            ? Math.round(parsed.amountCop)
            : null,
        vehicleClass: cleanNullStr(parsed.vehicleClass, 48),
        agentOrCameraId: cleanNullStr(parsed.agentOrCameraId, 64),
        additionalDetails: Array.isArray(parsed.additionalDetails)
          ? parsed.additionalDetails
              .filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
              .slice(0, 6)
              .map((x) => x.trim().slice(0, 140))
          : [],
        extractionConfidence:
          parsed.extractionConfidence === 'high' || parsed.extractionConfidence === 'medium'
            ? parsed.extractionConfidence
            : 'low',
        extractionMethod: 'gemini_multimodal',
      };
    } catch {
      return null;
    }
  }

  /**
   * Analyzes an attached photo/PDF (or transcribed text) of a Colombian traffic comparendo,
   * checks the legislation applicable ON THE DATE OF THE FACTS exclusively via TroppiLegalIntelligenceService,
   * computes applicable legal deadlines, and explains neutral legal alternatives without guaranteeing results.
   */
  public async analyzeComparendo(params: {
    base64Data?: string;
    mimeType?: string;
    fileName?: string;
    documentText?: string;
    userNotes?: string;
    vehicleContext?: LegalVehicleContextSnapshot | null;
  }): Promise<ComparendoAnalysisResult> {
    troppiLegalIntelligenceService.ensureInitialized();
    const kbStatus = troppiLegalIntelligenceService.getKnowledgeBaseStatus();

    let extracted: ExtractedComparendoData | null = null;
    let usedGeminiVision = false;

    if (params.base64Data && params.mimeType) {
      if (!isAllowedAttachmentMime(params.mimeType)) {
        throw new Error('Formato de archivo no permitido. Usa imagen JPG, PNG, WebP o PDF.');
      }
      const cleanBase64 = params.base64Data.replace(/^data:[^;]+;base64,/, '').trim();
      const decoded = Buffer.from(cleanBase64, 'base64');
      if (decoded.length === 0 || decoded.length > MAX_ATTACHMENT_BYTES) {
        throw new Error('El archivo adjunto debe pesar entre 1 byte y 8 MB.');
      }
      if (!verifyAttachmentMagicBytes(decoded, params.mimeType)) {
        throw new Error('El contenido binario del archivo no coincide con un formato JPG, PNG, WebP o PDF válido.');
      }

      extracted = await this.extractComparendoWithGemini({
        base64Data: cleanBase64,
        mimeType: params.mimeType,
        userNotes: params.userNotes,
      });
      if (extracted) {
        usedGeminiVision = true;
      }
    }

    if (!extracted) {
      const fallbackText = [params.documentText || '', params.userNotes || '', params.fileName || '']
        .filter(Boolean)
        .join('\n');
      extracted = this.parseComparendoFromText(fallbackText);
      if (params.base64Data && !usedGeminiVision) {
        extracted.additionalDetails.push(
          'La lectura visual automática de imágenes/PDF requiere conexión activa con el motor de visión en el servidor; si algún campo quedó vacío, indícalo en el chat para completar el análisis jurídico.'
        );
      }
    }

    // Fill plate/city cautiously only as contextual reference if missing, NEVER fabricating comparendo number or code
    const resolvedCity =
      detectCityFromQuery(
        `${extracted.city || ''} ${extracted.authorityName || ''} ${extracted.location || ''}`,
        params.vehicleContext?.city
      ).city ?? 'Nacional';

    // Build a targeted historical-date legal query directly against TroppiLegalIntelligenceService
    const factDatePhrase = extracted.infractionDate ? `ocurrido el ${extracted.infractionDate}` : '';
    const modalityPhrase =
      extracted.modality === 'fotomulta_sast'
        ? 'fotomulta fotodetección SAST Ley 1843 notificación C-038'
        : 'comparendo de tránsito art 135 art 136 procedimiento';
    const ragQuery = [
      extracted.infractionCode ? `código ${extracted.infractionCode} artículo 131 Ley 769` : 'artículo 131 artículo 135 artículo 136 Ley 769',
      extracted.infractionDescription || '',
      modalityPhrase,
      factDatePhrase,
      resolvedCity !== 'Nacional' ? resolvedCity : '',
    ]
      .filter(Boolean)
      .join(' ');

    const legalAnswer = await troppiLegalIntelligenceService.answerLegalQuestion({
      question: ragQuery,
      city: resolvedCity !== 'Nacional' ? resolvedCity : null,
      vehicleContext: params.vehicleContext,
      preferGemini: false, // Deterministic grounded citations directly from verified KB
    });

    // Ensure core procedural articles for the detected modality are always cited
    const extraCoreRecords = collectVerifiedRecords([
      { type: 'exact', norm: '769', article: '131' },
      { type: 'exact', norm: '769', article: '135' },
      { type: 'exact', norm: '769', article: '136' },
      { type: 'exact', norm: '769', article: '159' },
      { type: 'exact', norm: '769', article: '161' },
      ...(extracted.modality === 'fotomulta_sast'
        ? [
            { type: 'exact' as const, norm: '1843', article: '8' },
            { type: 'id' as const, id: 'jurisprudencia_corte_c038_2020_fotomultas' },
            { type: 'id' as const, id: 'jurisprudencia_corte_c321_2022_deberes_propietario' },
          ]
        : []),
    ]);

    const mergedCitationsMap = new Map<string, LegalCitationReference>();
    for (const c of legalAnswer.citations) {
      mergedCitationsMap.set(c.recordId, c);
    }
    for (const r of extraCoreRecords) {
      if (!mergedCitationsMap.has(r.id)) {
        mergedCitationsMap.set(r.id, toCitationReference(r));
      }
    }
    const mergedCitations = Array.from(mergedCitationsMap.values()).slice(0, 8);

    // Evaluate legislation on the exact date of facts
    let historicalNote = legalAnswer.structured.historicalValidityNote;
    if (extracted.infractionDate) {
      const yr = parseInt(extracted.infractionDate.slice(0, 4), 10);
      if (yr < 2010) {
        historicalNote = `Hechos del ${extracted.infractionDate}: aplica el texto de la Ley 769 de 2002 vigente antes de la reforma de la Ley 1383 de 2010.`;
      } else if (yr < 2017) {
        historicalNote = `Hechos del ${extracted.infractionDate}: aplica la Ley 769 de 2002 modificada por la Ley 1383 de 2010 y el Decreto Ley 019 de 2012 (anterior a la Ley 1843 de 2017 sobre SAST). Verifica eventual prescripción (art. 159) o caducidad (art. 161).`;
      } else if (yr < 2020 && extracted.modality === 'fotomulta_sast') {
        historicalNote = `Hechos del ${extracted.infractionDate}: aplica la Ley 769 de 2002 y la Ley 1843 de 2017 (vigente desde el 14 de julio de 2017); además aplica el precedente constitucional de las Sentencias C-980/2010 y C-038/2020.`;
      } else {
        historicalNote = `Hechos del ${extracted.infractionDate}: aplica la Ley 769 de 2002 con sus reformas vigentes a la fecha de los hechos (Ley 1383/2010, D.L. 019/2012, Ley 1843/2017, Ley 2161/2021 y Ley 2251/2022 según corresponda).`;
      }
    }

    const deadlines = computeTrafficLegalDeadlines({
      modality: extracted.modality,
      infractionDate: extracted.infractionDate,
      notificationDate: extracted.notificationDate,
    });

    const proceduralChecklist: ComparendoAnalysisResult['proceduralChecklist'] = [
      {
        item: 'Identificación del número de comparendo, fecha y placa',
        legalBasis: 'Art. 135 Ley 769 de 2002',
        status:
          extracted.comparendoNumber && extracted.infractionDate && extracted.plate
            ? 'verificable_en_documento'
            : 'no_consta_en_adjunto',
        note:
          extracted.comparendoNumber && extracted.infractionDate && extracted.plate
            ? `Constan en el adjunto: comparendo ${extracted.comparendoNumber}, fecha ${extracted.infractionDate}, placa ${extracted.plate}.`
            : 'Uno o más datos básicos (número, fecha o placa) no fueron legibles en el adjunto; confírmalos en el comparendo físico o en SIMIT.',
      },
      {
        item: 'Tipificación del código de infracción',
        legalBasis: 'Art. 131 Ley 769 de 2002',
        status: extracted.infractionCode ? 'verificable_en_documento' : 'no_consta_en_adjunto',
        note: extracted.infractionCode
          ? `Código identificado: ${extracted.infractionCode}${extracted.infractionDescription ? ` (${extracted.infractionDescription})` : ''}. Verifica que la conducta descrita coincida exactamente con el tipo legal del art. 131.`
          : 'No se identificó el código alfanumérico de infracción (ej. C.02, C.14, C.29, C.35, D.02) en el adjunto.',
      },
      {
        item: 'Competencia de la autoridad de tránsito',
        legalBasis: 'Arts. 3, 6 y 7 Ley 769 de 2002',
        status: extracted.authorityName ? 'verificable_en_documento' : 'requiere_verificacion_externa',
        note: extracted.authorityName
          ? `Autoridad registrada: ${extracted.authorityName}. Verifica que corresponda a la jurisdicción del lugar de los hechos.`
          : 'Confirma qué organismo de tránsito expidió el comparendo y su competencia territorial.',
      },
      ...(extracted.modality === 'fotomulta_sast'
        ? [
            {
              item: 'Notificación oportuna (10 + 3 días hábiles), autorización SAST y calibración',
              legalBasis: 'Arts. 2, 8 y 10 Ley 1843 de 2017; Sentencias C-980/2010 y C-038/2020',
              status: 'requiere_verificacion_externa' as const,
              note: 'Estos requisitos no se prueban solo con la carátula del comparendo: conviene solicitar copia de la guía de envío a la dirección RUNT, constancia de validación, autorización MinTransporte/ANSV y calibración del equipo.',
            },
          ]
        : [
            {
              item: 'Entrega de copia en sitio y oportunidad de descargos',
              legalBasis: 'Arts. 135 y 136 Ley 769 de 2002',
              status: 'requiere_verificacion_externa' as const,
              note: 'Verifica si el comparendo fue impuesto en vía pública con identificación del agente y entrega de copia o firma de testigo.',
            },
          ]),
    ];

    const legalAlternatives: LegalAlternativeOption[] = [
      {
        id: 'alt_descuento',
        title: 'Evaluar acogimiento a descuento (50% o 25%) con curso pedagógico',
        applicability: 'Si aceptas la infracción y estás dentro de los términos hábiles del art. 136.',
        legalBasis: 'Art. 136 Ley 769 de 2002',
        considerations: 'Reduce el valor de la multa pero implica aceptación y renuncia a impugnar.',
      },
      {
        id: 'alt_solicitud_info',
        title: 'Solicitar copia del expediente y soportes oficiales',
        applicability: 'Recomendable antes o en paralelo a cualquier decisión cuando falten pruebas, guías de envío o certificados técnicos.',
        legalBasis: 'Art. 14 num. 1 Ley 1755 de 2015 (10 días hábiles)',
        considerations: 'Permite revisar objetivamente si el expediente cumple los requisitos legales sin presumir automáticamente su ilegalidad.',
        suggestedDraftType: 'solicitud_informacion',
      },
      {
        id: 'alt_audiencia',
        title: 'Solicitar audiencia pública de descargos / impugnación',
        applicability: 'Si rechazas la infracción y estás dentro de los 5 días hábiles (presencial) u 11 días hábiles desde la notificación (fotomulta).',
        legalBasis: 'Arts. 135, 136 y 138 Ley 769 de 2002',
        considerations: 'La decisión final corresponde al inspector de tránsito según las pruebas aportadas; Troppi no garantiza resultado favorable.',
        suggestedDraftType: 'solicitud_audiencia',
      },
      {
        id: 'alt_peticion_o_recurso',
        title: 'Evaluar derecho de petición (notificación / caducidad / prescripción) o recurso administrativo',
        applicability: 'Si ya venció el término de audiencia, existen dudas de notificación RUNT, ya hay resolución sancionatoria o han pasado más de 1/3 años.',
        legalBasis: 'Ley 1755/2015, Arts. 142, 159 y 161 Ley 769/2002, Arts. 74–77 y 93 CPACA',
        considerations: 'Para casos complejos o con resolución en firme, se recomienda asesoría de un abogado especializado en tránsito.',
        suggestedDraftType: 'derecho_peticion',
      },
    ];

    const modalityLabel =
      extracted.modality === 'fotomulta_sast'
        ? 'Fotomulta / Detección electrónica (SAST)'
        : extracted.modality === 'presencial'
          ? 'Comparendo presencial en vía'
          : 'No determinada con certeza en el adjunto';

    const formattedReply = [
      'ANÁLISIS ORIENTATIVO DE COMPARENDO ADJUNTO',
      '',
      '1. Datos identificados en el documento',
      `• Número de comparendo: ${extracted.comparendoNumber ?? 'No legible / no consta en el adjunto'}`,
      `• Fecha de los hechos: ${extracted.infractionDate ?? 'No legible / por verificar'}${extracted.infractionTime ? ` (${extracted.infractionTime})` : ''}`,
      `• Fecha de notificación: ${extracted.notificationDate ?? 'No consta en el adjunto'}`,
      `• Autoridad de tránsito: ${extracted.authorityName ?? 'Por verificar en el documento original'}`,
      `• Ciudad / jurisdicción: ${resolvedCity}`,
      `• Código de infracción: ${extracted.infractionCode ?? 'No identificado'}`,
      `• Descripción: ${extracted.infractionDescription ?? 'Verificar redacción exacta en el comparendo / art. 131 Ley 769'}`,
      `• Placa: ${extracted.plate ?? 'No legible / por verificar'}`,
      `• Modalidad: ${modalityLabel}`,
      extracted.location ? `• Lugar: ${extracted.location}` : '',
      extracted.amountCop ? `• Valor registrado: $${extracted.amountCop.toLocaleString('es-CO')} COP` : '',
      ...(extracted.additionalDetails.length > 0
        ? extracted.additionalDetails.map((d) => `• Nota: ${d}`)
        : []),
      '',
      '2. Legislación aplicable a la fecha de los hechos',
      historicalNote ??
        'Se aplica la Ley 769 de 2002 (Código Nacional de Tránsito) y sus reformas vigentes para la fecha exacta de los hechos.',
      ...mergedCitations
        .slice(0, 5)
        .map((c) => `• ${c.normCitation} — Art. ${c.articleNumber} (${c.officialSourceUrl})`),
      '',
      '3. Puntos procedimentales a revisar',
      ...proceduralChecklist.map((p) => `• ${p.item} [${p.legalBasis}]: ${p.note}`),
      '',
      '4. Plazos legales estimados',
      ...deadlines
        .slice(0, 5)
        .map((d) => `• ${d.label}${d.deadlineDate ? ` (ref. ${d.deadlineDate})` : ''}: ${d.detail}`),
      '',
      '5. Posibles alternativas legales (sin garantizar resultado)',
      ...legalAlternatives.map((a) => `• ${a.title}: ${a.applicability} (${a.legalBasis}). ${a.considerations}`),
      '',
      `Última verificación base jurídica: ${kbStatus.lastVerifiedAt.slice(0, 10)}.`,
      NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
    ]
      .filter(Boolean)
      .join('\n');

    return {
      analysisId: `cmp_${crypto.randomBytes(4).toString('hex')}`,
      extracted,
      applicableLegislationOnFactDate: {
        factDateEvaluated: extracted.infractionDate,
        summary:
          historicalNote ??
          'Marco legal verificado conforme a la Ley 769 de 2002 y normativa complementaria vigente.',
        historicalValidityNote: historicalNote,
        citations: mergedCitations,
      },
      proceduralChecklist,
      deadlines,
      legalAlternatives,
      formattedReply,
      submissionStatus: 'orientation_only_not_submitted',
      usedGeminiVision,
      lastVerifiedAt: kbStatus.lastVerifiedAt,
      disclaimer: NO_GUARANTEE_PROCEDURAL_DISCLAIMER,
      zeroPaidApiCallsMade: true,
    };
  }
}

export const troppiTrafficRightsService = new TroppiTrafficRightsService();
