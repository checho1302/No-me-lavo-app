import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VehicleIntelligenceService,
  type VehicleIntelligenceProviderAdapter,
  type VehicleIntelligenceQueryInput,
} from './vehicleIntelligenceService.ts';
import type { PlacApiFullBundle } from '../src/utils/placapiFullTypes.ts';
import type { ProviderContributionPayload } from '../src/utils/vehicleIntelligenceTypes.ts';
import { normalizeVerifikOwnersResponse } from './verifikProvider.ts';
import { buildSanitizedVehicleIntelligencePayload } from '../src/utils/cloudPersistenceLogic.ts';

function makePlacApiSampleBundle(overrides?: Partial<PlacApiFullBundle>): PlacApiFullBundle {
  return {
    plate: 'ABC123',
    consultedAt: '2026-07-24T15:00:00.000Z',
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
    soat: {
      vigente: {
        numeroPoliza: '1508006948335000',
        aseguradora: 'SBS SEGUROS',
        fechaExpedicion: '2025-09-20',
        fechaInicio: '2025-09-20',
        fechaVencimiento: '2026-09-19',
        estado: 'VIGENTE',
        tarifaTipo: '120',
      },
      historico: [],
      diasParaVencer: 57,
    },
    rtm: {
      vigente: {
        numeroCertificado: '189733821',
        cda: 'CDA FONTIBON S.A.S',
        fechaExpedicion: '2025-09-22',
        fechaVencimiento: '2026-09-22',
        estado: 'APROBADA',
        vigente: true,
      },
      historico: [],
      exento: false,
      diasParaVencer: 60,
    },
    antecedentes: {
      tieneLimitaciones: false,
      embargos: [],
      prendas: [],
      reportesHurto: 'Sin reporte de hurto',
      resumen: 'Sin embargos ni limitaciones judiciales.',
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
    simit: {
      status: 'ok',
      totalDeuda: 0,
      comparendos: [],
      acuerdosPago: [],
    },
    impuesto: {
      estado: 'Al día',
      alDia: true,
      departamento: 'Bogotá D.C.',
      vigenciasPendientes: [],
      valorPendiente: 0,
      baseGravable: 90000000,
      fechaLimite: null,
      fechaDescuento: null,
    },
    fasecolda: {
      codigo: '05636023',
      valorComercial: 105000000,
      referencia: 'MAZDA CX-30',
      vigencia: '2026',
      origen: 'vin',
      fichaTecnica: [],
    },
    picoYPlaca: {
      ubicacion: { ciudad: 'Bogotá', departamento: 'Bogotá D.C.', origen: 'ciudad' },
      digitoPlaca: 'ultimo',
      tipoVehiculo: 'carro',
      aplicaHoy: false,
      puedeCircularHoy: true,
      horario: 'L–V, 6:00–21:00',
      detalle: 'Libre hoy',
      ciudades: [],
    },
    siniestros: {
      available: true,
      errorCode: null,
      errorMessage: null,
      perdidaTotal: false,
      totalReclamaciones: 0,
      reclamaciones: [],
      disclaimer: 'Sin reclamaciones registradas.',
    },
    licencia: {
      encontrada: true,
      estado: 'ACTIVO',
      organismoTransito: 'SDM BOGOTÁ',
      fechaExpedicion: '2024-01-01',
      fechaVencimiento: '2034-01-01',
      restricciones: null,
      categorias: [{ categoria: 'B1', fechaExpedicion: '2024-01-01', fechaVencimiento: '2034-01-01', estado: 'ACTIVA' }],
    },
    ...overrides,
  };
}

test('VehicleIntelligenceService normalizes PlacAPI + Verifik with full per-field attribution, detects inconsistencies, and preserves traceability', () => {
  const service = new VehicleIntelligenceService();
  const consultedAt = '2026-07-24T16:00:00.000Z';

  const verifikBlock = normalizeVerifikOwnersResponse({
    id: 'vfk_101',
    signature: { dateTime: '2026-07-24T15:55:00.000Z' },
    data: {
      plate: 'ABC123',
      owners: [
        {
          fullName: 'NOMBRE RESERVADO UNO',
          documentType: 'CC',
          documentNumber: '111222333',
          ownershipStartDate: '2021-06-01',
          ownershipEndDate: '2024-01-10',
          pledge: 'Levantada',
        },
        {
          fullName: 'NOMBRE RESERVADO DOS',
          documentType: 'CC',
          documentNumber: '444555666',
          ownershipStartDate: '2024-01-11',
          ownershipEndDate: null,
          entity: 'BANCOLOMBIA S.A.',
          financingType: 'Crédito vehicular',
          pledge: 'Prenda vigente',
        },
      ],
    },
  });

  const placBundle = makePlacApiSampleBundle(); // PlacAPI reports 1 owner and tienePrendas=false!

  const { intelligence, combinedBundle } = service.normalizeContributions({
    plate: 'ABC123',
    reportId: 'vis_ABC123_test1',
    consultedAt,
    contributions: [
      {
        providerId: 'placapi',
        providerName: 'PlacAPI',
        capabilities: [
          'technical_specs',
          'runt',
          'soat',
          'rtm',
          'fines_simit',
          'taxes',
          'commercial_valuation',
          'accidents_claims',
          'liens_embargoes',
          'pledges',
          'theft_report',
          'driver_license',
          'pico_y_placa',
          'transfer_eligibility',
        ],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 420,
        consultedAt,
        updatedAt: '2026-07-24T15:00:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: false,
          policyNote: 'PlacAPI 30d',
        },
        message: 'OK',
        placApiBundle: placBundle,
      },
      {
        providerId: 'verifik',
        providerName: 'Verifik',
        capabilities: ['ownership_history', 'financing_history', 'pledges'],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 310,
        consultedAt,
        updatedAt: '2026-07-24T15:55:00.000Z',
        retention: {
          maxRetentionDays: 15,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: true,
          policyNote: 'Verifik 15d',
        },
        message: 'OK',
        verifikBlock,
      },
    ],
  });

  // Strict attribution on every datum
  assert.equal(intelligence.completeness, 'complete');
  assert.equal(intelligence.isPartial, false);
  assert.equal(intelligence.identity.brand.value, 'MAZDA');
  assert.equal(intelligence.identity.brand.source, 'placapi');
  assert.equal(intelligence.identity.brand.verificationStatus, 'verified');
  assert.equal(intelligence.identity.brand.availability, 'available');
  assert.equal(intelligence.identity.brand.consultedAt, consultedAt);
  assert.equal(intelligence.identity.brand.updatedAt, '2026-07-24T15:00:00.000Z');

  // Strictest retention across contributing providers (min(30, 15) = 15)
  assert.equal(intelligence.retention.effectiveRetentionDays, 15);
  assert.equal(intelligence.retention.byProvider.length, 2);

  // Positive risk confirmation when sources explicitly confirmed zero records
  assert.equal(intelligence.obligations.fines.confirmedClear, true);
  assert.equal(intelligence.historyAndRisks.accidentsAndClaims.confirmedClear, true);
  assert.equal(intelligence.historyAndRisks.liensAndEmbargoes.confirmedClear, true);
  assert.equal(intelligence.historyAndRisks.theftReport.confirmedClear, true);

  // Conservative risk flag on pledges (Verifik flagged active pledge despite PlacAPI false)
  assert.equal(intelligence.historyAndRisks.pledges.confirmedClear, false);
  assert.equal(intelligence.historyAndRisks.pledges.detail?.activePledge, true);

  // Cross-provider inconsistencies detected & full traceability retained
  const ownersInc = intelligence.inconsistencies.find((i) => i.field === 'ownersCount');
  assert.ok(ownersInc);
  assert.equal(ownersInc.severity, 'warning');
  assert.equal(ownersInc.chosenProviderId, 'verifik');
  assert.equal(ownersInc.chosenValue, 2);
  assert.equal(intelligence.traceability.ownersCount.length, 2);

  const pledgeInc = intelligence.inconsistencies.find((i) => i.field === 'hasActivePledge');
  assert.ok(pledgeInc);
  assert.equal(pledgeInc.severity, 'critical');
  assert.equal(pledgeInc.resolutionStrategy, 'conservative_risk_flag');
  assert.equal(pledgeInc.chosenValue, true);

  // Zero third-party PII in entire unified output + combined bundle
  const serialized = JSON.stringify({ intelligence, combinedBundle });
  assert.equal(serialized.includes('RESERVADO'), false);
  assert.equal(serialized.includes('111222333'), false);
  assert.equal(serialized.includes('444555666'), false);
});

test('VehicleIntelligenceService NEVER interprets empty fields or provider errors as absence of fines, accidents, embargoes, pledges, or theft', () => {
  const service = new VehicleIntelligenceService();
  const consultedAt = '2026-07-24T16:00:00.000Z';

  // PlacAPI returned vehicle specs, but SIMIT returned null status, siniestros failed, and antecedentes.resumen/reportesHurto are empty!
  const emptyRiskBundle = makePlacApiSampleBundle({
    simit: { status: null, totalDeuda: 0, comparendos: [], acuerdosPago: [] },
    siniestros: {
      available: false,
      errorCode: 'TIMEOUT',
      errorMessage: 'Aseguradoras sin respuesta',
      perdidaTotal: null,
      totalReclamaciones: 0,
      reclamaciones: [],
      disclaimer: '',
    },
    antecedentes: {
      tieneLimitaciones: false,
      embargos: [],
      prendas: [],
      reportesHurto: null,
      resumen: '',
    },
    traspaso: undefined,
  });

  const { intelligence } = service.normalizeContributions({
    plate: 'ABC123',
    reportId: 'vis_ABC123_empty',
    consultedAt,
    contributions: [
      {
        providerId: 'placapi',
        providerName: 'PlacAPI',
        capabilities: [
          'technical_specs',
          'fines_simit',
          'accidents_claims',
          'liens_embargoes',
          'pledges',
          'theft_report',
        ],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 300,
        consultedAt,
        updatedAt: consultedAt,
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: false,
          policyNote: 'PlacAPI 30d',
        },
        message: 'OK',
        placApiBundle: emptyRiskBundle,
      },
    ],
  });

  // CRITICAL: Every unconfirmed risk domain must have confirmedClear === null (NEVER true!)
  assert.equal(intelligence.obligations.fines.confirmedClear, null);
  assert.equal(intelligence.obligations.fines.verificationStatus, 'unavailable');
  assert.equal(intelligence.obligations.fines.availability, 'empty_not_confirmed');

  assert.equal(intelligence.historyAndRisks.accidentsAndClaims.confirmedClear, null);
  assert.equal(intelligence.historyAndRisks.accidentsAndClaims.verificationStatus, 'query_error');
  assert.equal(intelligence.historyAndRisks.accidentsAndClaims.availability, 'provider_error');

  assert.equal(intelligence.historyAndRisks.liensAndEmbargoes.confirmedClear, null);
  assert.equal(intelligence.historyAndRisks.liensAndEmbargoes.verificationStatus, 'unavailable');

  assert.equal(intelligence.historyAndRisks.pledges.confirmedClear, null);
  assert.equal(intelligence.historyAndRisks.pledges.verificationStatus, 'unavailable');

  assert.equal(intelligence.historyAndRisks.theftReport.confirmedClear, null);
  assert.equal(intelligence.historyAndRisks.theftReport.verificationStatus, 'unavailable');

  // Because siniestros had a query_error, result is marked partial
  assert.equal(intelligence.completeness, 'partial');
  assert.equal(intelligence.isPartial, true);
});

test('VehicleIntelligenceService differentiates verified, stale, unavailable, and query_error, handles partial failures, and supports pluggable future providers without rebuild', async () => {
  const consultedAt = '2026-07-24T16:00:00.000Z';

  // Adapter 1: throws an unexpected error (query_error)
  const failingPlacAdapter: VehicleIntelligenceProviderAdapter = {
    id: 'placapi',
    name: 'PlacAPI',
    priority: 100,
    capabilities: ['technical_specs', 'fines_simit'],
    retention: {
      maxRetentionDays: 30,
      freshnessTtlHours: 24,
      requiresThirdPartyPiiScrubbing: false,
      policyNote: 'PlacAPI 30d',
    },
    isConfigured: () => true,
    query: async () => {
      throw new Error('Upstream 503');
    },
  };

  // Adapter 2: unconfigured provider (unavailable)
  const unconfiguredVerifik: VehicleIntelligenceProviderAdapter = {
    id: 'verifik',
    name: 'Verifik',
    priority: 95,
    capabilities: ['ownership_history', 'pledges'],
    retention: {
      maxRetentionDays: 30,
      freshnessTtlHours: 24,
      requiresThirdPartyPiiScrubbing: true,
      policyNote: 'Verifik 30d',
    },
    isConfigured: () => false,
    query: async (): Promise<ProviderContributionPayload> => ({
      providerId: 'verifik',
      providerName: 'Verifik',
      capabilities: ['ownership_history', 'pledges'],
      configured: false,
      attempted: false,
      ok: false,
      fromCache: false,
      latencyMs: 0,
      consultedAt,
      updatedAt: null,
      retention: {
        maxRetentionDays: 30,
        freshnessTtlHours: 24,
        requiresThirdPartyPiiScrubbing: true,
        policyNote: 'Verifik 30d',
      },
      statusOverride: 'unavailable',
      message: 'Pendiente de credenciales',
    }),
  };

  const service = new VehicleIntelligenceService([failingPlacAdapter, unconfiguredVerifik]);

  // Dynamically register a 3rd future provider (stale cached valuation + verified SIMIT) with zero app rebuild!
  const futureDirectProvider: VehicleIntelligenceProviderAdapter = {
    id: 'fasecolda_direct',
    name: 'Fasecolda Directo (Nuevo Proveedor)',
    priority: 110,
    capabilities: ['commercial_valuation', 'technical_specs'],
    retention: {
      maxRetentionDays: 14,
      freshnessTtlHours: 12,
      requiresThirdPartyPiiScrubbing: false,
      policyNote: 'Licencia Fasecolda 14d',
    },
    isConfigured: () => true,
    query: async (_input: VehicleIntelligenceQueryInput): Promise<ProviderContributionPayload> => ({
      providerId: 'fasecolda_direct',
      providerName: 'Fasecolda Directo (Nuevo Proveedor)',
      capabilities: ['commercial_valuation', 'technical_specs'],
      configured: true,
      attempted: true,
      ok: true,
      fromCache: true,
      latencyMs: 45,
      consultedAt,
      // 48h old -> exceeds freshnessTtlHours (12h) -> must classify as 'stale'!
      updatedAt: '2026-07-22T16:00:00.000Z',
      retention: {
        maxRetentionDays: 14,
        freshnessTtlHours: 12,
        requiresThirdPartyPiiScrubbing: false,
        policyNote: 'Licencia Fasecolda 14d',
      },
      message: 'Desde caché Fasecolda',
      genericPatch: {
        identity: { brand: 'TOYOTA', line: 'COROLLA CROSS', modelYear: '2024' },
        commercialValuation: {
          fasecoldaCode: '09012011',
          commercialValueCop: 132000000,
          reference: 'TOYOTA COROLLA CROSS',
          validityYear: '2026',
        },
      },
    }),
  };

  service.registerProvider(futureDirectProvider);
  assert.equal(service.listProviders().length, 3);
  assert.equal(service.listProviders()[0].id, 'fasecolda_direct');

  const res = await service.queryVehicle({
    plate: 'ABC123',
    docType: 'CC',
    docNumber: '1020304050',
    callerId: 'uid_tester',
  });

  assert.equal(res.ok, true);
  assert.equal(res.status, 'partial');
  assert.equal(res.completeness, 'partial');
  assert.equal(res.isPartial, true);
  assert.ok(res.intelligence);

  // Verify all 4 statuses appear distinctly across the unified report
  assert.equal(res.intelligence.providers.find((p) => p.providerId === 'placapi')?.status, 'query_error');
  assert.equal(res.intelligence.providers.find((p) => p.providerId === 'verifik')?.status, 'unavailable');
  assert.equal(res.intelligence.providers.find((p) => p.providerId === 'fasecolda_direct')?.status, 'stale');

  // Available data from the working future provider is preserved even though PlacAPI threw
  assert.equal(res.intelligence.identity.brand.value, 'TOYOTA');
  assert.equal(res.intelligence.identity.brand.source, 'fasecolda_direct');
  assert.equal(res.intelligence.identity.brand.verificationStatus, 'stale');
  assert.equal(res.intelligence.obligations.commercialValuation.value?.commercialValueCop, 132000000);
  assert.equal(res.intelligence.obligations.fines.verificationStatus, 'query_error');
  assert.equal(res.intelligence.obligations.fines.confirmedClear, null);
  assert.equal(res.intelligence.retention.effectiveRetentionDays, 14);

  // Cloud Firestore payload respects strictest retention (min(14, user 30) = 14) and strips PII
  const cloudDoc = buildSanitizedVehicleIntelligencePayload({
    uid: 'uid_tester',
    vehicleId: 'veh_1',
    intelligence: res.intelligence,
  });
  assert.ok(cloudDoc);
  assert.equal(cloudDoc.effectiveRetentionDays, 14);
  assert.equal(cloudDoc.isPartial, true);
  assert.equal(cloudDoc.thirdPartyPiiProtected, true);
  assert.equal(cloudDoc.riskSummary.fines.confirmedClear, null);
  assert.equal(cloudDoc.riskSummary.fines.status, 'query_error');
});
