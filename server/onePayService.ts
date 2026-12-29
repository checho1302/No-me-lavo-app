import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isValidSafeHttpsUrl,
  mapOnePayStatusToCanonical,
  type OnePayEnvironment,
  type OnePayGatewayConfig,
  type OnePayMethodKey,
  type OnePayPaymentMethodOption,
  type OnePayPaymentStatus,
  type OnePayTransactionRecord,
} from '../src/utils/onePayTypes.ts';
import {
  decryptSensitiveValue,
  encryptSensitiveValue,
} from './vehicleSecurity.ts';
import {
  performanceMonitor,
  productionAuditTrail,
} from './productionObservability.ts';

/**
 * Official One Pay Colombia REST API integration (https://docs.onepay.la).
 *
 * Verified Official Endpoints:
 * - Base URL: https://api.onepay.la (shared across sandbox sk_test_... and live sk_live_...)
 * - Auth Header: Authorization: Bearer <ONEPAY_API_KEY>
 * - Create Payment: POST /v1/payments (with x-idempotency header)
 * - Query Payment:  GET  /v1/payments/{payment_id}
 * - Cancel Charge:  POST /v1/charges/{charge_id}/cancel (when status is created/processing)
 * - Webhook Verify: HMAC-SHA256 over raw body in `signature` header + `x-webhook-token` header
 *
 * Security & Integrity Guarantees:
 * - Never fabricates One Pay responses, approvals, or credentials.
 * - Defaults to sandbox mode; blocks live `sk_live_` keys unless ONEPAY_ENVIRONMENT=production AND ONEPAY_ALLOW_LIVE=true.
 * - Never stores card PANs, CVV codes, or bank credentials.
 * - Prevents duplicate charges via deterministic idempotency keys & active order checks.
 */

export const ONEPAY_OFFICIAL_BASE_URL = 'https://api.onepay.la';
export const DEFAULT_PREMIUM_HISTORY_PRICE_COP = 29_900;

const DATA_DIR = path.resolve(process.cwd(), '.troppa-data');
const LEDGER_FILE = path.resolve(DATA_DIR, 'onepay-transactions.json');
const MAX_LEDGER_RECORDS = 2000;
const DEFAULT_PAYMENT_TTL_HOURS = 24;
const ONEPAY_HTTP_TIMEOUT_MS = 12_000;
const ONEPAY_MAX_TRANSIENT_RETRIES = 2;

interface PersistedLedgerPayload {
  version: 1 | 2;
  transactions: OnePayTransactionRecord[];
  processedWebhookEventIds: string[];
}

interface EncryptedLedgerEnvelope {
  version: 2;
  encrypted: string;
}

interface OnePayResolvedEnv {
  apiKey: string;
  apiBaseUrl: string;
  environment: OnePayEnvironment;
  configured: boolean;
  liveModeBlockedBySafetyGuard: boolean;
  webhookSecret: string;
  webhookToken: string;
  webhookConfigured: boolean;
  premiumHistoryPriceCop: number;
  allows: Record<OnePayMethodKey, boolean>;
  configurationMessage: string | null;
}

function resolveAllowedBaseUrl(rawUrl: string | undefined): string {
  const candidate = (rawUrl || ONEPAY_OFFICIAL_BASE_URL).trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(candidate);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'api.onepay.la' || parsed.hostname.endsWith('.onepay.la'))
    ) {
      return `${parsed.protocol}//${parsed.host}`;
    }
  } catch {
    // fall through to official default
  }
  return ONEPAY_OFFICIAL_BASE_URL;
}

function parseAllowsFromEnv(raw: string | undefined): Record<OnePayMethodKey, boolean> {
  if (!raw || !raw.trim()) {
    return { cards: true, pse: true, wallets: true, breb: true };
  }
  const tokens = new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  return {
    cards: tokens.has('cards') || tokens.has('card') || tokens.has('tarjetas'),
    pse: tokens.has('pse'),
    wallets: tokens.has('wallets') || tokens.has('billeteras'),
    breb: tokens.has('breb') || tokens.has('bank_transfer') || tokens.has('transferencias'),
  };
}

function parseConfiguredPriceCop(raw: string | undefined): number {
  const num = Number(raw);
  if (Number.isFinite(num) && num >= 1000 && num <= 50_000_000) {
    return Math.round(num);
  }
  return DEFAULT_PREMIUM_HISTORY_PRICE_COP;
}

export function resolveOnePayEnvironment(
  env: NodeJS.ProcessEnv = process.env
): OnePayResolvedEnv {
  const apiKey = String(env.ONEPAY_API_KEY ?? '').trim();
  const webhookSecret = String(env.ONEPAY_WEBHOOK_SECRET ?? '').trim();
  const webhookToken = String(env.ONEPAY_WEBHOOK_TOKEN ?? '').trim();
  const requestedEnv = String(env.ONEPAY_ENVIRONMENT ?? 'sandbox')
    .trim()
    .toLowerCase();
  const allowLive = String(env.ONEPAY_ALLOW_LIVE ?? 'false')
    .trim()
    .toLowerCase() === 'true';

  const isLiveKey = apiKey.startsWith('sk_live_');
  const isTestKey = apiKey.startsWith('sk_test_');
  const environment: OnePayEnvironment =
    isLiveKey || (requestedEnv === 'production' && allowLive && !isTestKey)
      ? 'production'
      : 'sandbox';

  // Safety guard: enforce sandbox testing before enabling live transactions
  const liveModeBlockedBySafetyGuard =
    isLiveKey && !(requestedEnv === 'production' && allowLive);

  const configured = apiKey.length >= 12 && !liveModeBlockedBySafetyGuard;
  const webhookConfigured = webhookSecret.length >= 8 && webhookToken.length >= 8;

  let configurationMessage: string | null = null;
  if (!apiKey) {
    configurationMessage =
      'One Pay aún no tiene credenciales configuradas en el servidor. Configura ONEPAY_API_KEY (sk_test_... para ambiente de pruebas), ONEPAY_WEBHOOK_SECRET y ONEPAY_WEBHOOK_TOKEN en Secrets.';
  } else if (liveModeBlockedBySafetyGuard) {
    configurationMessage =
      'Se detectó una llave de producción (sk_live_) pero el modo seguro de pruebas está activo. Valida primero en sandbox o habilita explícitamente ONEPAY_ENVIRONMENT=production y ONEPAY_ALLOW_LIVE=true.';
  }

  return {
    apiKey,
    apiBaseUrl: resolveAllowedBaseUrl(env.ONEPAY_API_BASE_URL),
    environment,
    configured,
    liveModeBlockedBySafetyGuard,
    webhookSecret,
    webhookToken,
    webhookConfigured,
    premiumHistoryPriceCop: parseConfiguredPriceCop(env.ONEPAY_PREMIUM_HISTORY_PRICE_COP),
    allows: parseAllowsFromEnv(env.ONEPAY_ALLOWED_METHODS),
    configurationMessage,
  };
}

export function buildOnePayGatewayConfig(
  env: NodeJS.ProcessEnv = process.env
): OnePayGatewayConfig {
  const resolved = resolveOnePayEnvironment(env);
  const supportedMethods: OnePayPaymentMethodOption[] = [
    {
      id: 'credit_card',
      label: 'Tarjetas de crédito',
      description: 'Visa, Mastercard y American Express procesadas en One Pay',
      onePayAllowsKey: 'cards',
      enabled: resolved.allows.cards,
    },
    {
      id: 'debit_card',
      label: 'Tarjetas débito',
      description: 'Tarjetas débito habilitadas para compras en línea',
      onePayAllowsKey: 'cards',
      enabled: resolved.allows.cards,
    },
    {
      id: 'pse',
      label: 'PSE',
      description: 'Débito bancario directo con entidades financieras de Colombia',
      onePayAllowsKey: 'pse',
      enabled: resolved.allows.pse,
    },
    {
      id: 'digital_wallets',
      label: 'Billeteras digitales',
      description: 'Nequi, Daviplata y billeteras habilitadas en la cuenta comercial',
      onePayAllowsKey: 'wallets',
      enabled: resolved.allows.wallets,
    },
    {
      id: 'bank_transfer',
      label: 'Transferencias bancarias (Bre-B)',
      description: 'Transferencias inmediatas y rieles bancarios autorizados',
      onePayAllowsKey: 'breb',
      enabled: resolved.allows.breb,
    },
    {
      id: 'other_authorized',
      label: 'Otros métodos autorizados',
      description: 'Métodos adicionales activos en la cuenta comercial de One Pay',
      onePayAllowsKey: 'account_default',
      enabled: true,
    },
  ];

  return {
    gateway: 'onepay',
    gatewayLabel: 'One Pay',
    docsUrl: 'https://docs.onepay.la',
    apiBaseUrl: resolved.apiBaseUrl,
    environment: resolved.environment,
    configured: resolved.configured,
    webhookConfigured: resolved.webhookConfigured,
    liveModeBlockedBySafetyGuard: resolved.liveModeBlockedBySafetyGuard,
    currency: 'COP',
    products: {
      historial_vehicular_premium: {
        code: 'historial_vehicular_premium',
        title: 'Historial Vehicular Premium Troppa',
        description:
          'Consulta consolidada autorizada (PlacAPI + Verifik), 16 secciones, línea de tiempo cronológica e informe PDF corporativo descargable.',
        priceCop: resolved.premiumHistoryPriceCop,
        currency: 'COP',
      },
    },
    allows: resolved.allows,
    supportedMethods,
    configurationMessage: resolved.configurationMessage,
  };
}

/**
 * Constant-time string comparison using crypto.timingSafeEqual.
 */
function safeTimingEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Verifies official One Pay webhook authenticity per https://docs.onepay.la:
 * - `signature` header: HMAC-SHA256 hex digest of raw request body using ONEPAY_WEBHOOK_SECRET
 * - `x-webhook-token` header: constant-time equality with ONEPAY_WEBHOOK_TOKEN
 */
export function verifyOnePayWebhookSignature(params: {
  rawBody: Buffer;
  signatureHeader: string | undefined;
  webhookTokenHeader: string | undefined;
  webhookSecret?: string;
  webhookToken?: string;
}): { valid: boolean; reason?: string } {
  const secret = (params.webhookSecret ?? process.env.ONEPAY_WEBHOOK_SECRET ?? '').trim();
  const expectedToken = (params.webhookToken ?? process.env.ONEPAY_WEBHOOK_TOKEN ?? '').trim();

  if (!secret || !expectedToken) {
    return { valid: false, reason: 'webhook_secrets_not_configured' };
  }
  const incomingToken = String(params.webhookTokenHeader ?? '').trim();
  const incomingSig = String(params.signatureHeader ?? '')
    .trim()
    .replace(/^sha256=/i, '');

  if (!incomingToken || !incomingSig) {
    return { valid: false, reason: 'missing_signature_headers' };
  }

  const expectedSig = crypto
    .createHmac('sha256', secret)
    .update(params.rawBody)
    .digest('hex');

  const tokenOk = safeTimingEqual(incomingToken, expectedToken);
  const sigOk = safeTimingEqual(incomingSig.toLowerCase(), expectedSig.toLowerCase());

  if (!tokenOk || !sigOk) {
    return { valid: false, reason: 'invalid_webhook_signature' };
  }
  return { valid: true };
}

function formatOnePayExpirationDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}`;
}

function generateUniqueTransactionId(plate: string): string {
  const cleanPlate = plate.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'VEH';
  const rand = crypto.randomBytes(4).toString('hex').toUpperCase();
  const ts = Date.now().toString(36).toUpperCase();
  return `TRP-OP-${cleanPlate}-${ts}-${rand}`;
}

function generateReceiptNumber(transactionId: string): string {
  const suffix = transactionId.replace(/[^A-Z0-9]/g, '').slice(-8);
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `REC-${ymd}-${suffix}`;
}

function normalizeColombianPlateStrict(raw: string): string | null {
  const cleaned = String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .trim();
  return /^[A-Z]{3}[0-9]{2}[A-Z0-9]?$/.test(cleaned) ? cleaned : null;
}

function sanitizeOptionalPhone(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const digits = raw.replace(/[^0-9+]/g, '').trim();
  if (digits.length < 10 || digits.length > 15) return undefined;
  return digits.startsWith('+') ? digits : `+57${digits.replace(/^57/, '')}`;
}

function extractOnePayObject(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object') return {};
  const obj = raw as Record<string, unknown>;
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return obj.data as Record<string, unknown>;
  }
  return obj;
}

function extractPaymentLinkFromOnePay(obj: Record<string, unknown>): string | null {
  const candidates = [
    obj.payment_link,
    obj.paymentLink,
    obj.checkout_url,
    obj.checkoutUrl,
    obj.url,
    obj.link,
  ];
  for (const c of candidates) {
    if (isValidSafeHttpsUrl(c)) return c.trim();
  }
  return null;
}

function extractPaymentMethodFromOnePay(obj: Record<string, unknown>): string {
  const candidates = [
    obj.payment_method,
    obj.paymentMethod,
    obj.method,
    obj.channel,
    obj.instrument,
    (obj.charge as Record<string, unknown> | undefined)?.payment_method,
    (obj.charge as Record<string, unknown> | undefined)?.method,
  ];
  for (const c of candidates) {
    if (typeof c === 'string' && c.trim().length > 0 && c.trim().length <= 48) {
      // Strictly never accept numeric sequences that look like card numbers
      if (/\d{6,}/.test(c)) continue;
      return c.trim().toLowerCase();
    }
  }
  return 'onepay_omnichannel';
}

export type FetchLike = typeof fetch;

export class OnePayService {
  private transactions = new Map<string, OnePayTransactionRecord>();
  private processedWebhookEventIds = new Set<string>();
  private inFlightCreateByKey = new Map<string, Promise<CreateOnePayOrderResult>>();
  private ledgerPath: string;
  private fetchImpl: FetchLike;

  constructor(options?: { ledgerPath?: string; fetchImpl?: FetchLike }) {
    this.ledgerPath = options?.ledgerPath ?? LEDGER_FILE;
    this.fetchImpl = options?.fetchImpl ?? fetch;
    this.loadLedgerFromDisk();
  }

  private async fetchWithTimeoutAndRetry(
    url: string,
    init: RequestInit,
    maxRetries = ONEPAY_MAX_TRANSIENT_RETRIES
  ): Promise<Response> {
    let lastError: unknown = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      const startNs = process.hrtime.bigint();
      try {
        const resp = await this.fetchImpl(url, {
          ...init,
          signal: init.signal ?? AbortSignal.timeout(ONEPAY_HTTP_TIMEOUT_MS),
        });
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        const isTransient = resp.status === 429 || (resp.status >= 502 && resp.status <= 504);
        performanceMonitor.recordProviderCall({
          provider: 'onepay',
          ok: resp.ok,
          durationMs: elapsedMs,
        });
        if (!isTransient || attempt === maxRetries) {
          return resp;
        }
      } catch (err) {
        lastError = err;
        const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1_000_000;
        performanceMonitor.recordProviderCall({
          provider: 'onepay',
          ok: false,
          durationMs: elapsedMs,
        });
        if (attempt === maxRetries) {
          throw err;
        }
      }
      // Exponential backoff (150ms, 350ms) for safe idempotent retries
      await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
    }
    throw lastError instanceof Error ? lastError : new Error('One Pay network error');
  }

  private loadLedgerFromDisk(): void {
    try {
      const resolved = path.resolve(this.ledgerPath);
      const expectedDir = path.dirname(resolved);
      if (!resolved.startsWith(expectedDir + path.sep)) return;
      if (!fs.existsSync(resolved)) return;
      const rawObj = JSON.parse(fs.readFileSync(resolved, 'utf8')) as
        | Partial<EncryptedLedgerEnvelope>
        | Partial<PersistedLedgerPayload>;
      let parsed: Partial<PersistedLedgerPayload> = {};
      if (
        rawObj &&
        typeof rawObj === 'object' &&
        'encrypted' in rawObj &&
        typeof rawObj.encrypted === 'string'
      ) {
        const decrypted = decryptSensitiveValue(rawObj.encrypted);
        parsed = decrypted ? (JSON.parse(decrypted) as Partial<PersistedLedgerPayload>) : {};
      } else {
        parsed = rawObj as Partial<PersistedLedgerPayload>;
      }
      if (Array.isArray(parsed.transactions)) {
        for (const tx of parsed.transactions.slice(-MAX_LEDGER_RECORDS)) {
          if (tx && typeof tx.transactionId === 'string' && typeof tx.uid === 'string') {
            this.transactions.set(tx.transactionId, tx);
          }
        }
      }
      if (Array.isArray(parsed.processedWebhookEventIds)) {
        for (const id of parsed.processedWebhookEventIds.slice(-MAX_LEDGER_RECORDS)) {
          if (typeof id === 'string' && id) {
            this.processedWebhookEventIds.add(id);
          }
        }
      }
    } catch {
      // Non-fatal: start with empty in-memory ledger
    }
  }

  private saveLedgerToDisk(): void {
    try {
      const resolved = path.resolve(this.ledgerPath);
      const dir = path.dirname(resolved);
      if (!resolved.startsWith(dir + path.sep)) return;
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      const list = Array.from(this.transactions.values())
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .slice(0, MAX_LEDGER_RECORDS);
      const payload: PersistedLedgerPayload = {
        version: 2,
        transactions: list,
        processedWebhookEventIds: Array.from(this.processedWebhookEventIds).slice(-MAX_LEDGER_RECORDS),
      };
      // AES-256-GCM encryption at rest (Ley 1581 & payment metadata protection)
      const sealed: EncryptedLedgerEnvelope = {
        version: 2,
        encrypted: encryptSensitiveValue(JSON.stringify(payload)),
      };
      const tmpPath = `${resolved}.tmp`;
      fs.writeFileSync(tmpPath, JSON.stringify(sealed), 'utf8');
      fs.renameSync(tmpPath, resolved);
    } catch {
      // Non-fatal
    }
  }

  getConfig(env: NodeJS.ProcessEnv = process.env): OnePayGatewayConfig {
    return buildOnePayGatewayConfig(env);
  }

  listTransactionsForUid(uid: string, plate?: string): OnePayTransactionRecord[] {
    const cleanPlate = plate ? normalizeColombianPlateStrict(plate) : null;
    return Array.from(this.transactions.values())
      .filter((tx) => tx.uid === uid && (!cleanPlate || tx.plate === cleanPlate))
      .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  }

  getTransactionForUid(uid: string, transactionId: string): OnePayTransactionRecord | null {
    const tx = this.transactions.get(transactionId);
    if (!tx || tx.uid !== uid) return null;
    return tx;
  }

  findByOnePayPaymentId(onepayPaymentId: string): OnePayTransactionRecord | null {
    for (const tx of this.transactions.values()) {
      if (tx.onepayPaymentId && tx.onepayPaymentId === onepayPaymentId) {
        return tx;
      }
    }
    return null;
  }

  /**
   * Prevents duplicate charges:
   * - Reuses an already-approved unfulfilled transaction for (uid, plate) instead of charging again.
   * - Reuses an active non-expired pending One Pay checkout link for (uid, plate) instead of spawning duplicate cobros.
   */
  findReusableActiveTransaction(uid: string, plate: string): OnePayTransactionRecord | null {
    const now = Date.now();
    const candidates = this.listTransactionsForUid(uid, plate);

    // 1. Approved transaction not yet fulfilled -> never charge twice!
    const approvedUnfulfilled = candidates.find(
      (tx) => tx.status === 'aprobado' && !tx.fulfilledReportId
    );
    if (approvedUnfulfilled) return approvedUnfulfilled;

    // 2. Active non-expired pending checkout -> reuse same payment_link & transactionId
    const activePending = candidates.find((tx) => {
      if (tx.status !== 'pendiente' || !tx.paymentLink) return false;
      if (tx.expiresAt && Date.parse(tx.expiresAt) <= now) return false;
      return true;
    });
    return activePending ?? null;
  }

  /**
   * Creates a real One Pay payment checkout via official `POST https://api.onepay.la/v1/payments`.
   * Enforces backend-authoritative pricing, idempotency (`x-idempotency`), and duplicate charge prevention.
   */
  async createPremiumHistoryPayment(params: {
    uid: string;
    email?: string | null;
    phone?: string | null;
    plate: string;
    vehicleId?: string;
    preferredMethod?: string;
    forceNewOrder?: boolean;
    env?: NodeJS.ProcessEnv;
  }): Promise<CreateOnePayOrderResult> {
    const cleanPlate = normalizeColombianPlateStrict(params.plate);
    if (!cleanPlate) {
      return {
        ok: false,
        statusCode: 400,
        errorCode: 'invalid_plate',
        message: 'Ingresa una placa colombiana válida antes de iniciar el pago.',
      };
    }

    const dedupeKey = `${params.uid}::${cleanPlate}::historial_vehicular_premium`;
    const inFlight = this.inFlightCreateByKey.get(dedupeKey);
    if (inFlight) {
      return inFlight;
    }

    const work = this.executeCreatePayment({
      ...params,
      cleanPlate,
    }).finally(() => {
      this.inFlightCreateByKey.delete(dedupeKey);
    });
    this.inFlightCreateByKey.set(dedupeKey, work);
    return work;
  }

  private async executeCreatePayment(params: {
    uid: string;
    email?: string | null;
    phone?: string | null;
    cleanPlate: string;
    vehicleId?: string;
    preferredMethod?: string;
    forceNewOrder?: boolean;
    env?: NodeJS.ProcessEnv;
  }): Promise<CreateOnePayOrderResult> {
    const resolved = resolveOnePayEnvironment(params.env ?? process.env);

    // ALWAYS prevent double-charging when an approved unfulfilled payment already exists for (uid, plate),
    // even if the client passed forceNewOrder: true!
    const existingForPlate = this.listTransactionsForUid(params.uid, params.cleanPlate);
    const approvedUnfulfilled = existingForPlate.find(
      (tx) => tx.status === 'aprobado' && !tx.fulfilledReportId
    );
    if (approvedUnfulfilled) {
      return {
        ok: true,
        statusCode: 200,
        reusedExisting: true,
        transaction: approvedUnfulfilled,
        message:
          'Ya tienes un pago aprobado para esta placa pendiente de generar el informe. No se realizará ningún cobro adicional.',
      };
    }

    // Prevent duplicate pending charges unless caller explicitly replaces an active pending order
    if (!params.forceNewOrder) {
      const reusable = this.findReusableActiveTransaction(params.uid, params.cleanPlate);
      if (reusable) {
        return {
          ok: true,
          statusCode: 200,
          reusedExisting: true,
          transaction: reusable,
          message:
            'Recuperamos tu orden de pago activa en One Pay para evitar cobros duplicados.',
        };
      }
    }

    if (!resolved.configured) {
      return {
        ok: false,
        statusCode: 503,
        errorCode: resolved.liveModeBlockedBySafetyGuard
          ? 'live_mode_blocked_safety_guard'
          : 'payment_gateway_not_configured',
        message:
          resolved.configurationMessage ||
          'La pasarela One Pay aún no tiene credenciales activas en el servidor.',
      };
    }

    const now = new Date();
    const nowIso = now.toISOString();
    const expiresDate = new Date(now.getTime() + DEFAULT_PAYMENT_TTL_HOURS * 3_600_000);
    const expiresIso = expiresDate.toISOString();
    const transactionId = generateUniqueTransactionId(params.cleanPlate);
    const idempotencyKey = `troppa_${transactionId}`;
    const amountCop = resolved.premiumHistoryPriceCop;
    const productTitle = `Historial Vehicular Premium Troppa - ${params.cleanPlate}`;

    const requestBody: Record<string, unknown> = {
      amount: amountCop,
      currency: 'COP',
      title: productTitle,
      reference: transactionId,
      expiration_date: formatOnePayExpirationDate(expiresDate),
      allows: { ...resolved.allows },
    };

    const cleanEmail = typeof params.email === 'string' ? params.email.trim().slice(0, 120) : '';
    if (cleanEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      requestBody.email = cleanEmail;
    }
    const cleanPhone = sanitizeOptionalPhone(params.phone);
    if (cleanPhone) {
      requestBody.phone = cleanPhone;
    }

    try {
      const response = await this.fetchWithTimeoutAndRetry(`${resolved.apiBaseUrl}/v1/payments`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resolved.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-idempotency': idempotencyKey,
        },
        body: JSON.stringify(requestBody),
      });

      const rawText = await response.text();
      let parsedJson: unknown = {};
      try {
        parsedJson = rawText ? JSON.parse(rawText) : {};
      } catch {
        parsedJson = {};
      }

      if (!response.ok) {
        const errObj = parsedJson as Record<string, unknown>;
        const upstreamMsg =
          (typeof errObj.message === 'string' && errObj.message) ||
          (typeof errObj.error === 'string' && errObj.error) ||
          `One Pay respondió con código HTTP ${response.status}.`;
        return {
          ok: false,
          statusCode: response.status >= 400 && response.status < 500 ? response.status : 502,
          errorCode: 'onepay_upstream_error',
          message: `No fue posible crear el cobro en One Pay: ${upstreamMsg.slice(0, 180)}`,
        };
      }

      const data = extractOnePayObject(parsedJson);
      const onepayPaymentId =
        typeof data.id === 'string' && data.id.trim()
          ? data.id.trim().slice(0, 100)
          : typeof data.payment_id === 'string' && data.payment_id.trim()
            ? data.payment_id.trim().slice(0, 100)
            : null;
      const onepayChargeId =
        typeof data.charge_id === 'string' && data.charge_id.trim()
          ? data.charge_id.trim().slice(0, 100)
          : null;
      const paymentLink = extractPaymentLinkFromOnePay(data);
      const rawStatus = typeof data.status === 'string' ? data.status : 'pending';
      const canonicalStatus = mapOnePayStatusToCanonical(rawStatus);

      const tx: OnePayTransactionRecord = {
        transactionId,
        idempotencyKey,
        uid: params.uid,
        vehicleId: (params.vehicleId ?? '').trim().slice(0, 128),
        plate: params.cleanPlate,
        product: 'historial_vehicular_premium',
        productTitle,
        amountCop,
        currency: 'COP',
        gateway: 'onepay',
        environment: resolved.environment,
        status: canonicalStatus,
        onepayRawStatus: rawStatus,
        onepayPaymentId,
        onepayChargeId,
        paymentLink,
        paymentMethod:
          params.preferredMethod && params.preferredMethod.trim()
            ? params.preferredMethod.trim().slice(0, 48)
            : extractPaymentMethodFromOnePay(data),
        receiptNumber: canonicalStatus === 'aprobado' ? generateReceiptNumber(transactionId) : null,
        fulfilledReportId: null,
        fulfilledReportNumber: null,
        fulfilledAt: null,
        refundStatus: 'none',
        refundReason: null,
        refundRequestedAt: null,
        reconciledAt: nowIso,
        paidAt: canonicalStatus === 'aprobado' ? nowIso : null,
        expiresAt: expiresIso,
        createdAt: nowIso,
        updatedAt: nowIso,
        lastWebhookEventId: null,
        lastWebhookEventType: null,
        notes:
          resolved.environment === 'sandbox'
            ? 'Transacción creada en ambiente de pruebas (Sandbox) de One Pay.'
            : 'Transacción creada en One Pay.',
      };

      this.transactions.set(tx.transactionId, tx);
      this.saveLedgerToDisk();
      productionAuditTrail.record({
        uid: params.uid,
        action: 'payment_order_created',
        resource: tx.transactionId,
        plate: tx.plate,
        outcome: 'ok',
        detail: `Orden One Pay creada (${tx.environment}, ${tx.amountCop} COP, estado=${tx.status}).`,
      });

      return {
        ok: true,
        statusCode: 201,
        reusedExisting: false,
        transaction: tx,
        message: 'Orden de pago creada en One Pay. Completa el pago en la pasarela oficial.',
      };
    } catch {
      return {
        ok: false,
        statusCode: 502,
        errorCode: 'onepay_network_error',
        message: 'Error de red al conectar con One Pay (api.onepay.la). Intenta nuevamente.',
      };
    }
  }

  /**
   * Authoritatively verifies a transaction's current status against official
   * `GET https://api.onepay.la/v1/payments/{payment_id}`.
   */
  async verifyTransactionStatusWithOnePay(params: {
    uid: string;
    transactionId: string;
    env?: NodeJS.ProcessEnv;
  }): Promise<VerifyOnePayOrderResult> {
    const tx = this.getTransactionForUid(params.uid, params.transactionId);
    if (!tx) {
      return {
        ok: false,
        statusCode: 404,
        errorCode: 'transaction_not_found',
        message: 'No encontramos la transacción solicitada en tu cuenta.',
      };
    }

    const resolved = resolveOnePayEnvironment(params.env ?? process.env);
    if (!resolved.configured || !tx.onepayPaymentId) {
      return {
        ok: true,
        statusCode: 200,
        verifiedWithProvider: false,
        transaction: tx,
        message: 'Mostrando último estado registrado en Troppa.',
      };
    }

    try {
      const response = await this.fetchWithTimeoutAndRetry(
        `${resolved.apiBaseUrl}/v1/payments/${encodeURIComponent(tx.onepayPaymentId)}`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${resolved.apiKey}`,
            Accept: 'application/json',
          },
        }
      );

      if (!response.ok) {
        return {
          ok: true,
          statusCode: 200,
          verifiedWithProvider: false,
          transaction: tx,
          message: `One Pay devolvió HTTP ${response.status} al consultar el estado; conservamos el último estado conocido.`,
        };
      }

      const rawJson = (await response.json()) as unknown;
      const data = extractOnePayObject(rawJson);
      const updated = this.applyProviderStatusUpdate(tx, {
        rawStatus: typeof data.status === 'string' ? data.status : tx.onepayRawStatus,
        chargeId:
          typeof data.charge_id === 'string'
            ? data.charge_id
            : typeof (data.charge as Record<string, unknown> | undefined)?.id === 'string'
              ? String((data.charge as Record<string, unknown>).id)
              : undefined,
        paymentMethod: extractPaymentMethodFromOnePay(data),
        paymentLink: extractPaymentLinkFromOnePay(data) ?? undefined,
      });

      return {
        ok: true,
        statusCode: 200,
        verifiedWithProvider: true,
        transaction: updated,
        message:
          updated.status === 'aprobado'
            ? 'Pago verificado y aprobado por One Pay.'
            : updated.status === 'pendiente'
              ? 'El pago sigue pendiente de confirmación en One Pay.'
              : `Estado confirmado por One Pay: ${updated.status}.`,
      };
    } catch {
      return {
        ok: true,
        statusCode: 200,
        verifiedWithProvider: false,
        transaction: tx,
        message: 'No pudimos contactar a One Pay en este instante; intenta verificar nuevamente.',
      };
    }
  }

  /**
   * Reconciles all pending transactions belonging strictly to `uid` against One Pay API.
   */
  async reconcileTransactionsForUid(
    uid: string,
    env: NodeJS.ProcessEnv = process.env
  ): Promise<{
    checkedCount: number;
    updatedCount: number;
    transactions: OnePayTransactionRecord[];
  }> {
    const owned = this.listTransactionsForUid(uid);
    const pendingToCheck = owned.filter((tx) => tx.status === 'pendiente' && tx.onepayPaymentId);
    let updatedCount = 0;

    for (const tx of pendingToCheck.slice(0, 15)) {
      const prevStatus = tx.status;
      const result = await this.verifyTransactionStatusWithOnePay({
        uid,
        transactionId: tx.transactionId,
        env,
      });
      if (result.ok && result.transaction && result.transaction.status !== prevStatus) {
        updatedCount += 1;
      }
    }

    return {
      checkedCount: Math.min(pendingToCheck.length, 15),
      updatedCount,
      transactions: this.listTransactionsForUid(uid),
    };
  }

  /**
   * Processes a verified One Pay webhook event idempotently.
   * Caller MUST verify `verifyOnePayWebhookSignature` BEFORE invoking this method.
   */
  processVerifiedWebhookEvent(payload: Record<string, unknown>): {
    handled: boolean;
    duplicate: boolean;
    transaction: OnePayTransactionRecord | null;
    eventType: string;
  } {
    const eventObj =
      payload.event && typeof payload.event === 'object'
        ? (payload.event as Record<string, unknown>)
        : {};
    const eventId = String(
      eventObj.id ?? payload.event_id ?? payload.id ?? ''
    ).trim();
    const eventType = String(
      eventObj.type ?? payload.type ?? payload.event_type ?? ''
    )
      .trim()
      .toLowerCase();

    if (eventId && this.processedWebhookEventIds.has(eventId)) {
      return {
        handled: true,
        duplicate: true,
        transaction: null,
        eventType,
      };
    }

    const data = extractOnePayObject(payload);
    const paymentId = String(
      data.payment_id ?? data.id ?? ''
    ).trim();
    const reference = String(
      data.reference ?? data.external_reference ?? ''
    ).trim();

    let tx: OnePayTransactionRecord | null = null;
    if (reference && this.transactions.has(reference)) {
      tx = this.transactions.get(reference)!;
    } else if (paymentId) {
      tx = this.findByOnePayPaymentId(paymentId);
    }

    if (!tx) {
      return {
        handled: false,
        duplicate: false,
        transaction: null,
        eventType,
      };
    }

    let derivedRawStatus = typeof data.status === 'string' ? data.status : '';
    if (!derivedRawStatus) {
      if (eventType === 'payment.approved' || eventType === 'charge.paid') {
        derivedRawStatus = 'approved';
      } else if (eventType === 'payment.rejected' || eventType === 'charge.failed') {
        derivedRawStatus = 'rejected';
      } else if (eventType === 'payment.cancelled' || eventType === 'payment.expired') {
        derivedRawStatus = 'cancelled';
      } else if (eventType === 'charge.refunded' || eventType === 'payment.refunded') {
        derivedRawStatus = 'refunded';
      }
    }

    const updated = this.applyProviderStatusUpdate(tx, {
      rawStatus: derivedRawStatus || tx.onepayRawStatus,
      chargeId:
        typeof data.charge_id === 'string'
          ? data.charge_id
          : eventType.startsWith('charge.') && typeof data.id === 'string'
            ? data.id
            : undefined,
      paymentMethod: extractPaymentMethodFromOnePay(data),
      webhookEventId: eventId || undefined,
      webhookEventType: eventType || undefined,
    });

    if (eventId) {
      this.processedWebhookEventIds.add(eventId);
      this.saveLedgerToDisk();
    }
    productionAuditTrail.record({
      uid: updated.uid,
      action: 'payment_webhook_received',
      resource: updated.transactionId,
      plate: updated.plate,
      outcome: 'ok',
      detail: `Webhook One Pay verificado (${eventType || 'status_update'}) -> estado=${updated.status}.`,
    });

    return {
      handled: true,
      duplicate: false,
      transaction: updated,
      eventType,
    };
  }

  /**
   * Marks an approved transaction as fulfilled once PlacAPI + Verifik + PDF have completed.
   */
  markTransactionFulfilled(params: {
    uid: string;
    transactionId: string;
    reportId: string;
    reportNumber: string | null;
  }): OnePayTransactionRecord | null {
    const tx = this.getTransactionForUid(params.uid, params.transactionId);
    if (!tx) return null;
    const nowIso = new Date().toISOString();
    const updated: OnePayTransactionRecord = {
      ...tx,
      fulfilledReportId: params.reportId.slice(0, 128),
      fulfilledReportNumber: params.reportNumber ? params.reportNumber.slice(0, 40) : tx.fulfilledReportNumber,
      fulfilledAt: tx.fulfilledAt || nowIso,
      receiptNumber: tx.receiptNumber || generateReceiptNumber(tx.transactionId),
      updatedAt: nowIso,
    };
    this.transactions.set(updated.transactionId, updated);
    this.saveLedgerToDisk();
    return updated;
  }

  /**
   * Cancels an in-flight One Pay charge via official `POST /v1/charges/{charge_id}/cancel`
   * when cancellable, or records an auditable refund request for completed payments without
   * fabricating unsupported API endpoints.
   */
  async cancelOrRequestRefund(params: {
    uid: string;
    transactionId: string;
    reason?: string;
    env?: NodeJS.ProcessEnv;
  }): Promise<CancelOrRefundResult> {
    const tx = this.getTransactionForUid(params.uid, params.transactionId);
    if (!tx) {
      return {
        ok: false,
        statusCode: 404,
        message: 'Transacción no encontrada.',
      };
    }

    const cleanReason =
      String(params.reason ?? 'Solicitud del titular desde Troppa')
        .trim()
        .slice(0, 200) || 'Solicitud del titular desde Troppa';
    const nowIso = new Date().toISOString();
    const resolved = resolveOnePayEnvironment(params.env ?? process.env);

    // Case 1: Pending transaction -> attempt official One Pay charge cancellation if charge_id exists
    if (tx.status === 'pendiente') {
      let providerCancelled = false;
      if (resolved.configured && tx.onepayChargeId) {
        try {
          const resp = await this.fetchWithTimeoutAndRetry(
            `${resolved.apiBaseUrl}/v1/charges/${encodeURIComponent(tx.onepayChargeId)}/cancel`,
            {
              method: 'POST',
              headers: {
                Authorization: `Bearer ${resolved.apiKey}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
            },
            1
          );
          providerCancelled = resp.ok;
        } catch {
          providerCancelled = false;
        }
      }

      const updated: OnePayTransactionRecord = {
        ...tx,
        status: 'cancelado',
        onepayRawStatus: providerCancelled ? 'cancelled_by_merchant' : 'cancelled_local',
        notes: providerCancelled
          ? `Cargo cancelado en One Pay (${cleanReason}).`
          : `Orden pendiente cancelada en Troppa (${cleanReason}).`,
        updatedAt: nowIso,
      };
      this.transactions.set(updated.transactionId, updated);
      this.saveLedgerToDisk();

      return {
        ok: true,
        statusCode: 200,
        transaction: updated,
        message: providerCancelled
          ? 'El cobro pendiente fue cancelado directamente en One Pay.'
          : 'La orden pendiente fue marcada como cancelada. Si ya realizaste el pago en tu banco, usa Conciliar para verificar el estado oficial.',
      };
    }

    // Case 2: Already approved -> per One Pay docs, succeeded charges cannot use /charges/{id}/cancel;
    // record formal refund request for merchant reconciliation without inventing fake refund endpoints.
    if (tx.status === 'aprobado') {
      if (tx.fulfilledReportId) {
        return {
          ok: false,
          statusCode: 409,
          transaction: tx,
          message:
            'Este pago ya generó y entregó tu Historial Vehicular Premium. Si hubo un error de cobro o reporte incompleto, registra un caso de soporte con tu número de comprobante.',
        };
      }

      const updated: OnePayTransactionRecord = {
        ...tx,
        refundStatus: 'requested',
        refundReason: cleanReason,
        refundRequestedAt: nowIso,
        notes: `Solicitud de devolución registrada para gestión en consola comercial de One Pay (${cleanReason}).`,
        updatedAt: nowIso,
      };
      this.transactions.set(updated.transactionId, updated);
      this.saveLedgerToDisk();

      return {
        ok: true,
        statusCode: 200,
        transaction: updated,
        message:
          'Solicitud de devolución registrada con tu comprobante. En One Pay, las reversiones de pagos ya aprobados se procesan desde la gestión comercial según el riel utilizado (tarjeta, PSE o billetera).',
      };
    }

    return {
      ok: false,
      statusCode: 409,
      transaction: tx,
      message: `La transacción está en estado "${tx.status}" y no admite cancelación ni devolución.`,
    };
  }

  private applyProviderStatusUpdate(
    tx: OnePayTransactionRecord,
    patch: {
      rawStatus: string;
      chargeId?: string;
      paymentMethod?: string;
      paymentLink?: string;
      webhookEventId?: string;
      webhookEventType?: string;
    }
  ): OnePayTransactionRecord {
    const nowIso = new Date().toISOString();
    const nextStatus = mapOnePayStatusToCanonical(patch.rawStatus);

    // Protect terminal approved/refunded states from being downgraded to pending by stale polls
    let finalStatus: OnePayPaymentStatus = nextStatus;
    if (tx.status === 'reembolsado') {
      finalStatus = 'reembolsado';
    } else if (tx.status === 'aprobado' && nextStatus === 'pendiente') {
      finalStatus = 'aprobado';
    }

    const updated: OnePayTransactionRecord = {
      ...tx,
      status: finalStatus,
      onepayRawStatus: patch.rawStatus || tx.onepayRawStatus,
      onepayChargeId: patch.chargeId ? patch.chargeId.slice(0, 100) : tx.onepayChargeId,
      paymentLink: patch.paymentLink && isValidSafeHttpsUrl(patch.paymentLink)
        ? patch.paymentLink
        : tx.paymentLink,
      paymentMethod:
        patch.paymentMethod && patch.paymentMethod !== 'onepay_omnichannel'
          ? patch.paymentMethod
          : tx.paymentMethod,
      receiptNumber:
        finalStatus === 'aprobado' || finalStatus === 'reembolsado'
          ? tx.receiptNumber || generateReceiptNumber(tx.transactionId)
          : tx.receiptNumber,
      paidAt: finalStatus === 'aprobado' ? tx.paidAt || nowIso : tx.paidAt,
      refundStatus: finalStatus === 'reembolsado' ? 'completed' : tx.refundStatus,
      reconciledAt: nowIso,
      updatedAt: nowIso,
      lastWebhookEventId: patch.webhookEventId ?? tx.lastWebhookEventId,
      lastWebhookEventType: patch.webhookEventType ?? tx.lastWebhookEventType,
    };

    this.transactions.set(updated.transactionId, updated);
    this.saveLedgerToDisk();
    return updated;
  }
}

export interface CreateOnePayOrderResult {
  ok: boolean;
  statusCode: number;
  reusedExisting?: boolean;
  errorCode?: string;
  message: string;
  transaction?: OnePayTransactionRecord;
}

export interface VerifyOnePayOrderResult {
  ok: boolean;
  statusCode: number;
  verifiedWithProvider?: boolean;
  errorCode?: string;
  message: string;
  transaction?: OnePayTransactionRecord;
}

export interface CancelOrRefundResult {
  ok: boolean;
  statusCode: number;
  message: string;
  transaction?: OnePayTransactionRecord;
}

export const onePayService = new OnePayService();
