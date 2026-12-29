import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  LegalHistoricalVersion,
  LegalKnowledgeBundle,
  LegalKnowledgeRecord,
  LegalValidityStatus,
} from '../src/utils/troppiLegalTypes.ts';

interface SenateLawSpec {
  normType: 'ley' | 'decreto';
  normTypeLabel: string;
  normNumber: string;
  year: number;
  normCitation: string;
  issueDate: string;
  effectiveDate: string;
  pages: string[];
  baseTopics: string[];
  /** Optional filter of article numbers for broad omnibus decrees */
  onlyArticles?: Set<string>;
}

const SENATE_BASE = 'http://www.secretariasenado.gov.co/senado/basedoc/';

const SENATE_LAWS: SenateLawSpec[] = [
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '769',
    year: 2002,
    normCitation: 'Ley 769 de 2002 (Código Nacional de Tránsito Terrestre)',
    issueDate: '2002-08-06',
    effectiveDate: '2002-11-08',
    pages: [
      'ley_0769_2002.html',
      'ley_0769_2002_pr001.html',
      'ley_0769_2002_pr002.html',
      'ley_0769_2002_pr003.html',
      'ley_0769_2002_pr004.html',
    ],
    baseTopics: ['codigo_nacional_transito', 'ley_769_2002', 'movilidad', 'transito'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1383',
    year: 2010,
    normCitation: 'Ley 1383 de 2010',
    issueDate: '2010-03-16',
    effectiveDate: '2010-03-16',
    pages: ['ley_1383_2010.html'],
    baseTopics: ['reforma_codigo_transito', 'comparendos', 'multas', 'descuentos', 'licencias'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1397',
    year: 2010,
    normCitation: 'Ley 1397 de 2010',
    issueDate: '2010-07-14',
    effectiveDate: '2010-07-14',
    pages: ['ley_1397_2010.html'],
    baseTopics: ['licencias_conduccion', 'centros_ensenanza', 'reforma_transito'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1548',
    year: 2012,
    normCitation: 'Ley 1548 de 2012',
    issueDate: '2012-07-05',
    effectiveDate: '2012-07-05',
    pages: ['ley_1548_2012.html'],
    baseTopics: ['embriaguez', 'alcoholemia', 'reincidencia', 'seguridad_vial'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1696',
    year: 2013,
    normCitation: 'Ley 1696 de 2013',
    issueDate: '2013-12-19',
    effectiveDate: '2013-12-19',
    pages: ['ley_1696_2013.html'],
    baseTopics: ['alcoholemia', 'embriaguez', 'sanciones_penales', 'inmovilizacion', 'cancelacion_licencia'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1702',
    year: 2013,
    normCitation: 'Ley 1702 de 2013',
    issueDate: '2013-12-27',
    effectiveDate: '2013-12-27',
    pages: ['ley_1702_2013.html'],
    baseTopics: ['ansv', 'seguridad_vial', 'autoridades_transito'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1811',
    year: 2016,
    normCitation: 'Ley 1811 de 2016 (Ley Pro-Bici)',
    issueDate: '2016-10-21',
    effectiveDate: '2016-10-21',
    pages: ['ley_1811_2016.html'],
    baseTopics: ['ciclistas', 'bicicletas', 'derechos_ciclistas', 'movilidad_sostenible'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1843',
    year: 2017,
    normCitation: 'Ley 1843 de 2017 (Regulación de Fotodetección SAST)',
    issueDate: '2017-07-14',
    effectiveDate: '2017-07-14',
    pages: ['ley_1843_2017.html'],
    baseTopics: ['fotomultas', 'fotodeteccion', 'sast', 'notificacion', 'caducidad', 'impugnacion'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '1964',
    year: 2019,
    normCitation: 'Ley 1964 de 2019 (Promoción de Vehículos Eléctricos)',
    issueDate: '2019-07-11',
    effectiveDate: '2019-07-11',
    pages: ['ley_1964_2019.html'],
    baseTopics: ['vehiculos_electricos', 'pico_y_placa', 'impuestos', 'tecnomecanica', 'descuentos'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '2050',
    year: 2020,
    normCitation: 'Ley 2050 de 2020',
    issueDate: '2020-08-12',
    effectiveDate: '2020-08-12',
    pages: ['ley_2050_2020.html'],
    baseTopics: ['seguridad_vial', 'simit', 'comparendos', 'reincidencia'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '2161',
    year: 2021,
    normCitation: 'Ley 2161 de 2021 (SOAT, Choques Simples y Deberes del Propietario)',
    issueDate: '2021-11-26',
    effectiveDate: '2021-11-26',
    pages: ['ley_2161_2021.html'],
    baseTopics: ['soat', 'choques_simples', 'accidentes', 'responsabilidad_propietario', 'tecnomecanica'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '2251',
    year: 2022,
    normCitation: 'Ley 2251 de 2022 (Ley Julián Esteban · Sistema Seguro)',
    issueDate: '2022-07-14',
    effectiveDate: '2022-07-14',
    pages: ['ley_2251_2022.html'],
    baseTopics: ['sistema_seguro', 'limites_velocidad', 'choques_simples', 'accidentes', 'licencias', 'motociclistas'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '2283',
    year: 2023,
    normCitation: 'Ley 2283 de 2023',
    issueDate: '2023-01-05',
    effectiveDate: '2023-01-05',
    pages: ['ley_2283_2023.html'],
    baseTopics: ['cda', 'tecnomecanica', 'poliza_responsabilidad_civil', 'choques_simples'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '2486',
    year: 2025,
    normCitation: 'Ley 2486 de 2025 (Vehículos Eléctricos Livianos de Movilidad Personal)',
    issueDate: '2025-07-16',
    effectiveDate: '2025-07-16',
    pages: ['ley_2486_2025.html'],
    baseTopics: ['vehiculos_electricos', 'patinetas', 'bicicletas_electricas', 'movilidad_personal', 'casco'],
  },
  {
    normType: 'ley',
    normTypeLabel: 'Ley',
    normNumber: '336',
    year: 1996,
    normCitation: 'Ley 336 de 1996 (Estatuto Nacional de Transporte)',
    issueDate: '1996-12-20',
    effectiveDate: '1996-12-20',
    pages: ['ley_0336_1996.html', 'ley_0336_1996_pr001.html', 'ley_0336_1996_pr002.html'],
    baseTopics: ['transporte_publico', 'transporte_pasajeros', 'transporte_carga', 'estatuto_transporte'],
  },
];

const NAMED_ENTITIES: Record<string, string> = {
  aacute: 'á',
  Aacute: 'Á',
  eacute: 'é',
  Eacute: 'É',
  iacute: 'í',
  Iacute: 'Í',
  oacute: 'ó',
  Oacute: 'Ó',
  uacute: 'ú',
  Uacute: 'Ú',
  ntilde: 'ñ',
  Ntilde: 'Ñ',
  uuml: 'ü',
  Uuml: 'Ü',
  ordm: 'º',
  ordf: 'ª',
  deg: '°',
  iquest: '¿',
  iexcl: '¡',
  laquo: '«',
  raquo: '»',
  ldquo: '"',
  rdquo: '"',
  lsquo: "'",
  rsquo: "'",
  ndash: '–',
  mdash: '—',
  nbsp: ' ',
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  copy: '©',
  sect: '§',
};

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCharCode(Number(dec)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_m, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full);
}

function stripTagsToPlainText(htmlFragment: string): string {
  const withoutScripts = htmlFragment
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ');
  const withLineBreaks = withoutScripts
    .replace(/<\/p>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/li>/gi, '\n')
    .replace(/<\/tr>/gi, '\n');
  const stripped = decodeHtmlEntities(withLineBreaks.replace(/<[^>]+>/g, ''));
  return stripped
    .replace(/\r/g, '')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join('\n');
}

function inferTopicsFromText(text: string, baseTopics: string[]): string[] {
  const norm = text
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  const topics = new Set<string>(baseTopics);

  const rules: Array<[RegExp, string]> = [
    [/\bsoat\b|seguro obligatorio/, 'soat'],
    [/tecnico[- ]?mecanica|tecnomecanica|emisiones contaminantes|centro de diagnostico/, 'tecnomecanica'],
    [/licencia de conduccion|categor[ií]a|refrendacion|recategorizacion/, 'licencias_conduccion'],
    [/motocicleta|motociclista|motociclo|casco/, 'motociclistas'],
    [/\bcasco\b/, 'casco'],
    [/cinturon de seguridad/, 'cinturon_seguridad'],
    [/peaton|paso peatonal|anden/, 'peatones'],
    [/ciclista|bicicleta|ciclorruta|ciclovia/, 'ciclistas'],
    [/comparendo|orden de comparendo/, 'comparendos'],
    [/\bmulta\b|smldv|uvt|sancion/, 'multas'],
    [/fotomulta|fotodeteccion|medios tecnicos|medios tecnologicos|sast/, 'fotomultas'],
    [/impugn|audiencia|descargos|recurso de reposicion|apelacion/, 'impugnacion_audiencias'],
    [/notificacion|direccion registrada|runt/, 'notificaciones'],
    [/prescripcion|caducidad|cobro coactivo/, 'prescripcion_caducidad'],
    [/inmovilizacion|patios|grua|parqueadero autorizado/, 'inmovilizacion_patios_gruas'],
    [/accidente|siniestro|choque|danos materiales|lesiones/, 'accidentes_transito'],
    [/alcoholemia|embriaguez|grado \d|sustancias psicoactivas|alcosensor/, 'alcoholemia'],
    [/velocidad|km\/h|kilometros por hora/, 'limites_velocidad'],
    [/senal|semaforo|demarcacion|reglamentaria|preventiva|informativa/, 'senales_transito'],
    [/estacionamiento|parqueo|prohibido parquear|zonas de estacionamiento/, 'estacionamiento'],
    [/matricula|licencia de transito|traspaso|registro nacional automotor/, 'matricula_traspaso'],
    [/autoridad de transito|agente de transito|policia de transito|reten|control vial/, 'autoridades_procedimientos'],
    [/transporte publico|pasajeros|taxi|bus/, 'transporte_publico'],
    [/transporte de carga|sobrepeso|carga/, 'transporte_carga'],
    [/vehiculo electrico|cero emisiones|patineta|bicicleta asistida/, 'vehiculos_electricos'],
    [/pico y placa|restriccion de circulacion|restriccion vehicular/, 'restricciones_circulacion'],
    [/descuento|curso pedagogico|50%|25%|cincuenta por ciento/, 'descuentos_cursos'],
    [/propietario|conductor|solidaridad|responsabilidad/, 'responsabilidad_propietario_conductor'],
  ];

  for (const [pattern, topic] of rules) {
    if (pattern.test(norm)) {
      topics.add(topic);
    }
  }
  return Array.from(topics);
}

function extractSectionsFromArticleBody(rawBlockText: string): {
  currentText: string;
  modifications: string[];
  derogations: string[];
  relatedJurisprudence: string[];
  historicalVersions: LegalHistoricalVersion[];
  validityStatus: LegalValidityStatus;
  numeralsAndParagraphs: string[];
  legalExceptions: string[];
} {
  // Split official Avance Jurídico editorial markers (<Notas de Vigencia>, <Jurisprudencia Vigencia>, <Legislación Anterior>)
  const markers = [
    '<Notas de Vigencia>',
    '<Jurisprudencia Vigencia>',
    '<Legislación Anterior>',
    '<Concordancias>',
    '<Doctrina Concordante>',
    '<Notas del Editor>',
  ];

  let mainEnd = rawBlockText.length;
  for (const marker of markers) {
    const idx = rawBlockText.indexOf(marker);
    if (idx !== -1 && idx < mainEnd) {
      mainEnd = idx;
    }
  }

  const currentText = rawBlockText.slice(0, mainEnd).trim();
  const tailText = rawBlockText.slice(mainEnd);

  const extractBetween = (startTag: string): string => {
    const startIdx = tailText.indexOf(startTag);
    if (startIdx === -1) return '';
    const afterStart = tailText.slice(startIdx + startTag.length);
    let endIdx = afterStart.length;
    for (const marker of markers) {
      if (marker === startTag) continue;
      const idx = afterStart.indexOf(marker);
      if (idx !== -1 && idx < endIdx) {
        endIdx = idx;
      }
    }
    return afterStart.slice(0, endIdx).trim();
  };

  const notasBlock = extractBetween('<Notas de Vigencia>');
  const jurisBlock = extractBetween('<Jurisprudencia Vigencia>');
  const anteriorBlock = extractBetween('<Legislación Anterior>');

  const modifications: string[] = [];
  const derogations: string[] = [];

  // Also inspect inline <Artículo modificado por ...> header notes
  const inlineAngleNotes = currentText.match(/<[^>]{10,450}>/g) ?? [];
  for (const note of inlineAngleNotes) {
    const cleaned = note.replace(/^<|>$/g, '').trim();
    if (/derogad|suprimid/i.test(cleaned)) {
      derogations.push(cleaned);
    } else if (/modificad|adicionad|corregid|reglamentad|subrogad/i.test(cleaned)) {
      modifications.push(cleaned);
    }
  }

  for (const line of notasBlock.split('\n')) {
    const clean = line.replace(/^[-•*]\s*/, '').trim();
    if (clean.length < 12) continue;
    if (/derogad|suprimid/i.test(clean)) {
      derogations.push(clean.slice(0, 420));
    } else {
      modifications.push(clean.slice(0, 420));
    }
  }

  const relatedJurisprudence: string[] = [];
  for (const line of jurisBlock.split('\n')) {
    const clean = line.replace(/^[-•*]\s*/, '').trim();
    if (clean.length >= 12) {
      relatedJurisprudence.push(clean.slice(0, 420));
    }
  }

  const historicalVersions: LegalHistoricalVersion[] = [];
  if (anteriorBlock.length > 20) {
    const chunks = anteriorBlock
      .split(/(?=Texto original de la Ley|Texto modificado por la Ley|Texto vigente hasta)/i)
      .map((c) => c.trim())
      .filter((c) => c.length > 20);
    for (let i = 0; i < chunks.length && i < 4; i++) {
      const firstLine = chunks[i].split('\n')[0]?.slice(0, 140) || `Versión histórica ${i + 1}`;
      const yearMatch = firstLine.match(/\b(19|20)\d{2}\b/);
      historicalVersions.push({
        versionLabel: firstLine,
        validFrom: yearMatch ? `${yearMatch[0]}-01-01` : null,
        validUntil: null,
        modifyingNorm: firstLine,
        text: chunks[i].slice(0, 2600),
      });
    }
  }

  // Extract numerals, literals, and paragraphs from currentText
  const numeralsAndParagraphs: string[] = [];
  const legalExceptions: string[] = [];
  for (const line of currentText.split('\n')) {
    const trimmed = line.trim();
    if (
      /^(PAR[ÁA]GRAFO(\s+\d+[oº]?|\s+TRANSITORIO|\s+ADICIONAL)?\.?|\d+[.)]\s+|[A-Z]\.\d+\.?|[a-z]\)\s+)/i.test(
        trimmed
      )
    ) {
      numeralsAndParagraphs.push(trimmed.slice(0, 600));
    }
    if (
      /(salvo|excepto|excepcion|excepci[óo]n|no aplicar[áa]|quedan exceptuad|sin perjuicio|a menos que)/i.test(
        trimmed
      )
    ) {
      legalExceptions.push(trimmed.slice(0, 420));
    }
  }

  // Determine validity status accurately
  let validityStatus: LegalValidityStatus = 'vigente';
  const headSample = currentText.slice(0, 500).toLowerCase();
  if (/art[íi]culo derogado por/.test(headSample)) {
    validityStatus = 'derogado';
  } else if (/inexequible/.test(jurisBlock.toLowerCase()) && !/exequible/.test(jurisBlock.toLowerCase())) {
    validityStatus = 'inexequible_parcial';
  } else if (/condicionad|en el entendido/.test(jurisBlock.toLowerCase())) {
    validityStatus = 'exequible_condicionado';
  } else if (derogations.length > 0) {
    validityStatus = 'parcialmente_derogado';
  } else if (modifications.length > 0) {
    validityStatus = 'modificado';
  }

  return {
    currentText,
    modifications: Array.from(new Set(modifications)).slice(0, 12),
    derogations: Array.from(new Set(derogations)).slice(0, 8),
    relatedJurisprudence: Array.from(new Set(relatedJurisprudence)).slice(0, 12),
    historicalVersions,
    validityStatus,
    numeralsAndParagraphs: numeralsAndParagraphs.slice(0, 35),
    legalExceptions: Array.from(new Set(legalExceptions)).slice(0, 10),
  };
}

function parseSenatePagesForLaw(
  spec: SenateLawSpec,
  pagesHtml: Array<{ fileName: string; html: string }>,
  verifiedAtIso: string
): LegalKnowledgeRecord[] {
  // Concatenate bodies while keeping source page URL per article
  const records: LegalKnowledgeRecord[] = [];
  const seenArticleKeys = new Set<string>();

  let currentTitle = 'DISPOSICIONES GENERALES';
  let currentChapter = 'CAPÍTULO ÚNICO';

  for (const { fileName, html } of pagesHtml) {
    const pageUrl = `${SENATE_BASE}${fileName}`;
    // Find the earliest actual law content marker so continuation pages (_pr001.._pr004)
    // that begin directly with an article (before any centered Title/Chapter heading) are never clipped.
    const centradoIdx = html.indexOf('<p class="centrado">');
    const bookmarkIdx = html.search(/<a[^>]+class="bookmarkaj"/i);
    let bookmarkParaIdx = -1;
    if (bookmarkIdx !== -1) {
      bookmarkParaIdx = html.lastIndexOf('<p', bookmarkIdx);
    }
    const candidates = [centradoIdx, bookmarkParaIdx].filter((idx) => idx !== -1);
    const bodyStart = candidates.length > 0 ? Math.min(...candidates) : -1;
    const contentHtml = bodyStart !== -1 ? html.slice(bodyStart) : html;

    // Extract paragraphs in document order
    const pMatches = contentHtml.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) ?? [];

    let activeArticle: {
      articleNumber: string;
      articleHeading: string;
      title: string;
      chapter: string;
      sourceUrl: string;
      lines: string[];
    } | null = null;

    const flushArticle = () => {
      if (!activeArticle) return;
      const artKey = `${spec.normType}_${spec.normNumber}_${spec.year}_art_${activeArticle.articleNumber}`;
      if (seenArticleKeys.has(artKey)) {
        activeArticle = null;
        return;
      }
      if (spec.onlyArticles && !spec.onlyArticles.has(activeArticle.articleNumber)) {
        activeArticle = null;
        return;
      }

      const rawFull = activeArticle.lines.join('\n').trim();
      if (rawFull.length < 15) {
        activeArticle = null;
        return;
      }

      seenArticleKeys.add(artKey);
      const parsed = extractSectionsFromArticleBody(rawFull);
      const fullText = parsed.currentText || rawFull;
      const sha256 = crypto
        .createHash('sha256')
        .update(`${spec.normCitation}|${activeArticle.articleNumber}|${fullText}`)
        .digest('hex');

      records.push({
        id: artKey.toLowerCase().replace(/[^a-z0-9_]/g, '_'),
        normType: spec.normType,
        normTypeLabel: spec.normTypeLabel,
        normNumber: spec.normNumber,
        year: spec.year,
        normCitation: spec.normCitation,
        title: activeArticle.title,
        chapter: activeArticle.chapter,
        articleNumber: activeArticle.articleNumber,
        articleHeading: activeArticle.articleHeading,
        fullText,
        numeralsAndParagraphs: parsed.numeralsAndParagraphs,
        legalExceptions: parsed.legalExceptions,
        issueDate: spec.issueDate,
        effectiveDate: spec.effectiveDate,
        validityStatus: parsed.validityStatus,
        modifications: parsed.modifications,
        derogations: parsed.derogations,
        relatedJurisprudence: parsed.relatedJurisprudence,
        historicalVersions: parsed.historicalVersions,
        jurisdictionScope: 'nacional',
        jurisdictionCity: 'Nacional',
        topics: inferTopicsFromText(
          `${activeArticle.title} ${activeArticle.chapter} ${activeArticle.articleHeading} ${fullText}`,
          spec.baseTopics
        ),
        officialSourceName: 'Secretaría del Senado de la República de Colombia',
        officialSourceUrl: activeArticle.sourceUrl,
        lastVerifiedAt: verifiedAtIso,
        contentSha256: sha256,
      });

      activeArticle = null;
    };

    let awaitingTitleName = false;
    let awaitingChapterName = false;

    for (const pHtml of pMatches) {
      const text = stripTagsToPlainText(pHtml);
      if (!text) continue;
      if (/^(Disposiciones analizadas por Avance Jur|Última actualización:|Ir al inicio|Siguiente|Anterior)/i.test(text)) {
        continue;
      }

      // Check Title heading
      const titleBookmark = pHtml.match(/name="(T[IÍ]TULO[^"]*)"/i);
      if (titleBookmark || /^T[IÍ]TULO\s+[IVXLCDM0-9]+/i.test(text)) {
        flushArticle();
        currentTitle = text.replace(/\s+/g, ' ').trim();
        currentChapter = 'DISPOSICIONES DEL TÍTULO';
        awaitingTitleName = text.length < 22;
        awaitingChapterName = false;
        continue;
      }

      if (awaitingTitleName && text.length < 140 && !/^CAP[IÍ]TULO/i.test(text) && !/^ART[IÍ]CULO/i.test(text)) {
        currentTitle = `${currentTitle} ${text}`.replace(/\s+/g, ' ').trim();
        awaitingTitleName = false;
        continue;
      }

      // Check Chapter heading
      const chapBookmark = pHtml.match(/name="(CAP[IÍ]TULO[^"]*)"/i);
      if (chapBookmark || /^CAP[IÍ]TULO\s+[IVXLCDM0-9]+/i.test(text)) {
        flushArticle();
        currentChapter = text.replace(/\s+/g, ' ').trim();
        awaitingChapterName = text.length < 24;
        awaitingTitleName = false;
        continue;
      }

      if (awaitingChapterName && text.length < 160 && !/^ART[IÍ]CULO/i.test(text)) {
        currentChapter = `${currentChapter} ${text}`.replace(/\s+/g, ' ').trim();
        awaitingChapterName = false;
        continue;
      }

      // Check Article start (must have bookmarkaj OR start explicitly with ARTÍCULO N)
      const artBookmark = pHtml.match(/<a[^>]+class="bookmarkaj"[^>]+name="(\d+[A-Za-z]?)"[^>]*>([\s\S]*?)<\/a>/i);
      const artRegex = /^ART[IÍ]CULO\s+(\d+[oº°]?(?:\s*[A-Z])?(?:\s*BIS)?)\s*\.?\s*([^.<\n]{0,180})/i;
      const artMatch = text.match(artRegex);

      if (artBookmark || (artMatch && !text.startsWith('ARTÍCULO') === false)) {
        // Guard against quoted articles inside <Legislación Anterior> or <Notas de Vigencia>
        const inEditorialTail =
          activeArticle !== null &&
          activeArticle.lines.some((l) =>
            l.includes('<Legislación Anterior>') || l.includes('<Notas de Vigencia>')
          );

        if (artBookmark || !inEditorialTail) {
          flushArticle();
          const rawNum = artBookmark
            ? artBookmark[1].toUpperCase()
            : (artMatch?.[1] ?? '').replace(/[oº°\s]/gi, '').toUpperCase();
          const bookmarkHeading = artBookmark ? stripTagsToPlainText(artBookmark[2]) : '';
          const headingCandidate = (bookmarkHeading || artMatch?.[0] || `ARTÍCULO ${rawNum}`)
            .replace(/\s+/g, ' ')
            .trim()
            .slice(0, 180);
          activeArticle = {
            articleNumber: rawNum || '0',
            articleHeading: headingCandidate,
            title: currentTitle,
            chapter: currentChapter,
            sourceUrl: `${pageUrl}#${encodeURIComponent(rawNum || '1')}`,
            lines: [text],
          };
          continue;
        }
      }

      if (activeArticle) {
        activeArticle.lines.push(text);
      }
    }

    flushArticle();
  }

  return records;
}

async function fetchSenatePage(fileName: string): Promise<string> {
  const url = `${SENATE_BASE}${fileName}`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'TroppaLegalIngestion/1.0 (Colombia Traffic Law RAG)' },
    signal: AbortSignal.timeout(15_000),
  });
  if (!resp.ok) {
    throw new Error(`HTTP ${resp.status} fetching ${url}`);
  }
  const buf = Buffer.from(await resp.arrayBuffer());
  return new TextDecoder('windows-1252').decode(buf);
}

async function main() {
  const verifiedAtIso = new Date().toISOString();
  const allRecords: LegalKnowledgeRecord[] = [];
  const normsSummary: LegalKnowledgeBundle['metadata']['normsSummary'] = [];

  for (const law of SENATE_LAWS) {
    console.log(`Fetching ${law.normCitation} (${law.pages.length} page(s))...`);
    const pagesHtml: Array<{ fileName: string; html: string }> = [];
    for (const fileName of law.pages) {
      const html = await fetchSenatePage(fileName);
      pagesHtml.push({ fileName, html });
    }
    const parsed = parseSenatePagesForLaw(law, pagesHtml, verifiedAtIso);
    console.log(`  -> Parsed ${parsed.length} articles from ${law.normCitation}`);
    allRecords.push(...parsed);
    normsSummary.push({
      normCitation: law.normCitation,
      normType: law.normType,
      year: law.year,
      jurisdictionCity: 'Nacional',
      articleCount: parsed.length,
      officialSourceUrl: `${SENATE_BASE}${law.pages[0]}`,
      lastVerifiedAt: verifiedAtIso,
    });
  }

  const ley769Articles = allRecords.filter((r) => r.normNumber === '769' && r.year === 2002);
  const ley769Nums = new Set(ley769Articles.map((r) => parseInt(r.articleNumber, 10)).filter(Number.isFinite));
  const missingLey769: number[] = [];
  for (let i = 1; i <= 170; i++) {
    if (!ley769Nums.has(i)) missingLey769.push(i);
  }
  console.log(`\nLey 769 de 2002 total articles indexed: ${ley769Articles.length}`);
  console.log(`Missing numeric articles 1..170: ${missingLey769.length === 0 ? 'NONE (100% COMPLETE!)' : missingLey769.join(', ')}`);

  const outDir = path.resolve(process.cwd(), 'server', 'data');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, 'colombian-traffic-law-kb.json');

  const bundle: LegalKnowledgeBundle = {
    metadata: {
      schemaVersion: '1.0',
      generatedAt: verifiedAtIso,
      lastVerifiedAt: verifiedAtIso,
      totalRecords: allRecords.length,
      ley769ArticleCount: ley769Articles.length,
      ley769Complete: missingLey769.length === 0,
      normsSummary,
      officialSourcesVerified: [
        'http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html',
        ...SENATE_LAWS.slice(1).map((l) => `${SENATE_BASE}${l.pages[0]}`),
      ],
    },
    records: allRecords,
  };

  fs.writeFileSync(outPath, JSON.stringify(bundle), 'utf8');
  const sizeKb = (fs.statSync(outPath).size / 1024).toFixed(1);
  console.log(`\nSaved centralized official legal KB to ${outPath} (${sizeKb} KB, ${allRecords.length} total articles).`);
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
