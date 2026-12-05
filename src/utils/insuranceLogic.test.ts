import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifySoatCategoryClient,
  createDefaultVehicleInsuranceState,
  createManualOrderTracker,
  evaluateAllVehicleInsuranceAlerts,
  evaluateSoatValidity,
  getPurchaseStatusMeta,
  sanitizeDownloadFilename,
  validateDocumentSignature,
} from './insuranceLogic';
import {
  getAuthorizedProvidersDirectory,
  isSafeProviderHttpsUrl,
  lookupSoatByPlate,
  requestAuthorizedCheckout,
  requestSoatQuotes,
} from '../../server/insuranceProviders';

test('evaluateSoatValidity reports pending_query cleanly and computes days, progress, and alerts accurately', () => {
  const fixedNow = new Date(2026, 11, 4, 10, 0, 0); // 2026-12-04
  const def = createDefaultVehicleInsuranceState('KLO456');

  const pending = evaluateSoatValidity(def.soat, def.alertConfig, fixedNow);
  assert.equal(pending.isPendingQuery, true);
  assert.equal(pending.tone, 'yellow');
  assert.equal(pending.statusLabel, 'Pendiente de consulta');
  assert.equal(pending.triggeredAlert, null);

  // Valid SOAT (+200 days)
  const valid = evaluateSoatValidity(
    {
      ...def.soat,
      status: 'verified',
      insurer: 'Seguros SURA',
      issueDate: '2026-06-22',
      expiryDate: '2027-06-22',
    },
    def.alertConfig,
    fixedNow
  );
  assert.equal(valid.tone, 'green');
  assert.equal(valid.daysRemaining, 200);
  assert.equal(valid.triggeredAlert, null);
  assert.ok(valid.validityProgressPct !== null && valid.validityProgressPct > 40 && valid.validityProgressPct < 55);

  // Expiring soon (10 days) -> Yellow + automatic alert triggered
  const soon = evaluateSoatValidity(
    {
      ...def.soat,
      status: 'verified',
      insurer: 'Seguros Bolívar',
      issueDate: '2025-12-14',
      expiryDate: '2026-12-14',
    },
    def.alertConfig,
    fixedNow
  );
  assert.equal(soon.tone, 'yellow');
  assert.equal(soon.daysRemaining, 10);
  assert.ok(soon.triggeredAlert);
  assert.equal(soon.triggeredAlert?.severity, 'warning');

  // Expired (-3 days) -> Red + urgent alert
  const expired = evaluateSoatValidity(
    {
      ...def.soat,
      status: 'verified',
      issueDate: '2025-12-01',
      expiryDate: '2026-12-01',
    },
    def.alertConfig,
    fixedNow
  );
  assert.equal(expired.tone, 'red');
  assert.equal(expired.daysRemaining, -3);
  assert.equal(expired.triggeredAlert?.severity, 'urgent');
});

test('evaluateAllVehicleInsuranceAlerts combines SOAT and Todo Riesgo reminders sorted by urgency', () => {
  const fixedNow = new Date(2026, 11, 4, 10, 0, 0);
  const state = createDefaultVehicleInsuranceState('KLO456');
  state.soat = {
    ...state.soat,
    status: 'verified',
    insurer: 'Seguros SURA',
    issueDate: '2025-12-20',
    expiryDate: '2026-12-20', // 16 days
  };
  state.todoRiesgoPolicies = [
    {
      id: 'tr1',
      insurer: 'Allianz Colombia',
      policyNumber: 'TR-9988',
      coverageType: 'todo_riesgo',
      issueDate: '2025-12-10',
      expiryDate: '2026-12-10', // 6 days
      alertDaysBefore: 30,
      deductibleNote: '1 SMMLV',
      assistancePhone: '#265',
      documentId: null,
    },
  ];

  const alerts = evaluateAllVehicleInsuranceAlerts(state, fixedNow);
  assert.equal(alerts.length, 2);
  assert.equal(alerts[0].kind, 'todo_riesgo');
  assert.equal(alerts[0].daysRemaining, 6);
  assert.equal(alerts[1].kind, 'soat');
  assert.equal(alerts[1].daysRemaining, 16);
});

test('validateDocumentSignature allows real PDF/PNG/JPEG/WebP and blocks disguised scripts/SVG/oversized files', () => {
  const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x2e, 0x37]);
  assert.equal(validateDocumentSignature(pdfBytes, 'application/pdf', 12000).valid, true);

  const fakeHtmlAsPdf = new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0x3e]);
  assert.equal(validateDocumentSignature(fakeHtmlAsPdf, 'application/pdf', 500).valid, false);

  assert.equal(validateDocumentSignature(pdfBytes, 'image/svg+xml', 500).valid, false);
  assert.equal(validateDocumentSignature(pdfBytes, 'application/pdf', 10 * 1024 * 1024).valid, false);

  assert.equal(sanitizeDownloadFilename('../../evil<script>.pdf'), '.._.._evil_script_.pdf');
});

test('authorized provider backend adapters never simulate quotes, policies, or checkout transactions', async () => {
  const dir = getAuthorizedProvidersDirectory();
  assert.equal(dir.country, 'CO');
  assert.ok(dir.providers.length >= 5);
  assert.equal(dir.runtLookupStatus, 'pending_credentials');

  const lookup = await lookupSoatByPlate('KLO456');
  assert.equal(lookup.ok, true);
  assert.equal(lookup.status, 'integration_pending');
  assert.equal(lookup.policy, null);

  const invalidLookup = await lookupSoatByPlate('123456');
  assert.equal(invalidLookup.ok, false);
  assert.equal(invalidLookup.status, 'invalid_plate');

  const quote = requestSoatQuotes({
    plate: 'MTR89G',
    vehicleType: 'moto',
    displacementCc: 199,
  });
  assert.equal(quote.ok, true);
  assert.equal(quote.simulated, false);
  assert.equal(quote.tariffCategory.categoryCode, 'MOTO_100_200');
  assert.ok(quote.offers.every((o) => o.quotedPriceCop === null && o.status === 'pending_commercial_agreement'));

  const checkout = requestAuthorizedCheckout({
    plate: 'KLO456',
    providerId: 'sura',
    product: 'soat',
  });
  assert.equal(checkout.ok, true);
  assert.equal(checkout.simulated, false);
  assert.equal(checkout.status, 'integration_pending');
  assert.ok(checkout.officialCheckoutUrl?.startsWith('https://'));

  // SSRF protection on outbound provider URLs
  assert.equal(isSafeProviderHttpsUrl('https://api.sura.example.com/soat'), true);
  assert.equal(isSafeProviderHttpsUrl('http://api.sura.example.com/soat'), false);
  assert.equal(isSafeProviderHttpsUrl('https://127.0.0.1/secret'), false);
  assert.equal(isSafeProviderHttpsUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeProviderHttpsUrl('https://10.0.0.1/internal'), false);
});

test('manual purchase tracking & tariff classifier produce accurate Spanish statuses', () => {
  const order = createManualOrderTracker({
    plate: 'KLO456',
    product: 'soat',
    providerId: 'bolivar',
    providerName: 'Seguros Bolívar',
  });
  assert.equal(order.status, 'redirected_to_provider');
  assert.equal(order.channel, 'external_official_portal');
  assert.equal(getPurchaseStatusMeta(order.status).tone, 'yellow');
  assert.equal(getPurchaseStatusMeta('policy_verified').tone, 'green');
  assert.ok(classifySoatCategoryClient('moto', 160).includes('100 – 200 cc'));
});
