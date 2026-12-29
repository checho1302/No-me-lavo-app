import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  buildOnePayGatewayConfig,
  OnePayService,
  resolveOnePayEnvironment,
  verifyOnePayWebhookSignature,
  type FetchLike,
} from './onePayService.ts';

function createTempLedgerPath(prefix: string): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `troppa-onepay-${prefix}-`));
  tempDirs.push(dir);
  return path.join(dir, 'onepay-transactions.json');
}

const tempDirs: string[] = [];

after(() => {
  for (const dir of tempDirs) {
    try {
      fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      // ignore cleanup error
    }
  }
});

describe('OnePayService - configuración, sandbox guard y métodos', () => {
  it('bloquea llaves sk_live_ por defecto (sandbox-first) y reporta no configurado sin API key', () => {
    const emptyEnv = resolveOnePayEnvironment({});
    assert.equal(emptyEnv.configured, false);
    assert.equal(emptyEnv.environment, 'sandbox');
    assert.equal(emptyEnv.liveModeBlockedBySafetyGuard, false);

    const blockedLive = resolveOnePayEnvironment({
      ONEPAY_API_KEY: 'sk_live_1234567890abcdef',
      ONEPAY_ENVIRONMENT: 'sandbox',
      ONEPAY_ALLOW_LIVE: 'false',
    });
    assert.equal(blockedLive.configured, false);
    assert.equal(blockedLive.liveModeBlockedBySafetyGuard, true);

    const allowedLive = resolveOnePayEnvironment({
      ONEPAY_API_KEY: 'sk_live_1234567890abcdef',
      ONEPAY_ENVIRONMENT: 'production',
      ONEPAY_ALLOW_LIVE: 'true',
    });
    assert.equal(allowedLive.configured, true);
    assert.equal(allowedLive.environment, 'production');
    assert.equal(allowedLive.liveModeBlockedBySafetyGuard, false);
  });

  it('expone precio configurable desde backend y métodos habilitados de One Pay', () => {
    const config = buildOnePayGatewayConfig({
      ONEPAY_API_KEY: 'sk_test_1234567890abcdef',
      ONEPAY_WEBHOOK_SECRET: 'whsec_test_12345678',
      ONEPAY_WEBHOOK_TOKEN: 'whtok_test_12345678',
      ONEPAY_PREMIUM_HISTORY_PRICE_COP: '34900',
      ONEPAY_ALLOWED_METHODS: 'cards,pse,wallets,breb',
    });

    assert.equal(config.gateway, 'onepay');
    assert.equal(config.environment, 'sandbox');
    assert.equal(config.configured, true);
    assert.equal(config.webhookConfigured, true);
    assert.equal(config.products.historial_vehicular_premium.priceCop, 34900);
    assert.deepEqual(config.allows, {
      cards: true,
      pse: true,
      wallets: true,
      breb: true,
    });
    assert.equal(config.supportedMethods.length, 6);
    assert.equal(config.supportedMethods.every((m) => m.enabled), true);
  });

  it('devuelve 503 payment_gateway_not_configured si faltan credenciales reales (sin inventar cobros)', async () => {
    const ledgerPath = createTempLedgerPath('unconfigured');
    const service = new OnePayService({ ledgerPath });
    const res = await service.createPremiumHistoryPayment({
      uid: 'uid-test-1',
      plate: 'ABC123',
      env: {},
    });

    assert.equal(res.ok, false);
    assert.equal(res.statusCode, 503);
    assert.equal(res.errorCode, 'payment_gateway_not_configured');
  });
});

describe('OnePayService - creación oficial, idempotencia y prevención de cobros duplicados', () => {
  it('invoca POST https://api.onepay.la/v1/payments con Bearer, x-idempotency y evita duplicar cobros activos', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const mockFetch: FetchLike = async (input, init) => {
      calls.push({ url: String(input), init });
      return new Response(
        JSON.stringify({
          data: {
            id: 'pay_test_001',
            charge_id: 'chg_test_001',
            status: 'pending',
            payment_link: 'https://checkout.onepay.la/p/pay_test_001',
            payment_method: 'pse',
          },
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    };

    const ledgerPath = createTempLedgerPath('create-dedupe');
    const service = new OnePayService({ ledgerPath, fetchImpl: mockFetch });
    const sandboxEnv: NodeJS.ProcessEnv = {
      ONEPAY_API_KEY: 'sk_test_valid_sandbox_key_001',
      ONEPAY_PREMIUM_HISTORY_PRICE_COP: '31500',
      ONEPAY_ALLOWED_METHODS: 'cards,pse,wallets,breb',
    };

    const first = await service.createPremiumHistoryPayment({
      uid: 'uid-user-a',
      email: 'conductor@troppa.co',
      phone: '3001234567',
      plate: 'kjh890',
      vehicleId: 'veh-1',
      env: sandboxEnv,
    });

    assert.equal(first.ok, true);
    assert.equal(first.statusCode, 201);
    assert.equal(first.reusedExisting, false);
    assert.ok(first.transaction);
    assert.equal(first.transaction.plate, 'KJH890');
    assert.equal(first.transaction.amountCop, 31500);
    assert.equal(first.transaction.status, 'pendiente');
    assert.equal(first.transaction.onepayPaymentId, 'pay_test_001');
    assert.equal(first.transaction.paymentLink, 'https://checkout.onepay.la/p/pay_test_001');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.onepay.la/v1/payments');

    const headers = calls[0].init?.headers as Record<string, string>;
    assert.equal(headers.Authorization, 'Bearer sk_test_valid_sandbox_key_001');
    assert.ok(headers['x-idempotency']?.startsWith('troppa_TRP-OP-KJH890-'));

    const sentBody = JSON.parse(String(calls[0].init?.body)) as Record<string, unknown>;
    assert.equal(sentBody.amount, 31500);
    assert.equal(sentBody.currency, 'COP');
    assert.equal(sentBody.email, 'conductor@troppa.co');
    assert.equal(sentBody.phone, '+573001234567');
    assert.deepEqual(sentBody.allows, {
      cards: true,
      pse: true,
      wallets: true,
      breb: true,
    });

    // Segunda solicitud para mismo UID + placa: debe reutilizar la orden pendiente sin volver a llamar a One Pay
    const second = await service.createPremiumHistoryPayment({
      uid: 'uid-user-a',
      plate: 'KJH890',
      env: sandboxEnv,
    });
    assert.equal(second.ok, true);
    assert.equal(second.reusedExisting, true);
    assert.equal(second.transaction?.transactionId, first.transaction.transactionId);
    assert.equal(calls.length, 1);

    // Transición a aprobado sin generar reporte: tampoco debe cobrar dos veces
    service.processVerifiedWebhookEvent({
      event: { id: 'evt_app_1', type: 'payment.approved' },
      data: {
        id: 'pay_test_001',
        reference: first.transaction.transactionId,
        status: 'approved',
        payment_method: 'pse',
      },
    });

    const third = await service.createPremiumHistoryPayment({
      uid: 'uid-user-a',
      plate: 'KJH890',
      env: sandboxEnv,
    });
    assert.equal(third.ok, true);
    assert.equal(third.reusedExisting, true);
    assert.equal(third.transaction?.status, 'aprobado');
    assert.equal(calls.length, 1);
  });
});

describe('OnePayService - verificación HMAC-SHA256 de webhooks e idempotencia', () => {
  it('valida firma HMAC-SHA256 sobre rawBody + x-webhook-token y rechaza firmas alteradas', () => {
    const secret = 'whsec_super_secret_12345';
    const token = 'whtok_super_token_67890';
    const rawBody = Buffer.from(
      JSON.stringify({
        event: { id: 'evt_1', type: 'payment.approved' },
        data: { id: 'pay_1', status: 'approved' },
      }),
      'utf8'
    );
    const validSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

    const ok = verifyOnePayWebhookSignature({
      rawBody,
      signatureHeader: validSig,
      webhookTokenHeader: token,
      webhookSecret: secret,
      webhookToken: token,
    });
    assert.equal(ok.valid, true);

    const tamperedBody = Buffer.from(rawBody.toString('utf8').replace('approved', 'pending'), 'utf8');
    const badBody = verifyOnePayWebhookSignature({
      rawBody: tamperedBody,
      signatureHeader: validSig,
      webhookTokenHeader: token,
      webhookSecret: secret,
      webhookToken: token,
    });
    assert.equal(badBody.valid, false);

    const badToken = verifyOnePayWebhookSignature({
      rawBody,
      signatureHeader: validSig,
      webhookTokenHeader: 'wrong_token',
      webhookSecret: secret,
      webhookToken: token,
    });
    assert.equal(badToken.valid, false);
  });

  it('procesa payment.approved idempotente, protege estado terminal y nunca almacena PAN/CVV', async () => {
    const mockFetch: FetchLike = async () =>
      new Response(
        JSON.stringify({
          data: {
            id: 'pay_wh_001',
            status: 'pending',
            payment_link: 'https://checkout.onepay.la/p/pay_wh_001',
            // Incluso si el proveedor enviara dígitos tipo tarjeta, deben descartarse
            payment_method: '4111111111111111',
          },
        }),
        { status: 201 }
      );

    const ledgerPath = createTempLedgerPath('webhook');
    const service = new OnePayService({ ledgerPath, fetchImpl: mockFetch });
    const env: NodeJS.ProcessEnv = { ONEPAY_API_KEY: 'sk_test_webhook_key_1234' };

    const created = await service.createPremiumHistoryPayment({
      uid: 'uid-wh',
      plate: 'XYZ987',
      env,
    });
    assert.equal(created.ok, true);
    const txId = created.transaction!.transactionId;
    assert.equal(created.transaction!.paymentMethod, 'onepay_omnichannel');

    // Primer webhook aprobado
    const wh1 = service.processVerifiedWebhookEvent({
      event: { id: 'evt_unique_99', type: 'payment.approved' },
      data: {
        id: 'pay_wh_001',
        reference: txId,
        status: 'approved',
        payment_method: 'nequi',
      },
    });
    assert.equal(wh1.handled, true);
    assert.equal(wh1.duplicate, false);
    assert.equal(wh1.transaction?.status, 'aprobado');
    assert.ok(wh1.transaction?.receiptNumber?.startsWith('REC-'));
    assert.equal(wh1.transaction?.paymentMethod, 'nequi');

    // Replay del mismo evento -> duplicate: true
    const whReplay = service.processVerifiedWebhookEvent({
      event: { id: 'evt_unique_99', type: 'payment.approved' },
      data: { id: 'pay_wh_001', reference: txId, status: 'approved' },
    });
    assert.equal(whReplay.duplicate, true);

    // Webhook tardío con status pending no puede degradar un pago ya aprobado
    const whStale = service.processVerifiedWebhookEvent({
      event: { id: 'evt_stale_100', type: 'payment.pending' },
      data: { id: 'pay_wh_001', reference: txId, status: 'pending' },
    });
    assert.equal(whStale.transaction?.status, 'aprobado');

    // Verificar que el archivo de ledger en disco no contenga el número tipo PAN
    const ledgerDisk = fs.readFileSync(ledgerPath, 'utf8');
    assert.equal(ledgerDisk.includes('4111111111111111'), false);
  });
});

describe('OnePayService - verificación autoritativa, conciliación, cancelación y reembolso', () => {
  it('verifica estado con GET /v1/payments/{id} y concilia transacciones pendientes del UID', async () => {
    let callIdx = 0;
    const mockFetch: FetchLike = async (input, init) => {
      callIdx += 1;
      const url = String(input);
      if (init?.method === 'POST' && url.endsWith('/v1/payments')) {
        return new Response(
          JSON.stringify({
            data: {
              id: 'pay_reconcile_1',
              status: 'pending',
              payment_link: 'https://checkout.onepay.la/p/pay_reconcile_1',
            },
          }),
          { status: 201 }
        );
      }
      if (init?.method === 'GET' && url.endsWith('/v1/payments/pay_reconcile_1')) {
        return new Response(
          JSON.stringify({
            data: {
              id: 'pay_reconcile_1',
              charge_id: 'chg_rec_1',
              status: 'approved',
              payment_method: 'credit_card',
            },
          }),
          { status: 200 }
        );
      }
      return new Response('{}', { status: 404 });
    };

    const ledgerPath = createTempLedgerPath('reconcile');
    const service = new OnePayService({ ledgerPath, fetchImpl: mockFetch });
    const env: NodeJS.ProcessEnv = { ONEPAY_API_KEY: 'sk_test_reconcile_1234' };

    const created = await service.createPremiumHistoryPayment({
      uid: 'uid-rec',
      plate: 'QWE456',
      env,
    });
    assert.equal(created.ok, true);
    assert.equal(created.transaction?.status, 'pendiente');

    const reconciled = await service.reconcileTransactionsForUid('uid-rec', env);
    assert.equal(reconciled.checkedCount, 1);
    assert.equal(reconciled.updatedCount, 1);
    assert.equal(reconciled.transactions[0]?.status, 'aprobado');
    assert.equal(reconciled.transactions[0]?.onepayChargeId, 'chg_rec_1');
    assert.equal(reconciled.transactions[0]?.paymentMethod, 'credit_card');
    assert.equal(callIdx, 2);
  });

  it('cancela cargo pendiente con POST /v1/charges/{id}/cancel, registra devolución en aprobado sin entregar y bloquea si ya fue entregado', async () => {
    const cancelledUrls: string[] = [];
    const mockFetch: FetchLike = async (input, init) => {
      const url = String(input);
      if (init?.method === 'POST' && url.endsWith('/v1/payments')) {
        return new Response(
          JSON.stringify({
            data: {
              id: `pay_${Math.random().toString(36).slice(2, 8)}`,
              charge_id: 'chg_cancel_99',
              status: 'pending',
              payment_link: 'https://checkout.onepay.la/p/cancel99',
            },
          }),
          { status: 201 }
        );
      }
      if (init?.method === 'POST' && url.endsWith('/v1/charges/chg_cancel_99/cancel')) {
        cancelledUrls.push(url);
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('{}', { status: 404 });
    };

    const ledgerPath = createTempLedgerPath('cancel-refund');
    const service = new OnePayService({ ledgerPath, fetchImpl: mockFetch });
    const env: NodeJS.ProcessEnv = { ONEPAY_API_KEY: 'sk_test_cancel_key_1234' };

    // 1. Pendiente -> cancela vía API oficial
    const pendingOrder = await service.createPremiumHistoryPayment({
      uid: 'uid-cancel',
      plate: 'CAN111',
      env,
    });
    const cancelRes = await service.cancelOrRequestRefund({
      uid: 'uid-cancel',
      transactionId: pendingOrder.transaction!.transactionId,
      reason: 'Cambio de vehículo',
      env,
    });
    assert.equal(cancelRes.ok, true);
    assert.equal(cancelRes.transaction?.status, 'cancelado');
    assert.equal(cancelledUrls.length, 1);

    // 2. Aprobado sin informe generado -> registra solicitud de devolución auditable
    const approvedOrder = await service.createPremiumHistoryPayment({
      uid: 'uid-cancel',
      plate: 'REF222',
      env,
    });
    service.processVerifiedWebhookEvent({
      event: { id: 'evt_ref_1', type: 'payment.approved' },
      data: {
        reference: approvedOrder.transaction!.transactionId,
        status: 'approved',
      },
    });
    const refundRes = await service.cancelOrRequestRefund({
      uid: 'uid-cancel',
      transactionId: approvedOrder.transaction!.transactionId,
      reason: 'No se generó el informe',
      env,
    });
    assert.equal(refundRes.ok, true);
    assert.equal(refundRes.transaction?.refundStatus, 'requested');

    // 3. Aprobado y ya entregado -> bloquea cancelación con 409
    service.markTransactionFulfilled({
      uid: 'uid-cancel',
      transactionId: approvedOrder.transaction!.transactionId,
      reportId: 'rep-123',
      reportNumber: 'TRP-2026-0001',
    });
    const blockedRes = await service.cancelOrRequestRefund({
      uid: 'uid-cancel',
      transactionId: approvedOrder.transaction!.transactionId,
      env,
    });
    assert.equal(blockedRes.ok, false);
    assert.equal(blockedRes.statusCode, 409);
  });
});
