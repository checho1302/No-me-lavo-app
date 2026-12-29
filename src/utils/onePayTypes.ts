/**
 * Shared One Pay (onepay.la) payment gateway types, canonical status mapping,
 * enabled Colombian payment methods catalog, and receipt helpers for Troppa.
 *
 * Strictly zero card PAN, CVV, or bank credentials are ever represented or stored here.
 */

export type OnePayEnvironment = 'sandbox' | 'production';

export type OnePayPaymentStatus =
  | 'pendiente'
  | 'aprobado'
  | 'rechazado'
  | 'cancelado'
  | 'reembolsado';

export type OnePayRefundStatus = 'none' | 'requested' | 'completed' | 'unsupported';

export type OnePayMethodKey = 'cards' | 'pse' | 'wallets' | 'breb';

export interface OnePayPaymentMethodOption {
  id:
    | 'credit_card'
    | 'debit_card'
    | 'pse'
    | 'digital_wallets'
    | 'bank_transfer'
    | 'other_authorized';
  label: string;
  description: string;
  onePayAllowsKey: OnePayMethodKey | 'account_default';
  enabled: boolean;
}

export interface OnePayGatewayConfig {
  gateway: 'onepay';
  gatewayLabel: 'One Pay';
  docsUrl: 'https://docs.onepay.la';
  apiBaseUrl: string;
  environment: OnePayEnvironment;
  configured: boolean;
  webhookConfigured: boolean;
  liveModeBlockedBySafetyGuard: boolean;
  currency: 'COP';
  products: {
    historial_vehicular_premium: {
      code: 'historial_vehicular_premium';
      title: string;
      description: string;
      priceCop: number;
      currency: 'COP';
    };
  };
  allows: Record<OnePayMethodKey, boolean>;
  supportedMethods: OnePayPaymentMethodOption[];
  configurationMessage: string | null;
}

export interface OnePayReceiptSummary {
  receiptNumber: string;
  transactionId: string;
  onepayPaymentId: string | null;
  plate: string;
  productTitle: string;
  amountCop: number;
  currency: 'COP';
  status: OnePayPaymentStatus;
  paymentMethodLabel: string;
  environment: OnePayEnvironment;
  issuedAt: string;
  paidAt: string | null;
  reportNumber: string | null;
}

export interface OnePayTransactionRecord {
  /** Unique Troppa transaction ID (e.g., TRP-OP-...) */
  transactionId: string;
  /** Native One Pay idempotency key sent in x-idempotency header */
  idempotencyKey: string;
  /** Owner Firebase UID */
  uid: string;
  /** Associated saved vehicleId in Firestore (optional) */
  vehicleId: string;
  /** Normalized Colombian plate */
  plate: string;
  product: 'historial_vehicular_premium';
  productTitle: string;
  amountCop: number;
  currency: 'COP';
  gateway: 'onepay';
  environment: OnePayEnvironment;
  status: OnePayPaymentStatus;
  /** Raw upstream One Pay status string for audit & reconciliation */
  onepayRawStatus: string;
  onepayPaymentId: string | null;
  onepayChargeId: string | null;
  /** Official One Pay hosted checkout URL (https://...) */
  paymentLink: string | null;
  /** Selected or reported instrument label (never PAN/CVV) */
  paymentMethod: string;
  receiptNumber: string | null;
  /** Populated once PlacAPI + Verifik + PDF fulfillment completes */
  fulfilledReportId: string | null;
  fulfilledReportNumber: string | null;
  fulfilledAt: string | null;
  refundStatus: OnePayRefundStatus;
  refundReason: string | null;
  refundRequestedAt: string | null;
  reconciledAt: string | null;
  paidAt: string | null;
  expiresAt: string | null;
  createdAt: string;
  updatedAt: string;
  lastWebhookEventId: string | null;
  lastWebhookEventType: string | null;
  notes: string;
}

/**
 * Maps official One Pay payment/charge statuses into Troppa's canonical Spanish statuses:
 * pendiente | aprobado | rechazado | cancelado | reembolsado
 */
export function mapOnePayStatusToCanonical(rawStatus: unknown): OnePayPaymentStatus {
  const normalized = String(rawStatus ?? '')
    .trim()
    .toLowerCase();
  if (
    normalized === 'approved' ||
    normalized === 'succeeded' ||
    normalized === 'paid' ||
    normalized === 'completed' ||
    normalized === 'aprobado'
  ) {
    return 'aprobado';
  }
  if (
    normalized === 'declined' ||
    normalized === 'rejected' ||
    normalized === 'failed' ||
    normalized === 'rechazado'
  ) {
    return 'rechazado';
  }
  if (
    normalized === 'cancelled' ||
    normalized === 'canceled' ||
    normalized === 'expired' ||
    normalized === 'voided' ||
    normalized === 'cancelado'
  ) {
    return 'cancelado';
  }
  if (normalized === 'refunded' || normalized === 'reembolsado') {
    return 'reembolsado';
  }
  return 'pendiente';
}

export function describeOnePayStatus(status: OnePayPaymentStatus): {
  label: string;
  tone: 'positive' | 'warning' | 'danger' | 'neutral';
} {
  switch (status) {
    case 'aprobado':
      return { label: 'Aprobado', tone: 'positive' };
    case 'pendiente':
      return { label: 'Pendiente', tone: 'warning' };
    case 'rechazado':
      return { label: 'Rechazado', tone: 'danger' };
    case 'cancelado':
      return { label: 'Cancelado', tone: 'neutral' };
    case 'reembolsado':
      return { label: 'Reembolsado', tone: 'neutral' };
  }
}

export function formatOnePayMethodLabel(rawMethod: string | null | undefined): string {
  const m = String(rawMethod ?? '')
    .trim()
    .toLowerCase();
  if (!m || m === 'onepay_omnichannel') return 'One Pay (Tarjetas, PSE, Billeteras, Transferencia)';
  if (m.includes('credit')) return 'Tarjeta de crédito (One Pay)';
  if (m.includes('debit')) return 'Tarjeta débito (One Pay)';
  if (m.includes('card')) return 'Tarjeta crédito / débito (One Pay)';
  if (m.includes('pse')) return 'PSE (One Pay)';
  if (m.includes('nequi')) return 'Nequi / Billetera digital (One Pay)';
  if (m.includes('daviplata')) return 'Daviplata / Billetera digital (One Pay)';
  if (m.includes('wallet')) return 'Billetera digital (One Pay)';
  if (m.includes('breb') || m.includes('transfer') || m.includes('bank')) {
    return 'Transferencia bancaria / Bre-B (One Pay)';
  }
  return `One Pay (${String(rawMethod).trim().slice(0, 32)})`;
}

export function buildOnePayReceiptSummary(tx: OnePayTransactionRecord): OnePayReceiptSummary {
  return {
    receiptNumber: tx.receiptNumber || `TRP-REC-${tx.transactionId.slice(-8).toUpperCase()}`,
    transactionId: tx.transactionId,
    onepayPaymentId: tx.onepayPaymentId,
    plate: tx.plate,
    productTitle: tx.productTitle,
    amountCop: tx.amountCop,
    currency: tx.currency,
    status: tx.status,
    paymentMethodLabel: formatOnePayMethodLabel(tx.paymentMethod),
    environment: tx.environment,
    issuedAt: tx.paidAt || tx.updatedAt || tx.createdAt,
    paidAt: tx.paidAt,
    reportNumber: tx.fulfilledReportNumber,
  };
}

export function isValidSafeHttpsUrl(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:';
  } catch {
    return false;
  }
}
