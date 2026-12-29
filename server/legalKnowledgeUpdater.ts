import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  OFFICIAL_COLOMBIAN_LEGAL_DOMAINS,
  type LegalUpdateCheckRecord,
} from '../src/utils/troppiLegalTypes.ts';

export interface OfficialMonitoredSource {
  id: string;
  label: string;
  url: string;
  jurisdictionCity: string;
}

export const OFFICIAL_MONITORED_LEGAL_SOURCES: OfficialMonitoredSource[] = [
  {
    id: 'senado_ley_769_2002',
    label: 'Secretaría del Senado · Ley 769 de 2002 (CNT)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_1383_2010',
    label: 'Secretaría del Senado · Ley 1383 de 2010',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_1383_2010.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_1696_2013',
    label: 'Secretaría del Senado · Ley 1696 de 2013 (Alcoholemia)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_1696_2013.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_1843_2017',
    label: 'Secretaría del Senado · Ley 1843 de 2017 (Fotodetección SAST)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_1843_2017.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_2161_2021',
    label: 'Secretaría del Senado · Ley 2161 de 2021 (SOAT y Choques Simples)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_2161_2021.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_2251_2022',
    label: 'Secretaría del Senado · Ley 2251 de 2022 (Ley Julián Esteban)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_2251_2022.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'senado_ley_2486_2025',
    label: 'Secretaría del Senado · Ley 2486 de 2025 (Movilidad Eléctrica Liviana)',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_2486_2025.html',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'corte_c038_2020',
    label: 'Corte Constitucional · Sentencia C-038 de 2020',
    url: 'https://www.corteconstitucional.gov.co/relatoria/2020/C-038-20.htm',
    jurisdictionCity: 'Nacional',
  },
  {
    id: 'corte_c321_2022',
    label: 'Corte Constitucional · Sentencia C-321 de 2022',
    url: 'https://www.corteconstitucional.gov.co/relatoria/2022/C-321-22.htm',
    jurisdictionCity: 'Nacional',
  },
];

interface PersistedUpdateState {
  lastRunAt: string | null;
  sources: Record<
    string,
    {
      etag: string | null;
      lastModified: string | null;
      contentSha256: string | null;
      lastVerifiedAt: string | null;
      pendingHumanVerification: boolean;
      lastRecord: LegalUpdateCheckRecord;
    }
  >;
  history: LegalUpdateCheckRecord[];
}

/**
 * Strict SSRF allowlist validator: only allows official Colombian .gov.co legal repositories.
 * Blocks localhost, private IP ranges, raw IP literals, non-HTTP(S) schemes, and arbitrary third-party hosts.
 */
export function assertAllowedOfficialLegalUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('URL oficial inválida.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`Protocolo no permitido para fuente legal oficial: ${parsed.protocol}`);
  }
  const host = parsed.hostname.toLowerCase();
  // Reject IPv4 / IPv6 literals and localhost explicitly
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(host) || host.includes(':') || host === 'localhost') {
    throw new Error(`Host numérico o local bloqueado: ${host}`);
  }
  const allowed = OFFICIAL_COLOMBIAN_LEGAL_DOMAINS.some(
    (domain) => host === domain || host.endsWith(`.${domain}`)
  );
  if (!allowed) {
    throw new Error(`Dominio no autorizado para actualización jurídica oficial: ${host}`);
  }
  return parsed;
}

export class LegalKnowledgeUpdater {
  private readonly statePath: string;
  private state: PersistedUpdateState;
  private readonly fetchImpl: typeof fetch;
  private checkInProgress = false;

  constructor(options?: { statePath?: string; fetchImpl?: typeof fetch }) {
    this.statePath =
      options?.statePath ??
      path.resolve(process.cwd(), '.troppa-data', 'legal-update-history.json');
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.state = this.loadState();
  }

  private loadState(): PersistedUpdateState {
    try {
      if (fs.existsSync(this.statePath)) {
        const raw = fs.readFileSync(this.statePath, 'utf8');
        const parsed = JSON.parse(raw) as PersistedUpdateState;
        if (parsed && typeof parsed === 'object' && parsed.sources) {
          return parsed;
        }
      }
    } catch {
      // Ignore corrupt cache and start clean without wiping KB
    }
    return { lastRunAt: null, sources: {}, history: [] };
  }

  private persistState(): void {
    try {
      fs.mkdirSync(path.dirname(this.statePath), { recursive: true });
      fs.writeFileSync(this.statePath, JSON.stringify(this.state, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only test containers
    }
  }

  public getStatusSummary(): {
    lastRunAt: string | null;
    monitoredCount: number;
    pendingVerificationCount: number;
    unreachableCount: number;
    staleSourceWarning: string | null;
    recentChecks: LegalUpdateCheckRecord[];
  } {
    const entries = Object.values(this.state.sources);
    const pendingVerificationCount = entries.filter((e) => e.pendingHumanVerification).length;
    const unreachableEntries = entries.filter((e) => e.lastRecord?.status === 'unreachable');

    let staleSourceWarning: string | null = null;
    if (unreachableEntries.length > 0) {
      staleSourceWarning = `No fue posible contactar ${unreachableEntries.length} fuente(s) oficial(es) en la última verificación; se conserva intacta la última versión normativa verificada.`;
    } else if (pendingVerificationCount > 0) {
      staleSourceWarning = `Se detectaron cambios en ${pendingVerificationCount} fuente(s) oficial(es) pendientes de validación normativa antes de sustituir la versión vigente.`;
    }

    return {
      lastRunAt: this.state.lastRunAt,
      monitoredCount: OFFICIAL_MONITORED_LEGAL_SOURCES.length,
      pendingVerificationCount,
      unreachableCount: unreachableEntries.length,
      staleSourceWarning,
      recentChecks: this.state.history.slice(0, 20),
    };
  }

  /**
   * Checks a single official .gov.co URL safely (SSRF-allowlisted).
   * NEVER auto-overwrites verified KB articles — marks `pendingHumanVerification: true` if change is detected.
   * If unreachable, preserves the last verified record and emits an explicit warning.
   */
  public async verifyOfficialSource(source: OfficialMonitoredSource): Promise<LegalUpdateCheckRecord> {
    const checkedAt = new Date().toISOString();
    const safeUrl = assertAllowedOfficialLegalUrl(source.url);
    const previous = this.state.sources[source.id];

    try {
      // Use lightweight HEAD first; if HEAD is not supported (405), fall back to bounded GET
      let resp = await this.fetchImpl(safeUrl.toString(), {
        method: 'HEAD',
        headers: { 'User-Agent': 'TroppaLegalVerifier/1.0 (+Colombia Traffic Law)' },
        signal: AbortSignal.timeout(8_000),
      });

      if (resp.status === 405 || resp.status === 501) {
        resp = await this.fetchImpl(safeUrl.toString(), {
          method: 'GET',
          headers: { 'User-Agent': 'TroppaLegalVerifier/1.0 (+Colombia Traffic Law)' },
          signal: AbortSignal.timeout(10_000),
        });
      }

      if (!resp.ok) {
        const unreachableRecord: LegalUpdateCheckRecord = {
          sourceUrl: safeUrl.toString(),
          checkedAt,
          httpStatus: resp.status,
          status: 'unreachable',
          etag: previous?.etag ?? null,
          lastModified: previous?.lastModified ?? null,
          contentSha256: previous?.contentSha256 ?? null,
          changeDetected: false,
          pendingHumanVerification: previous?.pendingHumanVerification ?? false,
          note: `La fuente oficial ${source.label} respondió HTTP ${resp.status}. Se conserva la última versión verificada sin modificaciones.`,
        };
        this.recordResult(source.id, unreachableRecord, previous);
        return unreachableRecord;
      }

      const etag = resp.headers.get('etag');
      const lastModified = resp.headers.get('last-modified');
      const contentLength = resp.headers.get('content-length');
      const fingerprint = crypto
        .createHash('sha256')
        .update(`${etag ?? ''}|${lastModified ?? ''}|${contentLength ?? ''}`)
        .digest('hex');

      const hasPreviousBaseline = Boolean(previous?.contentSha256);
      const changed =
        hasPreviousBaseline &&
        ((etag && previous?.etag && etag !== previous.etag) ||
          (lastModified && previous?.lastModified && lastModified !== previous.lastModified) ||
          fingerprint !== previous?.contentSha256);

      const record: LegalUpdateCheckRecord = {
        sourceUrl: safeUrl.toString(),
        checkedAt,
        httpStatus: resp.status,
        status: changed ? 'changed_pending_verification' : 'unchanged',
        etag,
        lastModified,
        contentSha256: fingerprint,
        changeDetected: Boolean(changed),
        pendingHumanVerification: Boolean(changed) || Boolean(previous?.pendingHumanVerification),
        note: changed
          ? `Se detectó actualización en ${source.label}. Marcada para validación de autenticidad y vigencia antes de reemplazar la versión histórica.`
          : `Fuente oficial ${source.label} verificada sin cambios normativos pendientes.`,
      };

      this.recordResult(source.id, record, previous);
      return record;
    } catch (err) {
      const unreachableRecord: LegalUpdateCheckRecord = {
        sourceUrl: safeUrl.toString(),
        checkedAt,
        httpStatus: null,
        status: 'unreachable',
        etag: previous?.etag ?? null,
        lastModified: previous?.lastModified ?? null,
        contentSha256: previous?.contentSha256 ?? null,
        changeDetected: false,
        pendingHumanVerification: previous?.pendingHumanVerification ?? false,
        note: `No fue posible conectar con ${source.label} (${err instanceof Error ? err.message : 'timeout'}). Se mantiene la última versión verificada.`,
      };
      this.recordResult(source.id, unreachableRecord, previous);
      return unreachableRecord;
    }
  }

  private recordResult(
    sourceId: string,
    record: LegalUpdateCheckRecord,
    previous?: PersistedUpdateState['sources'][string]
  ): void {
    this.state.sources[sourceId] = {
      etag: record.etag ?? previous?.etag ?? null,
      lastModified: record.lastModified ?? previous?.lastModified ?? null,
      contentSha256: record.contentSha256 ?? previous?.contentSha256 ?? null,
      lastVerifiedAt: record.status !== 'unreachable' ? record.checkedAt : previous?.lastVerifiedAt ?? null,
      pendingHumanVerification: record.pendingHumanVerification,
      lastRecord: record,
    };
    this.state.history.unshift(record);
    if (this.state.history.length > 100) {
      this.state.history = this.state.history.slice(0, 100);
    }
  }

  public async checkOfficialSources(
    sources: OfficialMonitoredSource[] = OFFICIAL_MONITORED_LEGAL_SOURCES
  ): Promise<{
    checkedAt: string;
    results: LegalUpdateCheckRecord[];
    summary: ReturnType<LegalKnowledgeUpdater['getStatusSummary']>;
  }> {
    if (this.checkInProgress) {
      return {
        checkedAt: this.state.lastRunAt ?? new Date().toISOString(),
        results: this.state.history.slice(0, sources.length),
        summary: this.getStatusSummary(),
      };
    }

    this.checkInProgress = true;
    try {
      const results: LegalUpdateCheckRecord[] = [];
      for (const src of sources) {
        const rec = await this.verifyOfficialSource(src);
        results.push(rec);
      }
      const checkedAt = new Date().toISOString();
      this.state.lastRunAt = checkedAt;
      this.persistState();
      return {
        checkedAt,
        results,
        summary: this.getStatusSummary(),
      };
    } finally {
      this.checkInProgress = false;
    }
  }
}

export const legalKnowledgeUpdater = new LegalKnowledgeUpdater();
