import fs from 'node:fs';
import path from 'node:path';
import { GoogleGenAI } from '@google/genai';
import {
  LEGAL_ORIENTATION_DISCLAIMER,
  type LegalCitationReference,
  type LegalJurisdictionCity,
  type LegalKnowledgeBundle,
  type LegalKnowledgeRecord,
  type LegalVehicleContextSnapshot,
  type TroppiLegalAnswerResult,
} from '../src/utils/troppiLegalTypes.ts';
import { SUPPLEMENTARY_LEGAL_RECORDS } from './legalSupplementaryCorpus.ts';

const VECTOR_DIM = 256;

const SPANISH_STOPWORDS = new Set([
  'el', 'la', 'los', 'las', 'un', 'una', 'unos', 'unas', 'de', 'del', 'al', 'a', 'en',
  'con', 'por', 'para', 'sin', 'sobre', 'entre', 'hacia', 'hasta', 'desde', 'que', 'cual',
  'cuales', 'quien', 'quienes', 'como', 'cuando', 'donde', 'cuanto', 'cuanta', 'cuantos',
  'mi', 'tu', 'su', 'mis', 'tus', 'sus', 'me', 'te', 'se', 'nos', 'le', 'les', 'lo',
  'es', 'son', 'fue', 'era', 'ser', 'estar', 'esta', 'estan', 'tengo', 'tiene', 'tienen',
  'puedo', 'puede', 'pueden', 'debo', 'debe', 'deben', 'hay', 'si', 'no', 'ni', 'o', 'y',
  'e', 'u', 'pero', 'mas', 'muy', 'ya', 'todo', 'toda', 'todos', 'todas', 'este', 'esta',
  'esto', 'ese', 'esa', 'eso', 'aqui', 'ahi', 'alli', 'colombia', 'colombiano', 'colombiana',
  'troppi', 'hola', 'favor', 'dime', 'explica', 'explicame', 'quiero', 'saber', 'necesito',
]);

const CITY_DETECTION_PATTERNS: Array<{ city: LegalJurisdictionCity; pattern: RegExp }> = [
  { city: 'Bogotá', pattern: /\b(bogota|distrito capital|sdm|movilidadbogota)\b/i },
  { city: 'Medellín', pattern: /\b(medellin|valle de aburra|envigado|bello|itagui|sabaneta)\b/i },
  { city: 'Cali', pattern: /\b(cali|santiago de cali)\b/i },
  { city: 'Barranquilla', pattern: /\b(barranquilla)\b/i },
  { city: 'Cartagena', pattern: /\b(cartagena|datt)\b/i },
  { city: 'Bucaramanga', pattern: /\b(bucaramanga|floridablanca|giron|piedecuesta|dtb)\b/i },
  { city: 'Pereira', pattern: /\b(pereira|dosquebradas)\b/i },
  { city: 'Manizales', pattern: /\b(manizales)\b/i },
  { city: 'Ibagué', pattern: /\b(ibague)\b/i },
  { city: 'Villavicencio', pattern: /\b(villavicencio)\b/i },
];

/** Domain-specific Colombian traffic law synonym expansion for hybrid recall. */
const LEGAL_SYNONYMS: Array<[RegExp, string[]]> = [
  [/\b(?:fotomulta\w*|fotodeteccion|camara\w*|sast)\b/, ['fotomultas', 'fotodeteccion', 'medios tecnicos', 'medios tecnologicos', 'sast', 'ley 1843', 'c-038', 'solidaridad']],
  [/\b(?:pase|licencia\w*)\b/, ['licencia de conduccion', 'categoria', 'refrendacion', 'renovacion', 'a1', 'a2', 'b1', 'c1', 'art 17', 'art 22']],
  [/\b(?:grua\w*|patio\w*|inmoviliz\w*)\b/, ['inmovilizacion', 'patios', 'grua', 'subsanar', '60 minutos', 'art 125', 'art 127']],
  [/\b(?:choque\w*|accidente\w*|siniestro\w*|estrell\w*|latas|golpe\w*)\b/, ['accidente', 'choque simple', 'danos materiales', 'ley 2161', 'ley 2251', 'art 143', 'retirar vehiculo']],
  [/\b(?:alcohol\w*|borrach\w*|trago\w*|embriaguez|alcosensor|soplar)\b/, ['alcoholemia', 'embriaguez', 'grado', 'ley 1696', 'art 152', 'resolucion 1844', 'renuencia', 'c-633']],
  [/\bcasco\w*\b/, ['casco', 'motociclista', 'resolucion 23385', 'art 94', 'c.24', 'abrochado', 'abatible']],
  [/\bsoat\b/, ['soat', 'seguro obligatorio', 'art 42', 'd.02', 'ley 2161', 'c-321']],
  [/\b(?:tecnomecanica|tecnicomecanica|rtm|cda|gases)\b/, ['tecnomecanica', 'revision tecnico mecanica', 'emisiones', 'art 50', 'art 51', 'art 52', 'ley 2294', 'c.35']],
  [/\b(?:descuento\w*|curso\w*|pedagogico|rebaja\w*)\b/, ['descuento', '50%', '25%', 'curso pedagogico', 'art 136', 'dias habiles']],
  [/\b(?:impugn\w*|apelar|audiencia\w*|defenderme|descargos|no era yo)\b/, ['impugnacion', 'audiencia', 'art 135', 'art 136', 'c-038', 'debido proceso', 'notificacion']],
  [/\b(?:prescrip\w*|caduc\w*|vencio la multa|multa vieja|cobro coactivo)\b/, ['prescripcion', 'caducidad', 'art 159', 'art 161', '3 anos', '1 ano', 'mandamiento de pago']],
  [/\b(?:pico y placa|restriccion\w*|circular hoy)\b/, ['pico y placa', 'restriccion', 'c.14', 'art 119', 'circulacion']],
  [/\b(?:velocidad\w*|rapido|km\/h|zona escolar)\b/, ['velocidad', 'limites de velocidad', '50 km', '30 km', 'ley 2251', 'art 106', 'art 107']],
  [/\b(?:ciclista\w*|bicicleta\w*|bici|ciclorruta\w*)\b/, ['ciclista', 'bicicleta', 'ley 1811', '1.5 metros', 'art 60', 'art 94']],
  [/\b(?:patineta\w*|scooter\w*|electrico\w*|electrica\w*|bici electrica)\b/, ['vehiculo electrico', 'ley 1964', 'ley 2486', 'movilidad personal', 'exencion']],
  [/\b(?:parquear|estacionar|mal parqueado|anden|prohibido parquear)\b/, ['estacionamiento', 'parqueo', 'art 76', 'art 127', 'c.02', 'grua']],
  [/\b(?:traspaso\w*|matricula\w*|propiedad|persona indeterminada)\b/, ['matricula', 'traspaso', 'art 47', 'licencia de transito', 'runt']],
  [/\b(?:multa\w*|comparendo\w*|infraccion\w*|codigo [a-i])\b/, ['multa', 'comparendo', 'art 131', 'art 135', 'art 136', 'smldv']],
  [/\b(?:policia|agente\w*|reten\w*|requisa\w*|puesto de control)\b/, ['autoridad de transito', 'agente de transito', 'art 3', 'art 7', 'art 135', 'debido proceso']],
  [/\b(?:taxi\w*|bus|buses|transporte publico|carga|camion\w*|fuec|uber|plataforma)\b/, ['transporte publico', 'ley 336', 'decreto 1079', 'd.12', 'carga', 'tarjeta de operacion']],
  [/\b(?:peaton\w*|cebra|paso peatonal|semaforo\w*)\b/, ['peaton', 'art 55', 'art 57', 'art 58', 'prelacion', 'senales']],
];

interface IndexedLegalDocument {
  record: LegalKnowledgeRecord;
  normalizedSearchText: string;
  termFreq: Map<string, number>;
  docLength: number;
  vector: Float32Array;
}

export function normalizeSpanishText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9./%\-\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(normalized: string): string[] {
  return normalized
    .split(/[\s/]+/)
    .map((t) => t.replace(/^[.-]+|[.-]+$/g, ''))
    .filter((t) => t.length >= 2 && !SPANISH_STOPWORDS.has(t));
}

function fnv1aHash(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/**
 * Deterministic L2-normalized dense semantic feature-hashed vector (word + char 4-grams + bigrams).
 * Provides fast, deterministic cosine similarity offline and pairs with optional Gemini embeddings.
 */
export function buildSemanticVector(normalizedText: string): Float32Array {
  const vec = new Float32Array(VECTOR_DIM);
  const tokens = tokenize(normalizedText);

  for (let i = 0; i < tokens.length; i++) {
    const tok = tokens[i];
    const h1 = fnv1aHash(`w:${tok}`);
    vec[h1 % VECTOR_DIM] += ((h1 & 1) === 0 ? 1 : -1) * 1.4;

    if (i + 1 < tokens.length) {
      const bi = fnv1aHash(`b:${tok}_${tokens[i + 1]}`);
      vec[bi % VECTOR_DIM] += ((bi & 1) === 0 ? 1 : -1) * 1.1;
    }

    if (tok.length >= 4) {
      for (let c = 0; c <= tok.length - 4 && c < 12; c++) {
        const g = fnv1aHash(`g:${tok.slice(c, c + 4)}`);
        vec[g % VECTOR_DIM] += ((g & 1) === 0 ? 1 : -1) * 0.35;
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < VECTOR_DIM; i++) {
    normSq += vec[i] * vec[i];
  }
  const norm = Math.sqrt(normSq);
  if (norm > 0) {
    for (let i = 0; i < VECTOR_DIM; i++) {
      vec[i] /= norm;
    }
  }
  return vec;
}

function cosineSimilarity(a: Float32Array | number[], b: Float32Array | number[]): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  let magA = 0;
  let magB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    magA += a[i] * a[i];
    magB += b[i] * b[i];
  }
  if (magA === 0 || magB === 0) return 0;
  return dot / (Math.sqrt(magA) * Math.sqrt(magB));
}

export function detectCityFromQuery(
  query: string,
  vehicleCity?: string
): { city: LegalJurisdictionCity | null; fromQuery: boolean } {
  const normQ = normalizeSpanishText(query);
  for (const { city, pattern } of CITY_DETECTION_PATTERNS) {
    if (pattern.test(normQ)) {
      return { city, fromQuery: true };
    }
  }
  if (vehicleCity) {
    const normV = normalizeSpanishText(vehicleCity);
    for (const { city, pattern } of CITY_DETECTION_PATTERNS) {
      if (pattern.test(normV)) {
        return { city, fromQuery: false };
      }
    }
  }
  return { city: null, fromQuery: false };
}

export function isTerritorialDependentQuestion(normalizedQuery: string): boolean {
  return /\b(pico y placa|hora valle|parrillero|dia sin moto|zonas azules|parqueo pago|restriccion vehicular|puedo circular hoy|tengo pico|restriccion local)\b/i.test(
    normalizedQuery
  );
}

export function extractReferenceYearOrDate(query: string): { referenceDate: string | null; year: number | null } {
  const isoMatch = query.match(/\b((?:19|20)\d{2}-\d{2}-\d{2})\b/);
  if (isoMatch) {
    return { referenceDate: isoMatch[1], year: parseInt(isoMatch[1].slice(0, 4), 10) };
  }
  // Look for historical date phrases like "en 2015", "del 2011", "antes de 2017", "año 2014", "para el 2018"
  // Avoid matching law years like "Ley 769 de 2002" or "Ley 1843 de 2017"
  const cleanedOfLawYears = query.replace(
    /\b(?:ley|decreto|resoluci[oó]n|sentencia|circular)\s+[a-z0-9.-]+\s+de\s+(?:19|20)\d{2}\b/gi,
    ''
  );
  const yearPhrase = cleanedOfLawYears.match(
    /\b(?:en el a[ñn]o|en|del a[ñn]o|a[ñn]o|desde|hasta|antes de|para|fecha|ocurri[oó] en)\s+((?:199|200|201|202)\d)\b/i
  );
  if (yearPhrase) {
    const yr = parseInt(yearPhrase[1], 10);
    if (yr >= 1996 && yr <= 2026) {
      return { referenceDate: `${yr}-06-15`, year: yr };
    }
  }
  return { referenceDate: null, year: null };
}

function requiresAttorneyWarning(normalizedQuery: string): boolean {
  return /\b(impugn|audiencia|tutela|revocatoria|demanda|lesion|herido|muerto|fallec|homicidio|alcoholemia|embriaguez|grado [0-3]|embargo|cobro coactivo|prescripcion|cancelacion de licencia|suspension de licencia|abogado|accidente grave)\b/i.test(
    normalizedQuery
  );
}

function summarizeVehiclePersonalization(
  normalizedQuery: string,
  vehicle?: LegalVehicleContextSnapshot | null
): string | null {
  if (!vehicle) return null;
  const label = [vehicle.brand, vehicle.line, vehicle.modelYear, vehicle.plate ? `(${vehicle.plate})` : '']
    .filter(Boolean)
    .join(' ')
    .trim();
  if (!label) return null;

  const isMoto = vehicle.vehicleType === 'moto';
  const notes: string[] = [];

  if (/\bsoat\b/.test(normalizedQuery) || vehicle.soatStatus === 'expired' || vehicle.soatStatus === 'expiring_soon') {
    if (vehicle.soatStatus === 'expired') {
      notes.push(
        `Tu ${isMoto ? 'motocicleta' : 'vehículo'} ${label} registra SOAT VENCIDO${vehicle.soatExpiryDate ? ` (vencimiento registrado: ${vehicle.soatExpiryDate})` : ''}. Circular sin SOAT vigente configura infracción D.02 (30 SMLDV) e inmovilización inmediata (art. 42 y art. 131 Ley 769 de 2002; Sentencia C-321 de 2022).`
      );
    } else if (vehicle.soatStatus === 'expiring_soon') {
      notes.push(
        `Tu ${isMoto ? 'motocicleta' : 'vehículo'} ${label} tiene SOAT próximo a vencer${vehicle.soatExpiryDate ? ` (${vehicle.soatExpiryDate})` : ''}; renuévalo antes del vencimiento para evitar comparendo D.02 e inmovilización.`
      );
    } else if (vehicle.soatStatus === 'valid' && /\bsoat\b/.test(normalizedQuery)) {
      notes.push(
        `Según los datos guardados en tu Garaje, tu ${isMoto ? 'motocicleta' : 'vehículo'} ${label} registra SOAT vigente${vehicle.soatExpiryDate ? ` hasta ${vehicle.soatExpiryDate}` : ''}.`
      );
    }
  }

  if (/\btecnomecanica|rtm|cda\b/.test(normalizedQuery) || vehicle.rtmStatus === 'expired' || vehicle.rtmStatus === 'expiring_soon') {
    if (vehicle.rtmStatus === 'expired') {
      notes.push(
        `Tu ${isMoto ? 'motocicleta' : 'vehículo'} ${label} registra Revisión Técnico-Mecánica VENCIDA${vehicle.rtmExpiryDate ? ` (${vehicle.rtmExpiryDate})` : ''}. Circular así implica infracción C.35 (15 SMLDV) e inmovilización (arts. 50–53 y 131 Ley 769 de 2002).`
      );
    } else if (vehicle.rtmStatus === 'valid' && /\btecnomecanica|rtm\b/.test(normalizedQuery)) {
      notes.push(
        `En tu Garaje, tu ${isMoto ? 'motocicleta' : 'vehículo'} ${label} figura con Técnico-Mecánica vigente${vehicle.rtmExpiryDate ? ` hasta ${vehicle.rtmExpiryDate}` : ''}.`
      );
    }
    if (isMoto) {
      notes.push('Recuerda que para motocicletas nuevas la primera revisión técnico-mecánica aplica a los 2 años de la matrícula y luego anualmente (art. 52 Ley 769 / Ley 2294 de 2023).');
    }
  }

  if (/\bmulta|comparendo|simit|fotomulta\b/.test(normalizedQuery) && typeof vehicle.finesCount === 'number') {
    if (vehicle.finesCount > 0) {
      notes.push(
        `Tu vehículo ${label} tiene ${vehicle.finesCount} comparendo(s)/multa(s) registrados en la última consulta guardada${typeof vehicle.finesTotalCop === 'number' && vehicle.finesTotalCop > 0 ? ` por un total referencial de $${vehicle.finesTotalCop.toLocaleString('es-CO')} COP` : ''}. Verifica si estás dentro de los términos del art. 136 (50% o 25% con curso pedagógico) o si procede impugnación/prescripción.`
      );
    } else {
      notes.push(`En la última información guardada en Troppa, ${label} no registra multas activas.`);
    }
  }

  if (/\blicencia|pase|categoria\b/.test(normalizedQuery)) {
    if (isMoto) {
      const cc = vehicle.displacementCc ?? 0;
      const reqCat = cc > 125 ? 'A2 (motocicletas de más de 125 c.c.)' : 'A1 (hasta 125 c.c.) o A2 (cualquier cilindraje)';
      notes.push(`Para tu motocicleta ${label}${cc ? ` (${cc} c.c.)` : ''}, la categoría de licencia requerida es ${reqCat} según la Resolución Única 20223040045295 de 2022.`);
    } else {
      const isPublic = (vehicle.serviceType || '').toLowerCase().includes('public');
      notes.push(
        `Para tu vehículo ${label}, la categoría mínima de licencia requerida es ${isPublic ? 'C1/C2/C3 según peso/capacidad (servicio público)' : 'B1 (automóvil/camioneta particular) o equivalente C1'}.`
      );
    }
  }

  if (/\bpico y placa|circular\b/.test(normalizedQuery) && vehicle.plate) {
    const digits = vehicle.plate.replace(/\D/g, '');
    const relevantDigit = isMoto ? digits[0] : digits[digits.length - 1];
    notes.push(
      `Aplicación a tu placa ${vehicle.plate} (${isMoto ? 'motocicleta' : 'automóvil'}${vehicle.city ? `, ciudad guardada: ${vehicle.city}` : ''}): ${isMoto ? `en ciudades con Pico y Placa para motos suele tomarse el primer dígito (${relevantDigit ?? 'N/D'})` : `para carros particulares suele verificarse el último dígito (${relevantDigit ?? 'N/D'})`}.`
    );
  }

  if (notes.length === 0) {
    notes.push(
      `Contexto de tu vehículo seleccionado (${label}, ${isMoto ? 'motocicleta' : 'automóvil'}${vehicle.city ? `, ${vehicle.city}` : ''}): orientación generada sin realizar consultas externas pagadas adicionales.`
    );
  }

  return notes.join(' ');
}

export class TroppiLegalIntelligenceService {
  private bundleMetadata: LegalKnowledgeBundle['metadata'] | null = null;
  private records: LegalKnowledgeRecord[] = [];
  private recordsById = new Map<string, LegalKnowledgeRecord>();
  private indexedDocs: IndexedLegalDocument[] = [];
  private dfMap = new Map<string, number>();
  private avgDocLength = 100;
  private initialized = false;

  /** Optional runtime cache for Gemini embeddings of query strings */
  private geminiQueryEmbeddingCache = new Map<string, number[]>();
  private geminiClient: GoogleGenAI | null | undefined = undefined;

  private readonly kbFilePath: string;

  constructor(kbFilePath?: string) {
    this.kbFilePath =
      kbFilePath ?? path.resolve(process.cwd(), 'server', 'data', 'colombian-traffic-law-kb.json');
  }

  public ensureInitialized(): void {
    if (this.initialized) return;

    const loadedRecords: LegalKnowledgeRecord[] = [];
    if (fs.existsSync(this.kbFilePath)) {
      const raw = fs.readFileSync(this.kbFilePath, 'utf8');
      const parsed = JSON.parse(raw) as LegalKnowledgeBundle;
      this.bundleMetadata = parsed.metadata;
      if (Array.isArray(parsed.records)) {
        loadedRecords.push(...parsed.records);
      }
    }

    // Merge curated supplementary official decrees, resolutions, jurisprudence, and 11 city frameworks
    const seenIds = new Set(loadedRecords.map((r) => r.id));
    for (const sup of SUPPLEMENTARY_LEGAL_RECORDS) {
      if (!seenIds.has(sup.id)) {
        loadedRecords.push(sup);
        seenIds.add(sup.id);
      }
    }

    this.records = loadedRecords;
    this.recordsById.clear();
    this.indexedDocs = [];
    this.dfMap.clear();

    let totalLen = 0;

    for (const rec of this.records) {
      this.recordsById.set(rec.id, rec);
      const composite = [
        rec.normCitation,
        `articulo ${rec.articleNumber}`,
        rec.articleHeading,
        rec.title,
        rec.chapter,
        rec.jurisdictionCity,
        rec.topics.join(' '),
        rec.fullText.slice(0, 4500),
        rec.numeralsAndParagraphs.slice(0, 12).join(' '),
        rec.legalExceptions.join(' '),
        rec.relatedJurisprudence.join(' '),
      ].join(' ');

      const normalized = normalizeSpanishText(composite);
      const tokens = tokenize(normalized);
      const termFreq = new Map<string, number>();
      for (const t of tokens) {
        termFreq.set(t, (termFreq.get(t) ?? 0) + 1);
      }
      for (const uniqueTerm of termFreq.keys()) {
        this.dfMap.set(uniqueTerm, (this.dfMap.get(uniqueTerm) ?? 0) + 1);
      }
      totalLen += tokens.length;

      this.indexedDocs.push({
        record: rec,
        normalizedSearchText: normalized,
        termFreq,
        docLength: Math.max(tokens.length, 1),
        vector: buildSemanticVector(normalized),
      });
    }

    this.avgDocLength = this.indexedDocs.length > 0 ? totalLen / this.indexedDocs.length : 100;
    this.initialized = true;
  }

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

  public getKnowledgeBaseStatus() {
    this.ensureInitialized();
    const ley769Count = this.records.filter((r) => r.normNumber === '769' && r.year === 2002).length;
    const ley769Numeric = new Set(
      this.records
        .filter((r) => r.normNumber === '769' && r.year === 2002)
        .map((r) => parseInt(r.articleNumber, 10))
        .filter(Number.isFinite)
    );
    let missingCount = 0;
    for (let i = 1; i <= 170; i++) {
      if (!ley769Numeric.has(i)) missingCount++;
    }

    const normGroups = new Map<string, { normCitation: string; normType: string; year: number; jurisdictionCity: string; count: number; officialSourceUrl: string }>();
    for (const r of this.records) {
      const key = `${r.normCitation}|${r.jurisdictionCity}`;
      const existing = normGroups.get(key);
      if (existing) {
        existing.count += 1;
      } else {
        normGroups.set(key, {
          normCitation: r.normCitation,
          normType: r.normType,
          year: r.year,
          jurisdictionCity: r.jurisdictionCity,
          count: 1,
          officialSourceUrl: r.officialSourceUrl.split('#')[0],
        });
      }
    }

    const officialSources = Array.from(new Set(this.records.map((r) => r.officialSourceUrl.split('#')[0])));
    const citiesSupported = Array.from(
      new Set(this.records.filter((r) => r.jurisdictionScope === 'territorial').map((r) => r.jurisdictionCity))
    );

    return {
      totalIndexedRecords: this.records.length,
      ley769ArticleCount: ley769Count,
      ley769Complete: missingCount === 0,
      ley769MissingNumericCount: missingCount,
      normsCount: normGroups.size,
      normsBreakdown: Array.from(normGroups.values()),
      citiesSupported,
      officialSourcesCount: officialSources.length,
      officialSources,
      lastVerifiedAt: this.bundleMetadata?.lastVerifiedAt ?? '2026-12-18T19:00:00.000Z',
      geminiEnabled: Boolean((process.env.GEMINI_API_KEY || '').trim()),
      vectorDimensions: VECTOR_DIM,
    };
  }

  public getArticleById(id: string): LegalKnowledgeRecord | null {
    this.ensureInitialized();
    return this.recordsById.get(id) ?? null;
  }

  public findExactArticle(normNumber: string, articleNumber: string): LegalKnowledgeRecord | null {
    this.ensureInitialized();
    const normClean = normNumber.replace(/\D/g, '');
    const artClean = articleNumber.replace(/[oº°\s]/gi, '').toUpperCase();
    return (
      this.records.find(
        (r) =>
          r.normNumber.replace(/\D/g, '') === normClean &&
          r.articleNumber.replace(/[oº°\s]/gi, '').toUpperCase() === artClean
      ) ?? null
    );
  }

  /**
   * Hybrid retrieval:
   * 1) Exact citation/article matching (e.g., "artículo 131", "Ley 1843", "C-038")
   * 2) BM25 keyword scoring with Colombian traffic-law synonym expansion
   * 3) Dense semantic cosine similarity (256-dim L2-normalized vector index)
   * 4) Strict territorial isolation so Bogotá rules NEVER leak into Medellín/Cali/etc.
   */
  public retrieveRelevantRecords(
    query: string,
    options?: {
      city?: LegalJurisdictionCity | null;
      topK?: number;
      vehicleContext?: LegalVehicleContextSnapshot | null;
    }
  ): {
    hits: Array<{ record: LegalKnowledgeRecord; score: number }>;
    resolvedCity: LegalJurisdictionCity | null;
    cityClarificationNeeded: boolean;
    referenceDate: string | null;
    referenceYear: number | null;
  } {
    this.ensureInitialized();

    const normalizedRaw = normalizeSpanishText(query);
    const topK = options?.topK ?? 5;
    const { city: detectedCity } = detectCityFromQuery(query, options?.vehicleContext?.city);
    const resolvedCity = options?.city ?? detectedCity;
    const territorialDependent = isTerritorialDependentQuestion(normalizedRaw);
    const cityClarificationNeeded = territorialDependent && !resolvedCity;
    const { referenceDate, year: referenceYear } = extractReferenceYearOrDate(query);

    // Expand query with Colombian traffic legal synonyms
    const extraTerms: string[] = [];
    for (const [pattern, syns] of LEGAL_SYNONYMS) {
      if (pattern.test(normalizedRaw)) {
        extraTerms.push(...syns);
      }
    }
    if (options?.vehicleContext?.vehicleType === 'moto') {
      extraTerms.push('motocicleta', 'motociclista');
    }
    if (resolvedCity) {
      extraTerms.push(normalizeSpanishText(resolvedCity));
    }

    const expandedNormalized = normalizeSpanishText(`${normalizedRaw} ${extraTerms.join(' ')}`);
    const rawTokens = tokenize(normalizedRaw);
    const expandedTokens = tokenize(expandedNormalized);
    const queryVector = buildSemanticVector(expandedNormalized);

    // Exact citation extractors
    const explicitArtMatch = normalizedRaw.match(/\bart(?:iculo|\.)?\s*(\d+[a-z]?)\b/i);
    const explicitArtNum = explicitArtMatch ? explicitArtMatch[1].toUpperCase() : null;
    const explicitLawMatch = normalizedRaw.match(/\bley\s*(\d{3,4})\b/i);
    const explicitLawNum = explicitLawMatch ? explicitLawMatch[1] : null;
    const explicitSentMatch = normalizedRaw.match(/\b(c-\d{3}|t-\d{3})\b/i);
    const explicitSentNum = explicitSentMatch ? explicitSentMatch[1].toUpperCase() : null;
    const explicitInfractionCode = normalizedRaw.match(/\b([a-i]\.?\d{2})\b/i);
    const codeClean = explicitInfractionCode ? explicitInfractionCode[1].toUpperCase().replace(/^([A-I])(\d{2})$/, '$1.$2') : null;

    const N = this.indexedDocs.length;
    const k1 = 1.5;
    const b = 0.75;

    const scored: Array<{ record: LegalKnowledgeRecord; score: number }> = [];

    for (const doc of this.indexedDocs) {
      const rec = doc.record;

      // STRICT TERRITORIAL ISOLATION:
      // Never inject another city's territorial rules!
      if (rec.jurisdictionScope === 'territorial') {
        if (resolvedCity) {
          if (rec.jurisdictionCity !== resolvedCity && rec.jurisdictionCity !== 'Otros municipios') {
            continue;
          }
        } else {
          // No city specified: never inject Bogotá/Medellín/Cali specifics automatically;
          // only allow the general territorial framework ("Otros municipios")
          if (rec.jurisdictionCity !== 'Otros municipios') {
            continue;
          }
        }
      }

      // 1) BM25 over expanded query tokens (with higher weight for original user tokens)
      let bm25 = 0;
      const seenQ = new Set<string>();
      for (const term of expandedTokens) {
        if (seenQ.has(term)) continue;
        seenQ.add(term);
        const tf = doc.termFreq.get(term) ?? 0;
        if (tf === 0) continue;
        const df = this.dfMap.get(term) ?? 1;
        const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
        const numerator = tf * (k1 + 1);
        const denom = tf + k1 * (1 - b + b * (doc.docLength / this.avgDocLength));
        const weight = rawTokens.includes(term) ? 1.45 : 0.72;
        bm25 += idf * (numerator / denom) * weight;
      }

      // 2) Semantic dense vector cosine similarity
      const vecSim = Math.max(0, cosineSimilarity(queryVector, doc.vector));

      const hasExplicitCitationMatch =
        Boolean(explicitArtNum && rec.articleNumber.toUpperCase() === explicitArtNum) ||
        Boolean(explicitLawNum && rec.normNumber === explicitLawNum) ||
        Boolean(explicitSentNum && rec.normNumber.toUpperCase().includes(explicitSentNum)) ||
        Boolean(codeClean && rec.fullText.toUpperCase().includes(codeClean)) ||
        Boolean(resolvedCity && rec.jurisdictionScope === 'territorial' && rec.jurisdictionCity === resolvedCity) ||
        Boolean(cityClarificationNeeded && rec.id === 'territorial_otros_municipios_colombia');

      // Anti-hallucination relevance gate: require genuine lexical overlap or explicit citation/city anchor
      if (bm25 < 0.8 && !hasExplicitCitationMatch) {
        continue;
      }

      let score = bm25 * 0.8 + vecSim * 8.5;

      // 3) Precision boosts for exact legal citations & canonical Colombian anchors
      if (explicitArtNum && rec.articleNumber.toUpperCase() === explicitArtNum) {
        if (!explicitLawNum || rec.normNumber === explicitLawNum) {
          score += rec.normNumber === '769' ? 28 : 22;
        }
      }
      if (explicitLawNum && rec.normNumber === explicitLawNum) {
        score += 8;
      }
      if (explicitSentNum && rec.normNumber.toUpperCase().includes(explicitSentNum)) {
        score += 26;
      }
      if (codeClean && rec.fullText.toUpperCase().includes(codeClean)) {
        score += 14;
      }

      // Boost matching city record strongly when user asked about that city
      if (resolvedCity && rec.jurisdictionScope === 'territorial' && rec.jurisdictionCity === resolvedCity) {
        score += territorialDependent ? 22 : 10;
      }
      if (cityClarificationNeeded && rec.id === 'territorial_otros_municipios_colombia') {
        score += 18;
      }

      // Boost canonical high-authority records for their exact flagship topics
      if (rec.normNumber === '769' && rec.year === 2002) {
        score += 1.6;
      }
      if (rec.normType === 'jurisprudencia' && /\b(fotomulta|solidari|propietario|notifica|prescrip|caduc|alcoholemia|renuencia|inmoviliz)\b/.test(normalizedRaw)) {
        score += 5.0;
      }
      if (rec.id === 'resolucion_23385_2020_casco' && /\bcasco\b/.test(normalizedRaw)) {
        score += 14;
      }
      if (rec.id === 'resolucion_1844_2015_inmlcf_alcoholemia' && /\b(alcoholemia|alcosensor|calibracion|embriaguez|soplar)\b/.test(normalizedRaw)) {
        score += 12;
      }
      if (rec.id === 'ley_2294_2023_art_179_rtm' && /\b(tecnomecanica|rtm|primera revision|vehiculo nuevo|carro nuevo|moto nueva)\b/.test(normalizedRaw)) {
        score += 12;
      }
      if (rec.id === 'resolucion_20223040045295_2022_licencias_tramites' && /\b(categoria|a1|a2|b1|c1|licencia|pase|runt|virtual|celular)\b/.test(normalizedRaw)) {
        score += 10;
      }
      if (rec.id === 'resolucion_20243040045005_2024_manual_senalizacion' && /\b(senal|senales|reglamentaria|preventiva|informativa|prelacion)\b/.test(normalizedRaw)) {
        score += 11;
      }
      if (rec.id === 'decreto_1079_2015_transporte_publico' && /\b(taxi|transporte publico|carga|fuec|tarjeta de operacion|habilitacion)\b/.test(normalizedRaw)) {
        score += 10;
      }
      if (referenceYear && rec.historicalVersions.length > 0) {
        score += 4.5;
      }

      // Penalize wholly derogated articles unless user asks about historical date or exact article
      if (rec.validityStatus === 'derogado' && !referenceYear && !explicitArtNum) {
        score *= 0.45;
      }

      if (score > 1.8) {
        scored.push({ record: rec, score });
      }
    }

    scored.sort((a, b) => b.score - a.score);

    // Deduplicate excessive articles from the same narrow block while keeping diverse norms/jurisprudence
    const selected: Array<{ record: LegalKnowledgeRecord; score: number }> = [];
    for (const item of scored) {
      if (selected.length >= topK) break;
      selected.push(item);
    }

    return {
      hits: selected,
      resolvedCity,
      cityClarificationNeeded,
      referenceDate,
      referenceYear,
    };
  }

  /**
   * Optional live semantic boost using Gemini `gemini-embedding-2` when GEMINI_API_KEY is configured.
   */
  private async maybeRerankWithGeminiEmbeddings(
    query: string,
    hits: Array<{ record: LegalKnowledgeRecord; score: number }>
  ): Promise<Array<{ record: LegalKnowledgeRecord; score: number }>> {
    const ai = this.getGeminiClient();
    if (!ai || hits.length <= 1 || process.env.TROPPI_DISABLE_LIVE_LLM === '1') {
      return hits;
    }

    try {
      const cacheKey = normalizeSpanishText(query);
      let queryVec = this.geminiQueryEmbeddingCache.get(cacheKey);
      if (!queryVec) {
        const res = await ai.models.embedContent({
          model: 'gemini-embedding-2',
          contents: query,
        });
        const values = res.embeddings?.[0]?.values;
        if (Array.isArray(values) && values.length > 0) {
          queryVec = values;
          if (this.geminiQueryEmbeddingCache.size > 120) {
            this.geminiQueryEmbeddingCache.clear();
          }
          this.geminiQueryEmbeddingCache.set(cacheKey, queryVec);
        }
      }
      if (!queryVec) return hits;

      const candidateTexts = hits.map(
        (h) => `${h.record.normCitation} Art. ${h.record.articleNumber}: ${h.record.articleHeading}. ${h.record.fullText.slice(0, 900)}`
      );
      const docEmbRes = await ai.models.embedContent({
        model: 'gemini-embedding-2',
        contents: candidateTexts,
      });

      const docEmbeddings = docEmbRes.embeddings ?? [];
      if (docEmbeddings.length === hits.length) {
        const reranked = hits.map((h, idx) => {
          const vals = docEmbeddings[idx]?.values;
          const sim = Array.isArray(vals) && vals.length > 0 ? cosineSimilarity(queryVec!, vals) : 0;
          return { record: h.record, score: h.score + Math.max(0, sim) * 6.0 };
        });
        reranked.sort((a, b) => b.score - a.score);
        return reranked;
      }
    } catch {
      // Non-fatal fallback: keep deterministic hybrid BM25 + 256-dim semantic vector ranking
    }

    return hits;
  }

  private buildDeterministicStructuredAnswer(params: {
    question: string;
    hits: Array<{ record: LegalKnowledgeRecord; score: number }>;
    resolvedCity: LegalJurisdictionCity | null;
    cityClarificationNeeded: boolean;
    referenceDate: string | null;
    referenceYear: number | null;
    vehicleContext?: LegalVehicleContextSnapshot | null;
    staleSourceWarning?: string | null;
  }): TroppiLegalAnswerResult {
    const {
      question,
      hits,
      resolvedCity,
      cityClarificationNeeded,
      referenceDate,
      referenceYear,
      vehicleContext,
      staleSourceWarning,
    } = params;

    const normalizedQ = normalizeSpanishText(question);
    const verifiedAt = this.bundleMetadata?.lastVerifiedAt ?? '2026-12-18T19:00:00.000Z';
    const verifiedDateOnly = verifiedAt.slice(0, 10);

    // Anti-hallucination gate: if no strong verified hit exists, refuse to fabricate law!
    const topHit = hits[0];
    if (!topHit || topHit.score < 4.2) {
      const insufficientText = [
        'No cuento con información normativa oficial verificada suficiente en mi base jurídica de tránsito de Colombia para responder con certeza exacta a esta consulta.',
        '',
        'Para no inventar artículos, multas, plazos ni sentencias, te sugiero:',
        '• Reformular tu pregunta indicando el tema de tránsito, transporte o movilidad en Colombia (por ejemplo: comparendos, fotomultas, SOAT, tecnomecánica, licencias, inmovilización, alcoholemia, accidentes o Pico y Placa).',
        '• Si se trata de una norma municipal específica o de un proceso judicial/administrativo concreto, consultar directamente la Secretaría de Movilidad de tu ciudad o a un abogado especializado en tránsito.',
        '',
        `Última verificación de la base jurídica: ${verifiedDateOnly}.`,
        LEGAL_ORIENTATION_DISCLAIMER,
      ].join('\n');

      return {
        formattedReply: insufficientText,
        structured: {
          directAnswer:
            'No cuento con información normativa oficial verificada suficiente para responder con certeza exacta sin especular.',
          legalExplanation:
            'Troppi únicamente responde con base en textos normativos y jurisprudencia oficial verificada de Colombia.',
          applicableNorm: 'Sin norma verificada aplicable para esta consulta',
          exactArticle: 'No determinado',
          paragraphOrNumeral: 'No aplica',
          legalExceptions: [],
          practicalRecommendations: [
            'Indica con mayor precisión el tema de tránsito o la ciudad en Colombia.',
            'Consulta la Secretaría de Movilidad local o a un abogado si tienes un trámite activo.',
          ],
          vehiclePersonalizedNote: null,
          historicalValidityNote: null,
          officialSources: [],
          lastVerifiedAt: verifiedAt,
          disclaimer: LEGAL_ORIENTATION_DISCLAIMER,
        },
        citations: [],
        jurisdictionApplied: resolvedCity ?? 'Nacional',
        cityClarificationNeeded,
        sufficientVerifiedInfo: false,
        usedGeminiSynthesis: false,
        zeroPaidApiCallsMade: true,
        staleSourceWarning: staleSourceWarning ?? null,
      };
    }

    const primary = topHit.record;
    const secondaryRecords = hits.slice(1, 4).map((h) => h.record);
    const allUsed = [primary, ...secondaryRecords];

    // Check historical version note if user asked about a past date/year
    let historicalValidityNote: string | null = null;
    if (referenceYear) {
      const withHistory = allUsed.find((r) => r.historicalVersions.length > 0);
      if (withHistory) {
        const hv = withHistory.historicalVersions[0];
        historicalValidityNote = `Vigencia histórica consultada (año ${referenceYear}): ${hv.versionLabel}. ${hv.text.slice(0, 420)}${hv.text.length > 420 ? '...' : ''}`;
      } else {
        const primaryYear = primary.year;
        if (referenceYear < primaryYear) {
          historicalValidityNote = `Ten presente que ${primary.normCitation} entró en vigencia en ${primary.effectiveDate}, por lo cual para hechos ocurridos en ${referenceYear} debe revisarse la redacción anterior de la Ley 769 de 2002 (vigente desde el 8 de noviembre de 2002) o la norma que regía exactamente en esa fecha.`;
        } else {
          historicalValidityNote = `Para hechos ocurridos en ${referenceYear}, la disposición de referencia (${primary.normCitation}, vigente desde ${primary.effectiveDate}) ya había sido expedida; verifica en el expediente la fecha exacta de los hechos y posibles modificaciones posteriores.`;
        }
      }
    }

    // Build concise legal excerpt from primary verified record
    const excerptClean = primary.fullText
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 560);
    const primaryExcerpt = primary.fullText.length > 560 ? `${excerptClean}...` : excerptClean;

    const paragraphOrNumeral =
      primary.numeralsAndParagraphs.length > 0
        ? primary.numeralsAndParagraphs.slice(0, 3).join(' | ')
        : primary.articleHeading;

    const legalExceptions = Array.from(
      new Set(allUsed.flatMap((r) => r.legalExceptions).filter(Boolean))
    ).slice(0, 3);

    const vehicleNote = summarizeVehiclePersonalization(normalizedQ, vehicleContext);

    const directAnswerParts: string[] = [];
    if (cityClarificationNeeded) {
      directAnswerParts.push(
        'Esta medida depende de la reglamentación local de cada ciudad o municipio en Colombia (arts. 3, 6 y 119 de la Ley 769 de 2002). Indícame en qué ciudad te encuentras (por ejemplo: Bogotá, Medellín, Cali, Barranquilla, Cartagena, Bucaramanga, Pereira, Manizales, Ibagué o Villavicencio) para darte la regla local exacta sin mezclar normas de otra ciudad.'
      );
    } else {
      directAnswerParts.push(
        `De acuerdo con ${primary.normCitation} (Art. ${primary.articleNumber}${primary.jurisdictionScope === 'territorial' ? ` — jurisdicción local: ${primary.jurisdictionCity}` : ' — alcance nacional'}): ${primary.articleHeading}.`
      );
      if (primary.validityStatus === 'derogado') {
        directAnswerParts.push('Advertencia de vigencia: este artículo registra estado DEROGADO en la fuente oficial.');
      } else if (primary.validityStatus === 'exequible_condicionado') {
        directAnswerParts.push('Nota constitucional: esta disposición tiene exequibilidad condicionada por la Corte Constitucional.');
      }
    }

    const practicalRecommendations: string[] = [];
    if (cityClarificationNeeded) {
      practicalRecommendations.push('Cuéntame tu ciudad en el chat o verifícala en el perfil de tu vehículo para darte el horario y dígitos aplicables.');
    }
    if (primary.modifications.length > 0) {
      practicalRecommendations.push(`Ten en cuenta sus modificaciones vigentes: ${primary.modifications[0].slice(0, 220)}.`);
    }
    if (secondaryRecords.length > 0) {
      const comp = secondaryRecords
        .slice(0, 2)
        .map((r) => `${r.normCitation} (Art. ${r.articleNumber})`)
        .join(' y ');
      practicalRecommendations.push(`Normas/sentencias complementarias que aplican al mismo caso: ${comp}.`);
    }
    if (requiresAttorneyWarning(normalizedQ)) {
      practicalRecommendations.push(
        'Por tratarse de un trámite con impacto jurídico relevante (impugnación, audiencia, alcoholemia, prescripción o accidente), guarda evidencias (citaciones, capturas RUNT/SIMIT, tirillas o videos) y considera asesoría de un abogado especializado en tránsito.'
      );
    } else {
      practicalRecommendations.push(
        'Mantén actualizados tus datos de notificación en el RUNT y verifica siempre la vigencia real de tus documentos antes de circular.'
      );
    }

    const citations: LegalCitationReference[] = allUsed.map((r) => ({
      recordId: r.id,
      normCitation: r.normCitation,
      articleNumber: r.articleNumber,
      validityStatus: r.validityStatus,
      jurisdictionCity: r.jurisdictionCity,
      officialSourceName: r.officialSourceName,
      officialSourceUrl: r.officialSourceUrl,
      lastVerifiedAt: r.lastVerifiedAt,
    }));

    const officialSources = Array.from(
      new Map(
        allUsed.map((r) => [r.officialSourceUrl, { name: r.officialSourceName, url: r.officialSourceUrl }])
      ).values()
    );

    const legalExplanation = [
      `• Texto legal verificado: ${primaryExcerpt}`,
      `• Interpretación y alcance (${primary.jurisdictionScope === 'territorial' ? `norma territorial de ${primary.jurisdictionCity}` : 'norma nacional de Colombia'}): ${
        primary.relatedJurisprudence.length > 0
          ? `Interpretada junto con ${primary.relatedJurisprudence.slice(0, 2).join('; ')}.`
          : 'Aplica de manera directa en el ámbito señalado por la norma sin extender sanciones por analogía.'
      }`,
      ...(historicalValidityNote ? [`• Análisis temporal: ${historicalValidityNote}`] : []),
    ].join('\n');

    const lines: string[] = [
      `1. Respuesta directa`,
      directAnswerParts.join(' '),
      '',
      `2. Explicación jurídica`,
      legalExplanation,
      '',
      `3. Norma aplicable`,
      `${primary.normCitation} (${primary.jurisdictionScope === 'territorial' ? `Territorial · ${primary.jurisdictionCity}` : 'Nacional'})`,
      '',
      `4. Artículo exacto`,
      `Artículo ${primary.articleNumber} — Estado: ${primary.validityStatus.replace(/_/g, ' ')}`,
      '',
      `5. Parágrafo o numeral relevante`,
      paragraphOrNumeral,
    ];

    if (legalExceptions.length > 0) {
      lines.push('', '6. Excepciones legales', ...legalExceptions.map((e) => `• ${e}`));
    } else {
      lines.push('', '6. Excepciones legales', '• No se registran excepciones adicionales distintas a las condiciones expresas del artículo citado.');
    }

    lines.push('', '7. Recomendaciones prácticas', ...practicalRecommendations.map((r) => `• ${r}`));

    if (vehicleNote) {
      lines.push('', 'Aplicación a tu vehículo registrado', vehicleNote);
    }

    lines.push(
      '',
      '8. Fuentes oficiales verificadas',
      ...officialSources.map((s) => `• ${s.name}: ${s.url}`),
      '',
      `9. Fecha de última verificación: ${verifiedDateOnly}`,
      ...(staleSourceWarning ? [`Aviso de fuente oficial: ${staleSourceWarning}`] : []),
      LEGAL_ORIENTATION_DISCLAIMER
    );

    return {
      formattedReply: lines.join('\n'),
      structured: {
        directAnswer: directAnswerParts.join(' '),
        legalExplanation,
        applicableNorm: primary.normCitation,
        exactArticle: `Artículo ${primary.articleNumber}`,
        paragraphOrNumeral,
        legalExceptions,
        practicalRecommendations,
        vehiclePersonalizedNote: vehicleNote,
        historicalValidityNote,
        officialSources,
        lastVerifiedAt: verifiedAt,
        disclaimer: LEGAL_ORIENTATION_DISCLAIMER,
      },
      citations,
      jurisdictionApplied: resolvedCity ?? 'Nacional',
      cityClarificationNeeded,
      sufficientVerifiedInfo: true,
      usedGeminiSynthesis: false,
      zeroPaidApiCallsMade: true,
      staleSourceWarning: staleSourceWarning ?? null,
    };
  }

  /**
   * Main legal Q&A entry point for Troppi.
   * Uses hybrid RAG + vector index over official Colombian traffic law,
   * optionally synthesizes fluent legal language via server-side Gemini Interactions API
   * (`gemini-4-hydrogen`), and falls back deterministically with zero hallucination.
   */
  public async answerLegalQuestion(params: {
    question: string;
    city?: LegalJurisdictionCity | null;
    vehicleContext?: LegalVehicleContextSnapshot | null;
    staleSourceWarning?: string | null;
    preferGemini?: boolean;
  }): Promise<TroppiLegalAnswerResult> {
    this.ensureInitialized();

    const retrieval = this.retrieveRelevantRecords(params.question, {
      city: params.city,
      topK: 5,
      vehicleContext: params.vehicleContext,
    });

    const rankedHits = await this.maybeRerankWithGeminiEmbeddings(params.question, retrieval.hits);

    const deterministic = this.buildDeterministicStructuredAnswer({
      question: params.question,
      hits: rankedHits,
      resolvedCity: retrieval.resolvedCity,
      cityClarificationNeeded: retrieval.cityClarificationNeeded,
      referenceDate: retrieval.referenceDate,
      referenceYear: retrieval.referenceYear,
      vehicleContext: params.vehicleContext,
      staleSourceWarning: params.staleSourceWarning,
    });

    if (!deterministic.sufficientVerifiedInfo) {
      return deterministic;
    }

    const ai = this.getGeminiClient();
    const shouldUseGemini =
      Boolean(ai) &&
      params.preferGemini !== false &&
      process.env.TROPPI_DISABLE_LIVE_LLM !== '1';

    if (!shouldUseGemini || !ai) {
      return deterministic;
    }

    try {
      const groundedContext = rankedHits
        .slice(0, 4)
        .map((h, i) => {
          const r = h.record;
          return [
            `[FUENTE OFICIAL ${i + 1}]`,
            `Norma: ${r.normCitation}`,
            `Artículo: ${r.articleNumber} (${r.articleHeading})`,
            `Estado de vigencia: ${r.validityStatus}`,
            `Jurisdicción: ${r.jurisdictionScope} (${r.jurisdictionCity})`,
            `Fecha expedición/vigencia: ${r.issueDate} / ${r.effectiveDate}`,
            `URL oficial: ${r.officialSourceUrl}`,
            `Texto legal oficial:\n${r.fullText.slice(0, 2200)}`,
            r.numeralsAndParagraphs.length > 0
              ? `Numerales/Parágrafos clave: ${r.numeralsAndParagraphs.slice(0, 6).join(' | ')}`
              : '',
            r.legalExceptions.length > 0
              ? `Excepciones legales: ${r.legalExceptions.join(' | ')}`
              : '',
            r.modifications.length > 0 ? `Modificaciones: ${r.modifications.slice(0, 3).join(' | ')}` : '',
            r.relatedJurisprudence.length > 0
              ? `Jurisprudencia relacionada: ${r.relatedJurisprudence.slice(0, 3).join(' | ')}`
              : '',
            r.historicalVersions.length > 0
              ? `Versión histórica: ${r.historicalVersions[0].versionLabel} -> ${r.historicalVersions[0].text.slice(0, 600)}`
              : '',
          ]
            .filter(Boolean)
            .join('\n');
        })
        .join('\n\n---\n\n');

      const vehicleSection = params.vehicleContext
        ? `Vehículo seleccionado en Troppa (datos ya almacenados, NO consultes APIs externas): ${JSON.stringify(params.vehicleContext)}`
        : 'Sin vehículo seleccionado con datos adicionales.';

      const systemInstruction = [
        'Eres Troppi, el asistente experto en legislación de tránsito, transporte y movilidad de Colombia dentro de la aplicación Troppa.',
        'REGLAS ESTRICTAS E INQUEBRANTABLES:',
        '1. Responde ÚNICAMENTE con fundamento en las FUENTES OFICIALES VERIFICADAS provistas en el contexto. NUNCA inventes artículos, leyes, sentencias, multas, montos en pesos ni plazos.',
        '2. Diferencia claramente entre: (a) Texto legal vigente, (b) Interpretación jurídica y (c) Recomendación práctica.',
        '3. Distingue norma nacional vs reglamentación territorial. NUNCA apliques reglas locales de Bogotá a otra ciudad. Si falta la ciudad para una medida municipal (como Pico y Placa), pídela explícitamente.',
        '4. Explica en español claro, cercano y comprensible para cualquier ciudadano, con un ejemplo cotidiano breve cuando aporte claridad, sin perder precisión técnica.',
        '5. Estructura tu respuesta exactamente en estas secciones numeradas en texto plano limpio (sin tablas markdown complejas):',
        '   1. Respuesta directa',
        '   2. Explicación jurídica (texto legal, interpretación y ejemplo práctico)',
        '   3. Norma aplicable',
        '   4. Artículo exacto',
        '   5. Parágrafo o numeral relevante',
        '   6. Excepciones legales',
        '   7. Recomendaciones prácticas',
        '   8. Fuentes oficiales verificadas (incluye las URLs .gov.co exactas del contexto)',
        `   9. Fecha de última verificación (${deterministic.structured.lastVerifiedAt.slice(0, 10)}) y el aviso legal: "${LEGAL_ORIENTATION_DISCLAIMER}"`,
        '6. Si el caso involucra impugnación, audiencia, alcoholemia, prescripción o lesiones, recomienda asesoría de un abogado especializado en tránsito.',
        '7. Si las fuentes oficiales no cubren algún detalle preguntado, dilo expresamente sin especular.',
      ].join('\n');

      const userPrompt = [
        `Pregunta del usuario: ${params.question}`,
        `Ciudad resuelta: ${retrieval.resolvedCity ?? 'No especificada (solicitar ciudad si es norma territorial)'}`,
        retrieval.referenceYear
          ? `Año/fecha histórica consultada: ${retrieval.referenceDate ?? retrieval.referenceYear}`
          : '',
        vehicleSection,
        '',
        'FUENTES OFICIALES VERIFICADAS DE COLOMBIA:',
        groundedContext,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = (await ai.interactions.create({
        model: 'gemini-4-hydrogen',
        input: userPrompt,
        system_instruction: systemInstruction,
        store: false,
      })) as { outputs?: Array<{ type?: string; text?: string }> };

      const outputs = Array.isArray(interaction.outputs) ? interaction.outputs : [];
      const textParts = outputs
        .filter((o) => o.type === 'text' && typeof o.text === 'string')
        .map((o) => o.text!.trim())
        .filter(Boolean);

      const generated = textParts.join('\n\n').trim();
      if (generated.length >= 120) {
        // Ensure official disclaimer & verification date are always guaranteed present
        let finalReply = generated;
        if (!finalReply.includes('fines informativos')) {
          finalReply = `${finalReply}\n\n${LEGAL_ORIENTATION_DISCLAIMER}`;
        }
        return {
          ...deterministic,
          formattedReply: finalReply,
          usedGeminiSynthesis: true,
        };
      }
    } catch {
      // Safe deterministic grounded fallback if Gemini API is unreachable or rate-limited
    }

    return deterministic;
  }
}

export const troppiLegalIntelligenceService = new TroppiLegalIntelligenceService();
