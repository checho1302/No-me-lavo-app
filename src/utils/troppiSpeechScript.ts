/**
 * Formats Troppi written responses into natural, conversational Colombian Spanish
 * speech scripts while keeping the written chat response (with full legal citations
 * and official .gov.co links) 100% intact.
 */

export interface BuildSpokenScriptOptions {
  /** True when the reply is a Colombian traffic law / rights orientation answer. */
  isLegal?: boolean;
  /** Optional structured citations from legal backend so the norm is verbally explained. */
  citations?: Array<{ normCitation: string; articleNumber?: string }>;
  /** Maximum characters for low-latency, natural conversational speech. */
  maxChars?: number;
}

const DEFAULT_MAX_SPOKEN_CHARS = 920;

const URL_REGEX = /https?:\/\/[^\s)\]]+/gi;
const LEGAL_CITE_DETECT_REGEX =
  /\b(ley\s+\d+|decreto\s+\d+|resoluci[oó]n\s+\d+|sentencia\s+[ct]-?\d+|art[ií]culo\s+\d+|c[oó]digo\s+nacional\s+de\s+tr[aá]nsito)\b/i;

function truncateAtSentenceBoundary(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const candidate = text.slice(0, maxChars);
  // Prefer ending at a full sentence boundary (period, question mark, exclamation)
  const lastSentenceEnd = Math.max(
    candidate.lastIndexOf('. '),
    candidate.lastIndexOf('? '),
    candidate.lastIndexOf('! ')
  );
  if (lastSentenceEnd >= Math.floor(maxChars * 0.45)) {
    return candidate.slice(0, lastSentenceEnd + 1).trim();
  }
  const lastComma = candidate.lastIndexOf(', ');
  if (lastComma >= Math.floor(maxChars * 0.65)) {
    return `${candidate.slice(0, lastComma).trim()}.`;
  }
  const lastSpace = candidate.lastIndexOf(' ');
  const cut = lastSpace > 0 ? candidate.slice(0, lastSpace).trim() : candidate.trim();
  return /[.!?]$/.test(cut) ? cut : `${cut}.`;
}

function expandForNaturalColombianSpeech(raw: string): string {
  let text = raw;

  // Remove raw URLs and empty parenthetical shells left behind
  text = text.replace(URL_REGEX, ' ');
  text = text.replace(/\(\s*(?:fuente|enlace|ver|oficial|consulta)?\s*[:\-–—]?\s*\)/gi, ' ');

  // Remove markdown symbols, decorative bullets, and emoji pictographs that cause robotic TTS pauses
  text = text
    .replace(/[*_`~#>]+/g, ' ')
    .replace(/[•▪◦●►▸✅❌⚠️ℹ️📋📄⚖️🚗🏍️💰📅🔔🛡️🧾🔍]/g, ' ')
    .replace(/\s*[|·]\s*/g, ', ')
    .replace(/\s*[—–]\s*/g, ', ');

  // Convert line breaks into natural conversational pauses
  text = text
    .split(/\r?\n+/)
    .map((line) => line.replace(/^\s*[-*]\s+/, '').trim())
    .filter((line) => {
      if (!line) return false;
      // Skip pure link-label lines whose URL was stripped
      if (/^(?:fuente\s+oficial|enlace\s+oficial|enlaces\s+oficiales|url|link)\s*:?\s*$/i.test(line)) {
        return false;
      }
      return true;
    })
    .map((line) => (/[.!?:;]$/.test(line) ? line : `${line}.`))
    .join(' ');

  // Natural Colombian Spanish pronunciation expansions
  const expansions: Array<[RegExp, string]> = [
    [/\bArts?\.\s*(\d+)/gi, 'artículo $1'],
    [/\bArt\.\s*/gi, 'artículo '],
    [/\bN[o°º]\.?\s*(\d+)/gi, 'número $1'],
    [/\bSMLDV\b/g, 'salarios mínimos diarios legales vigentes'],
    [/\bSMLMV\b/g, 'salarios mínimos mensuales legales vigentes'],
    [/\bRTM\b/g, 'revisión tecnomecánica'],
    [/\bSAST\b/g, 'sistema de fotodetección'],
    [/\bCDA\b/g, 'centro de diagnóstico automotor'],
    [/\bCOP\b/g, 'pesos colombianos'],
    [/\bKm\b/gi, 'kilómetros'],
    [/\bkm\/h\b/gi, 'kilómetros por hora'],
    [/\bSentencia\s+C-(\d{3,4})/gi, 'Sentencia C $1'],
    [/\bC-(\d{3,4})\b/g, 'Sentencia C $1'],
    [/\bT-(\d{3,4})\b/g, 'Sentencia T $1'],
    [/\bpar[aá]grafo\s+(\d+)/gi, 'parágrafo $1'],
    [/\bnumeral\s+(\d+)/gi, 'numeral $1'],
    [/\b(?:Ej\.|ej\.)\s*/g, 'por ejemplo, '],
  ];

  for (const [pattern, replacement] of expansions) {
    text = text.replace(pattern, replacement);
  }

  return text
    .replace(/\s+([.,;:!?])/g, '$1')
    .replace(/\.{2,}/g, '.')
    .replace(/,\s*\./g, '.')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildTroppiSpokenScript(
  writtenReply: string,
  options: BuildSpokenScriptOptions = {}
): string {
  const original = String(writtenReply || '').trim();
  if (!original) return '';

  const hadOfficialUrls = URL_REGEX.test(original);
  URL_REGEX.lastIndex = 0;

  const isLegal = Boolean(options.isLegal || LEGAL_CITE_DETECT_REGEX.test(original));
  const maxChars = Math.max(220, Math.min(1250, options.maxChars ?? DEFAULT_MAX_SPOKEN_CHARS));

  // Filter out verbose reference-list / disclaimer tails for cleaner audio while preserving legal explanation
  const lines = original.split(/\r?\n+/);
  const filteredLines: string[] = [];
  let skippingSourcesBlock = false;
  let hadCitationsBlock = false;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    if (
      /^(?:📚|⚖️|🔗)?\s*(?:fuentes?\s+oficiales?|enlaces?\s+oficiales?|normas?\s+y\s+citas|referencias?\s+normativas?|base\s+jur[ií]dica\s+citada)/i.test(
        trimmed
      )
    ) {
      skippingSourcesBlock = true;
      hadCitationsBlock = true;
      continue;
    }

    if (skippingSourcesBlock) {
      if (URL_REGEX.test(trimmed) || /^[-•*\d.)]/.test(trimmed)) {
        URL_REGEX.lastIndex = 0;
        continue;
      }
      URL_REGEX.lastIndex = 0;
      skippingSourcesBlock = false;
    }

    // Keep legal orientation disclaimer short in audio (written message still shows full version)
    if (/esta\s+orientaci[oó]n\s+es\s+informativa\s+y\s+no\s+sustituye\s+asesor[ií]a\s+jur[ií]dica/i.test(trimmed)) {
      continue;
    }

    filteredLines.push(trimmed);
  }

  let spoken = expandForNaturalColombianSpeech(filteredLines.join('\n'));

  // If legal citations were provided explicitly and aren't already mentioned verbally, prepend the key norm naturally
  if (isLegal && options.citations && options.citations.length > 0) {
    const primary = options.citations[0];
    const normMention = primary.articleNumber
      ? `el artículo ${primary.articleNumber} de ${primary.normCitation}`
      : primary.normCitation;
    if (
      primary.normCitation &&
      !spoken.toLowerCase().includes(primary.normCitation.toLowerCase())
    ) {
      spoken = `De acuerdo con ${normMention}, ${spoken.charAt(0).toLowerCase()}${spoken.slice(1)}`;
    }
  }

  const legalClosing =
    isLegal && (hadOfficialUrls || hadCitationsBlock || (options.citations?.length ?? 0) > 0)
      ? ' En el chat te dejé las citas completas y los enlaces oficiales para que los consultes.'
      : '';

  const bodyBudget = Math.max(180, maxChars - legalClosing.length);
  const trimmedBody = truncateAtSentenceBoundary(spoken, bodyBudget);

  if (!trimmedBody) return '';
  return `${trimmedBody}${legalClosing}`.replace(/\s+/g, ' ').trim();
}
