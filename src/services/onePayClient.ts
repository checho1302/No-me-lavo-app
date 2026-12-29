import type {
  OnePayGatewayConfig,
  OnePayReceiptSummary,
  OnePayTransactionRecord,
} from '../utils/onePayTypes';
import type { ColombianDocumentType } from '../utils/vehicleLookupLogic';
import type { IntelligenceQueryResponse } from './vehicleIntelligenceClient';

export interface OnePayOrderApiResponse {
  ok: boolean;
  reusedExisting?: boolean;
  verifiedWithProvider?: boolean;
  errorCode?: string | null;
  message: string;
  transaction: OnePayTransactionRecord | null;
  receipt: OnePayReceiptSummary | null;
}

export interface OnePayFulfillApiResponse extends Partial<IntelligenceQueryResponse> {
  ok: boolean;
  errorCode?: string | null;
  message?: string;
  transaction?: OnePayTransactionRecord | null;
  receipt?: OnePayReceiptSummary | null;
}

export interface OnePayReconcileApiResponse {
  ok: boolean;
  checkedCount: number;
  updatedCount: number;
  transactions: OnePayTransactionRecord[];
}

export async function fetchOnePayGatewayConfig(): Promise<OnePayGatewayConfig | null> {
  try {
    const resp = await fetch('/api/v1/payments/onepay/config');
    if (!resp.ok) return null;
    const data = (await resp.json()) as { ok?: boolean; config?: OnePayGatewayConfig };
    return data.config ?? null;
  } catch {
    return null;
  }
}

export async function listOnePayOrders(params: {
  plate?: string;
  authHeaders: Record<string, string>;
}): Promise<OnePayTransactionRecord[]> {
  try {
    const qs = params.plate ? `?plate=${encodeURIComponent(params.plate)}` : '';
    const resp = await fetch(`/api/v1/payments/onepay/orders${qs}`, {
      headers: {
        ...params.authHeaders,
      },
    });
    if (!resp.ok) return [];
    const data = (await resp.json()) as { transactions?: OnePayTransactionRecord[] };
    return Array.isArray(data.transactions) ? data.transactions : [];
  } catch {
    return [];
  }
}

export async function createOnePayPremiumHistoryOrder(params: {
  plate: string;
  vehicleId?: string;
  email?: string | null;
  phone?: string | null;
  preferredMethod?: string;
  forceNewOrder?: boolean;
  authHeaders: Record<string, string>;
}): Promise<OnePayOrderApiResponse> {
  const resp = await fetch('/api/v1/payments/onepay/orders', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...params.authHeaders,
    },
    body: JSON.stringify({
      plate: params.plate,
      vehicleId: params.vehicleId,
      email: params.email ?? undefined,
      phone: params.phone ?? undefined,
      preferredMethod: params.preferredMethod,
      forceNewOrder: params.forceNewOrder === true,
    }),
  });
  const data = (await resp.json()) as Partial<OnePayOrderApiResponse>;
  return {
    ok: Boolean(data.ok),
    reusedExisting: Boolean(data.reusedExisting),
    errorCode: data.errorCode ?? null,
    message:
      data.message ||
      (resp.ok
        ? 'Orden creada en One Pay.'
        : 'No fue posible iniciar el pago en One Pay.'),
    transaction: data.transaction ?? null,
    receipt: data.receipt ?? null,
  };
}

export async function verifyOnePayOrderStatus(params: {
  transactionId: string;
  authHeaders: Record<string, string>;
}): Promise<OnePayOrderApiResponse> {
  const resp = await fetch(
    `/api/v1/payments/onepay/orders/${encodeURIComponent(params.transactionId)}/status`,
    {
      headers: {
        ...params.authHeaders,
      },
    }
  );
  const data = (await resp.json()) as Partial<OnePayOrderApiResponse>;
  return {
    ok: Boolean(data.ok),
    verifiedWithProvider: Boolean(data.verifiedWithProvider),
    errorCode: data.errorCode ?? null,
    message: data.message || 'Estado consultado.',
    transaction: data.transaction ?? null,
    receipt: data.receipt ?? null,
  };
}

export async function fulfillApprovedOnePayOrder(params: {
  transactionId: string;
  docType?: ColombianDocumentType;
  docNumber?: string;
  primerApellido?: string;
  ciudad?: string;
  lat?: number | null;
  lng?: number | null;
  vehicleId?: string;
  sideImageStoragePath?: string | null;
  authHeaders: Record<string, string>;
}): Promise<OnePayFulfillApiResponse> {
  const resp = await fetch(
    `/api/v1/payments/onepay/orders/${encodeURIComponent(params.transactionId)}/fulfill`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...params.authHeaders,
      },
      body: JSON.stringify({
        docType: params.docType,
        docNumber: params.docNumber,
        primerApellido: params.primerApellido,
        ciudad: params.ciudad,
        lat: params.lat ?? null,
        lng: params.lng ?? null,
        vehicleId: params.vehicleId,
        sideImageStoragePath: params.sideImageStoragePath ?? null,
      }),
    }
  );
  const data = (await resp.json()) as OnePayFulfillApiResponse;
  return {
    ...data,
    ok: Boolean(data.ok && resp.ok),
  };
}

export async function cancelOrRefundOnePayOrder(params: {
  transactionId: string;
  reason?: string;
  authHeaders: Record<string, string>;
}): Promise<OnePayOrderApiResponse> {
  const resp = await fetch(
    `/api/v1/payments/onepay/orders/${encodeURIComponent(params.transactionId)}/cancel-or-refund`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...params.authHeaders,
      },
      body: JSON.stringify({
        reason: params.reason,
      }),
    }
  );
  const data = (await resp.json()) as Partial<OnePayOrderApiResponse>;
  return {
    ok: Boolean(data.ok && resp.ok),
    message: data.message || 'Solicitud procesada.',
    transaction: data.transaction ?? null,
    receipt: data.receipt ?? null,
  };
}

export async function reconcileOnePayOrders(params: {
  authHeaders: Record<string, string>;
}): Promise<OnePayReconcileApiResponse> {
  const resp = await fetch('/api/v1/payments/onepay/reconcile', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...params.authHeaders,
    },
    body: '{}',
  });
  if (!resp.ok) {
    return { ok: false, checkedCount: 0, updatedCount: 0, transactions: [] };
  }
  const data = (await resp.json()) as Partial<OnePayReconcileApiResponse>;
  return {
    ok: Boolean(data.ok),
    checkedCount: Number(data.checkedCount ?? 0),
    updatedCount: Number(data.updatedCount ?? 0),
    transactions: Array.isArray(data.transactions) ? data.transactions : [],
  };
}
