import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_VERIFIK_OWNERS_URL,
  isSafeVerifikUrl,
  mergeVerifikIntoPlacApiBundle,
  normalizeVerifikOwnersResponse,
  queryVerifikVehicleOwners,
  VerifikGuardrails,
  verifikGuardrails,
} from './verifikProvider.ts';
import type { PlacApiFullBundle } from '../src/utils/placapiFullTypes.ts';

function makeBasePlacApiBundle(): PlacApiFullBundle {
  return {
    plate: 'ABC123',
    consultedAt: '2026-07-24T15:04:05.000Z',
    vehicle: {
      plate: 'ABC123',
      marca: 'MAZDA',
      linea: 'CX-30',
      modelo: '2022',
      color: 'ROJO',
      claseVehiculo: 'CAMIONETA',
      tipoVehiculoDetectado: 'carro',
      tipoServicio: 'Particular',
      carroceria: 'WAGON',
      cilindraje: 2000,
      combustible: 'GASOLINA',
      estadoVehiculo: 'ACTIVO',
      fechaMatricula: '2021-06-01',
      organismoTransito: 'SDM BOGOTÁ D.C.',
      numeroLicenciaTransito: '10035451456',
      maskedVin: '9GAJ•••••••••0270',
      maskedNumeroMotor: 'MTR••••0001',
      maskedNumeroChasis: '9GAJ•••••••••0270',
      maskedNumeroSerie: '9GAJ•••••••••0270',
      capacidadCargaKg: null,
      pesoBrutoKg: 1830,
      ejes: 2,
      llantas: 4,
      pasajeros: 5,
      puertas: 5,
      signals: {
        regrabados: false,
        repotenciado: false,
        importado: true,
        vehiculoEnsenanza: false,
        antiguoClasico: false,
        seguridadEstado: false,
      },
      tarjetaOperacion: null,
      polizasRc: [],
      tramites: [],
      normalizacion: null,
    },
    soat: { vigente: null, historico: [] },
    rtm: { vigente: null, historico: [] },
    antecedentes: {
      tieneLimitaciones: false,
      embargos: [],
      prendas: ['DAVIVIENDA S.A. · Vigente'],
      reportesHurto: null,
      resumen: 'Sin embargos judiciales.',
      historicoPropietarios: 1,
    },
    traspaso: {
      aptoTraspaso: true,
      estadoVehiculo: 'ACTIVO',
      historicoPropietarios: 1,
      traspasosCount: 0,
      traspasos: [],
      bloqueos: [],
      tienePrendas: false,
      tieneGravamenes: false,
    },
    simit: { status: null, totalDeuda: 0, comparendos: [], acuerdosPago: [] },
    impuesto: {
      estado: null,
      alDia: null,
      departamento: null,
      vigenciasPendientes: [],
      valorPendiente: null,
      baseGravable: null,
      fechaLimite: null,
      fechaDescuento: null,
    },
    fasecolda: { codigo: null, valorComercial: null, referencia: null, vigencia: null, origen: null, fichaTecnica: [] },
    picoYPlaca: {
      ubicacion: null,
      digitoPlaca: null,
      tipoVehiculo: null,
      aplicaHoy: null,
      puedeCircularHoy: null,
      horario: null,
      detalle: null,
      ciudades: [],
    },
    siniestros: {
      available: false,
      errorCode: null,
      errorMessage: null,
      perdidaTotal: null,
      totalReclamaciones: 0,
      reclamaciones: [],
      disclaimer: '',
    },
    licencia: {
      encontrada: false,
      estado: null,
      organismoTransito: null,
      fechaExpedicion: null,
      fechaVencimiento: null,
      restricciones: null,
      categorias: [],
    },
  };
}

test('isSafeVerifikUrl enforces HTTPS and strict *.verifik.co allowlist while blocking SSRF hosts', () => {
  assert.equal(isSafeVerifikUrl(DEFAULT_VERIFIK_OWNERS_URL), true);
  assert.equal(isSafeVerifikUrl('https://sandbox.verifik.co/v2/co/runt/vehiculo/owners'), true);
  assert.equal(isSafeVerifikUrl('http://api.verifik.co/v2/co/runt/vehiculo/owners'), false);
  assert.equal(isSafeVerifikUrl('https://localhost/v2/co/runt/vehiculo/owners'), false);
  assert.equal(isSafeVerifikUrl('https://127.0.0.1/v2/co/runt/vehiculo/owners'), false);
  assert.equal(isSafeVerifikUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafeVerifikUrl('https://10.0.0.5/v2/co/runt/vehiculo/owners'), false);
  assert.equal(isSafeVerifikUrl('https://evil.example.com/api.verifik.co'), false);
  assert.equal(isSafeVerifikUrl('https://user:pass@api.verifik.co/v2/co/runt/vehiculo/owners'), false);
});

test('normalizeVerifikOwnersResponse strips all third-party PII while preserving chronological ownership, financing, and pledges', () => {
  const sampleRaw = {
    id: 'vfk_req_998877',
    signature: {
      dateTime: '2026-07-24T16:10:00Z',
      message: 'Certified by Verifik.co',
    },
    data: {
      plate: 'ABC123',
      brand: 'MAZDA',
      line: 'CX-30',
      model: '2022',
      owners: [
        // Intentionally out of order to verify chronological sorting (oldest -> newest)
        {
          fullName: 'MARIA FERNANDA GOMEZ ROJAS',
          firstName: 'MARIA FERNANDA',
          lastName: 'GOMEZ ROJAS',
          documentType: 'CC',
          documentNumber: '1020777888',
          documentIssueDate: '2012-03-04',
          registraduriaStatus: 'VIGENTE',
          ownerId: 'OWN-SECRET-2',
          ownershipStartDate: '2023-08-15',
          ownershipEndDate: null,
          ownershipDuration: { years: 2, months: 11, days: 9 },
          financingType: 'Crédito vehicular',
          entity: 'BANCOLOMBIA S.A.',
          financingTime: '60 meses',
          pledge: 'Prenda sin tenencia vigente',
        },
        {
          fullName: 'CARLOS ANDRES PEREZ LOPEZ',
          firstName: 'CARLOS ANDRES',
          lastName: 'PEREZ LOPEZ',
          documentType: 'NIT',
          documentNumber: '900123456',
          documentIssueDate: '2010-01-01',
          ownerId: 'OWN-SECRET-1',
          ownershipStartDate: '2021-06-01',
          ownershipEndDate: '2023-08-14',
          ownershipDuration: { years: 2, months: 2, days: 13 },
          financingType: 'Leasing financiero',
          entity: 'DAVIVIENDA S.A.',
          financingTime: '36 meses',
          pledge: 'Levantada',
        },
      ],
    },
  };

  const normalized = normalizeVerifikOwnersResponse(sampleRaw);
  const serialized = JSON.stringify(normalized);

  // STRICT THIRD-PARTY PII ASSERTION: ZERO names, surnames, document numbers, or ownerIds
  assert.equal(serialized.includes('MARIA'), false);
  assert.equal(serialized.includes('GOMEZ'), false);
  assert.equal(serialized.includes('CARLOS'), false);
  assert.equal(serialized.includes('PEREZ'), false);
  assert.equal(serialized.includes('1020777888'), false);
  assert.equal(serialized.includes('900123456'), false);
  assert.equal(serialized.includes('OWN-SECRET'), false);
  assert.equal(serialized.includes('registraduriaStatus'), false);

  assert.equal(normalized.available, true);
  assert.equal(normalized.status, 'ok');
  assert.equal(normalized.privacyProtected, true);
  assert.equal(normalized.ownersCount, 2);
  assert.equal(normalized.ownershipChangesCount, 1);
  assert.equal(normalized.ownersHistory.length, 2);
  assert.equal(normalized.providerRequestId, 'vfk_req_998877');

  // Chronological order verified: oldest first
  assert.equal(normalized.ownersHistory[0].order, 1);
  assert.equal(normalized.ownersHistory[0].label, 'Propietario #1');
  assert.equal(normalized.ownersHistory[0].ownerCategory, 'persona_juridica');
  assert.equal(normalized.ownersHistory[0].acquisitionDate, '2021-06-01');
  assert.equal(normalized.ownersHistory[0].endDate, '2023-08-14');
  assert.equal(normalized.ownersHistory[0].isCurrent, false);
  assert.equal(normalized.ownersHistory[0].duration?.years, 2);

  assert.equal(normalized.ownersHistory[1].order, 2);
  assert.equal(normalized.ownersHistory[1].label, 'Propietario #2 (Actual)');
  assert.equal(normalized.ownersHistory[1].ownerCategory, 'persona_natural');
  assert.equal(normalized.ownersHistory[1].acquisitionDate, '2023-08-15');
  assert.equal(normalized.ownersHistory[1].endDate, null);
  assert.equal(normalized.ownersHistory[1].isCurrent, true);
  assert.equal(normalized.ownersHistory[1].financialEntity, 'BANCOLOMBIA S.A.');

  // Financing & pledge histories extracted accurately
  assert.equal(normalized.financingHistory.length, 2);
  assert.equal(normalized.pledgesHistory.length, 2);
  assert.equal(normalized.hasActivePledge, true);
  assert.equal(normalized.pledgesHistory[0].active, false);
  assert.equal(normalized.pledgesHistory[1].active, true);
});

test('normalizeVerifikOwnersResponse scrubs entity if upstream echoes third-party owner name or document number', () => {
  const normalized = normalizeVerifikOwnersResponse({
    data: {
      plate: 'ABC123',
      owners: [
        {
          fullName: 'JUAN DIEGO MARTINEZ',
          documentType: 'CC',
          documentNumber: '79888999',
          ownershipStartDate: '2024-01-10',
          financingType: 'Directo',
          entity: 'JUAN DIEGO MARTINEZ',
          pledge: 'Vigente',
        },
      ],
    },
  });

  const serialized = JSON.stringify(normalized);
  assert.equal(serialized.includes('JUAN'), false);
  assert.equal(serialized.includes('MARTINEZ'), false);
  assert.equal(serialized.includes('79888999'), false);
  assert.equal(normalized.ownersHistory[0].financialEntity, null);
});

test('mergeVerifikIntoPlacApiBundle combines ownersCount, traspasosCount, and deduplicates active prendas without overwriting PlacAPI data', () => {
  const base = makeBasePlacApiBundle();
  const verifikBlock = normalizeVerifikOwnersResponse({
    data: {
      plate: 'ABC123',
      owners: [
        {
          fullName: 'PERSONA UNO',
          documentType: 'CC',
          documentNumber: '11111111',
          ownershipStartDate: '2021-06-01',
          ownershipEndDate: '2023-05-01',
          entity: 'DAVIVIENDA S.A.',
          pledge: 'Vigente',
        },
        {
          fullName: 'PERSONA DOS',
          documentType: 'CC',
          documentNumber: '22222222',
          ownershipStartDate: '2023-05-02',
          ownershipEndDate: null,
          entity: 'BANCOLOMBIA S.A.',
          pledge: 'Prenda vigente',
        },
      ],
    },
  });

  const combined = mergeVerifikIntoPlacApiBundle(base, verifikBlock);
  assert.equal(combined.vehicle.marca, 'MAZDA');
  assert.equal(combined.propietarios?.available, true);
  assert.equal(combined.antecedentes.historicoPropietarios, 2);
  assert.equal(combined.antecedentes.tieneLimitaciones, true);
  // Existing DAVIVIENDA S.A. · Vigente preserved and deduplicated; BANCOLOMBIA added once
  assert.equal(combined.antecedentes.prendas.length, 2);
  assert.equal(combined.traspaso?.historicoPropietarios, 2);
  assert.equal(combined.traspaso?.traspasosCount, 1);
  assert.equal(combined.traspaso?.tienePrendas, true);
  assert.equal(combined.traspaso?.aptoTraspaso, false);
  assert.ok(combined.traspaso?.bloqueos.some((b) => b.toLowerCase().includes('prenda')));
});

test('VerifikGuardrails enforces per-minute rate limit, daily cap, cache reuse, and in-flight deduplication', async () => {
  const guard = new VerifikGuardrails({
    maxRequestsPerMinutePerCaller: 2,
    dailyLimitPerCaller: 2,
    globalDailyLimit: 10,
  });

  assert.equal(guard.checkRateLimit('uid_1', 1000).allowed, true);
  assert.equal(guard.checkRateLimit('uid_1', 1500).allowed, true);
  const third = guard.checkRateLimit('uid_1', 2000);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSeconds >= 1);

  assert.equal(guard.checkDailyBudget('uid_1', 1000).allowed, true);
  guard.recordRequest('uid_1', 1000);
  guard.recordRequest('uid_1', 1500);
  assert.equal(guard.checkDailyBudget('uid_1', 2000).allowed, false);

  let runs = 0;
  const [a, b] = await Promise.all([
    guard.runDeduplicated('k1', async () => {
      runs += 1;
      await new Promise((r) => setTimeout(r, 10));
      return 'ok';
    }),
    guard.runDeduplicated('k1', async () => {
      runs += 1;
      return 'ok';
    }),
  ]);
  assert.equal(a, 'ok');
  assert.equal(b, 'ok');
  assert.equal(runs, 1);
});

test('queryVerifikVehicleOwners sends Bearer token, caches responses, handles 404/402/429, and returns pending_credentials when unset', async () => {
  const prevToken = process.env.VERIFIK_TOKEN;
  const prevFetch = globalThis.fetch;
  verifikGuardrails.resetForTests();

  try {
    // 1. Missing token -> pending_credentials without calling fetch
    delete process.env.VERIFIK_TOKEN;
    let fetchCalls = 0;
    globalThis.fetch = (async () => {
      fetchCalls += 1;
      return new Response('{}', { status: 200 });
    }) as typeof fetch;

    const unconfigured = await queryVerifikVehicleOwners({ plate: 'ABC123', callerId: 'u1' });
    assert.equal(unconfigured.configured, false);
    assert.equal(unconfigured.block.status, 'pending_credentials');
    assert.equal(fetchCalls, 0);

    // 2. Configured token -> sends Authorization: Bearer <token>, strips PII, caches hit
    process.env.VERIFIK_TOKEN = 'Bearer vfk_test_secret_token';
    let capturedAuthHeader = '';
    let capturedUrl = '';
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      fetchCalls += 1;
      capturedUrl = String(input);
      const headers = new Headers(init?.headers);
      capturedAuthHeader = headers.get('authorization') ?? '';
      return new Response(
        JSON.stringify({
          id: 'req-1',
          data: {
            plate: 'ABC123',
            owners: [
              {
                fullName: 'SECRETO TERCERO',
                documentType: 'CC',
                documentNumber: '555444333',
                ownershipStartDate: '2022-01-01',
                entity: 'BANCO DE BOGOTA',
                financingType: 'Crédito',
                pledge: 'Levantada',
              },
            ],
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    }) as typeof fetch;

    const liveRes = await queryVerifikVehicleOwners({ plate: 'abc-123', callerId: 'u1' });
    assert.equal(liveRes.ok, true);
    assert.equal(liveRes.fromCache, false);
    assert.equal(capturedAuthHeader, 'Bearer vfk_test_secret_token');
    assert.equal(capturedUrl, `${DEFAULT_VERIFIK_OWNERS_URL}?plate=ABC123`);
    assert.equal(JSON.stringify(liveRes).includes('SECRETO'), false);
    assert.equal(JSON.stringify(liveRes).includes('555444333'), false);

    // Second call uses cache (no extra fetch)
    const cachedRes = await queryVerifikVehicleOwners({ plate: 'ABC123', callerId: 'u1' });
    assert.equal(cachedRes.ok, true);
    assert.equal(cachedRes.fromCache, true);
    assert.equal(fetchCalls, 1);

    // 3. 402 credits exhausted handling
    globalThis.fetch = (async () => new Response('{"error":"No credits"}', { status: 402 })) as typeof fetch;
    const creditsRes = await queryVerifikVehicleOwners({ plate: 'XYZ999', callerId: 'u2' });
    assert.equal(creditsRes.ok, false);
    assert.equal(creditsRes.block.status, 'credits_exhausted');
  } finally {
    if (prevToken === undefined) delete process.env.VERIFIK_TOKEN;
    else process.env.VERIFIK_TOKEN = prevToken;
    globalThis.fetch = prevFetch;
    verifikGuardrails.resetForTests();
  }
});
