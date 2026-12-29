import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPremiumVehicleHistoryReport,
  filterPremiumHistoriesForVehicle,
  PREMIUM_HISTORY_SECTION_ORDER,
  reconstructPremiumHistoryFromCloudDoc,
  sanitizePremiumVehicleHistoryForCloud,
} from './premiumVehicleHistoryLogic.ts';
import type { GarageVehicleRecord } from './garageLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';
import { createDefaultVehicleProfile } from './vehicleLogic.ts';
import { VehicleIntelligenceService } from '../../server/vehicleIntelligenceService.ts';
import type { ProviderContributionPayload } from './vehicleIntelligenceTypes.ts';

function makeSampleVehicle(): GarageVehicleRecord {
  const profile = createDefaultVehicleProfile();
  profile.vehicle = {
    type: 'carro',
    brand: 'MAZDA',
    model: 'CX-30 GRAND TOURING',
    displacementCc: '2000',
    plate: 'ABC123',
    year: '2023',
  };
  profile.odometer = {
    currentKm: 24500,
    updatedAt: '2026-05-01T12:00:00.000Z',
    history: [
      { id: 'o1', date: '2025-11-15', km: 18200 },
      { id: 'o2', date: '2025-05-10', km: 11400 },
    ],
  };
  profile.maintenanceHistory = [
    {
      id: 'm1',
      date: '2026-02-20',
      type: 'Cambio de aceite sintético',
      km: 21000,
      costCop: 380000,
    },
  ];
  profile.documents = {
    soatExpiryDate: '2026-12-30',
    rtmExpiryDate: '2027-01-15',
  };

  return {
    id: 'veh_abc123',
    plate: 'ABC123',
    createdAt: '2025-01-01T00:00:00.000Z',
    updatedAt: '2026-05-01T12:00:00.000Z',
    profile,
    meta: {
      line: 'CX-30',
      color: 'ROJO DIAMANTE',
      vehicleClassLabel: 'Automóvil',
      bodywork: 'CAMIONETA',
      fuelType: 'GASOLINA',
      sideImageStoragePath: 'users/uid_test_1/vehicles/veh_abc123/side.webp',
      sideImageUrl: null,
      sideImageSource: 'user_photo',
      city: 'bogota',
      serviceType: 'particular',
      powertrain: 'combustion',
      specsStatus: 'verified',
      specsCheckedAt: '2026-05-01T12:00:00.000Z',
      soatInsurer: 'Seguros Bolívar',
      soatCheckedAt: '2026-05-01T12:00:00.000Z',
      rtmCdaName: 'CDA Automas',
      rtmCheckedAt: '2026-05-01T12:00:00.000Z',
      fines: {
        consultationStatus: 'pending',
        lastCheckedAt: null,
        sourceLabel: 'SIMIT',
        items: [],
      },
      taxes: {
        consultationStatus: 'pending',
        year: 2026,
        status: 'pending_query',
        dueDate: null,
        discountDueDate: null,
        amountCop: null,
        lastCheckedAt: null,
        sourceLabel: 'Secretaría de Hacienda',
      },
      maintenanceReminders: [],
    },
  };
}

function makeSamplePlacBundle(): PlacApiFullBundle {
  return {
    plate: 'ABC123',
    reportId: 'rep_abc123_full',
    consultedAt: '2026-06-01T10:00:00.000Z',
    vehicle: {
      plate: 'ABC123',
      marca: 'MAZDA',
      linea: 'CX-30',
      modelo: '2023',
      color: 'ROJO',
      claseVehiculo: 'CAMIONETA',
      tipoVehiculoDetectado: 'carro',
      tipoServicio: 'PARTICULAR',
      carroceria: 'WAGON',
      cilindraje: 1998,
      combustible: 'GASOLINA',
      estadoVehiculo: 'ACTIVO',
      fechaMatricula: '2022-12-10',
      organismoTransito: 'SDM BOGOTA',
      numeroLicenciaTransito: null,
      maskedNumeroSerie: null,
      maskedNumeroMotor: 'PE2••••9988',
      maskedNumeroChasis: '3MV••••1234',
      maskedVin: '3MV••••1234',
      capacidadCargaKg: null,
      pesoBrutoKg: null,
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
      tramites: [
        {
          fecha: '2024-03-14',
          tipo: 'Traspaso de propiedad',
          estado: 'AUTORIZADO',
          organismo: 'SDM BOGOTA',
          detalle: null,
        },
      ],
      normalizacion: null,
    },
    soat: {
      vigente: {
        numeroPoliza: 'SOAT-998877',
        aseguradora: 'Seguros Sura',
        fechaExpedicion: '2025-12-29',
        fechaInicio: '2025-12-30',
        fechaVencimiento: '2026-12-30',
        estado: 'VIGENTE',
        tarifaTipo: null,
      },
      historico: [
        {
          numeroPoliza: 'SOAT-887766',
          aseguradora: 'Seguros Bolívar',
          fechaExpedicion: '2024-12-28',
          fechaInicio: '2024-12-30',
          fechaVencimiento: '2025-12-30',
          estado: 'NO VIGENTE',
          tarifaTipo: null,
        },
      ],
    },
    rtm: {
      vigente: null,
      exento: true,
      historico: [],
    },
    antecedentes: {
      tieneLimitaciones: false,
      resumen: 'Sin embargos ni limitaciones judiciales registradas en RUNT.',
      prendas: [],
      embargos: [],
      reportesHurto: 'SIN REPORTE',
      historicoPropietarios: 2,
    },
    traspaso: {
      aptoTraspaso: true,
      estadoVehiculo: 'ACTIVO',
      tienePrendas: false,
      tieneGravamenes: false,
      historicoPropietarios: 2,
      traspasosCount: 1,
      traspasos: [],
      bloqueos: [],
    },
    simit: {
      status: 'clean',
      totalDeuda: 0,
      comparendos: [],
      acuerdosPago: [],
    },
    impuesto: {
      estado: 'AL DIA',
      departamento: 'Bogotá D.C.',
      alDia: true,
      vigenciasPendientes: [],
      valorPendiente: 0,
      baseGravable: 105000000,
      fechaLimite: '2026-07-15',
      fechaDescuento: '2026-05-25',
      anios: [{ anio: 2026, pagado: true, valor: 2150000 }],
    },
    fasecolda: {
      codigo: '05606022',
      valorComercial: 112500000,
      referencia: 'MAZDA CX-30 GRAND TOURING 2.0 AT',
      origen: 'Fasecolda',
      vigencia: '2026',
      fichaTecnica: [],
    },
    picoYPlaca: {
      ubicacion: { ciudad: 'Bogotá', departamento: 'Cundinamarca', origen: 'ciudad' },
      digitoPlaca: '3',
      tipoVehiculo: 'carro',
      aplicaHoy: true,
      puedeCircularHoy: false,
      horario: '06:00 - 21:00',
      detalle: 'Restricción placas terminadas en 1-5',
      ciudades: [],
    },
    siniestros: {
      available: true,
      totalReclamaciones: 1,
      perdidaTotal: false,
      reclamaciones: [
        {
          fecha: '2025-02-10',
          tipo: 'Daño parcial mayor - colisión delantera',
          aseguradora: 'Seguros Sura',
          amparo: 'Pérdida parcial daños',
          valorIndemnizado: 8400000,
          perdidaTotal: false,
          descripcion: 'Reparación de parachoques y farola izquierda.',
        },
      ],
      disclaimer: 'Información oficial aseguradora.',
      errorCode: null,
      errorMessage: null,
    },
    licencia: {
      encontrada: false,
      estado: null,
      organismoTransito: null,
      fechaExpedicion: null,
      fechaVencimiento: null,
      restricciones: null,
      categorias: [],
      errorCode: null,
      errorMessage: null,
    },
    propietarios: {
      provider: 'verifik',
      available: true,
      status: 'ok',
      consultedAt: '2026-06-01T10:00:00.000Z',
      providerCertifiedAt: '2026-06-01T09:58:00.000Z',
      providerRequestId: 'vk_req_123',
      ownersCount: 2,
      ownershipChangesCount: 1,
      hasActivePledge: false,
      ownersHistory: [
        {
          order: 1,
          label: 'Propietario #1',
          ownerCategory: 'persona_natural',
          isCurrent: false,
          acquisitionDate: '2022-12-10',
          endDate: '2024-03-14',
          duration: { totalDays: 460, years: 1, months: 3, days: 4, label: '1 año y 3 meses' },
          financingType: 'Crédito vehicular',
          financialEntity: 'Bancolombia',
          financingMonths: 48,
          pledgeStatus: 'LEVANTADA',
          pledgeActive: false,
        },
        {
          order: 2,
          label: 'Propietario #2 (Actual)',
          ownerCategory: 'persona_natural',
          isCurrent: true,
          acquisitionDate: '2024-03-14',
          endDate: null,
          duration: { totalDays: 809, years: 2, months: 2, days: 18, label: '2 años y 2 meses' },
          financingType: null,
          financialEntity: null,
          financingMonths: null,
          pledgeStatus: null,
          pledgeActive: false,
        },
      ],
      financingHistory: [
        {
          ownerOrder: 1,
          financialEntity: 'Bancolombia',
          financingType: 'Crédito vehicular',
          startDate: '2022-12-10',
          endDate: '2024-03-01',
          financingMonths: 48,
        },
      ],
      pledgesHistory: [
        {
          ownerOrder: 1,
          financialEntity: 'Bancolombia',
          financingType: 'Crédito vehicular',
          status: 'LEVANTADA',
          active: false,
          startDate: '2022-12-12',
          endDate: '2024-03-05',
        },
      ],
      privacyProtected: true,
      privacyNotice: 'Uso autorizado bajo Ley 1581.',
      errorMessage: null,
    },
    sourceNotices: [],
  };
}

describe('PremiumVehicleHistoryLogic (Historial Vehicular Premium)', () => {
  it('generates all 16 mandatory sections in exact order from consolidated PlacAPI + Verifik intelligence', () => {
    const vehicle = makeSampleVehicle();
    const bundle = makeSamplePlacBundle();
    const vis = new VehicleIntelligenceService();

    const contributions: ProviderContributionPayload[] = [
      {
        providerId: 'placapi',
        providerName: 'PlacAPI (RUNT, SOAT, RTM, SIMIT, Impuestos, Fasecolda y Siniestros)',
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
          'transfer_eligibility',
        ],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 320,
        consultedAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: false,
          policyNote: 'Retención 30 días PlacAPI',
        },
        message: 'PlacAPI OK',
        placApiBundle: bundle,
      },
      {
        providerId: 'verifik',
        providerName: 'Verifik (Propietarios Anónimos, Financiación y Prendas)',
        capabilities: ['ownership_history', 'financing_history', 'pledges'],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 280,
        consultedAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T09:58:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: true,
          policyNote: 'Retención 30 días Verifik',
        },
        message: 'Verifik OK',
        verifikBlock: bundle.propietarios!,
      },
    ];

    const { intelligence, combinedBundle } = vis.normalizeContributions({
      plate: 'ABC123',
      reportId: 'vis_abc123_test',
      consultedAt: '2026-06-01T10:00:00.000Z',
      contributions,
      nowMs: Date.parse('2026-06-01T10:05:00.000Z'),
    });

    const report = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      intelligence,
      bundle: combinedBundle,
      nowIso: '2026-06-01T10:05:00.000Z',
    });

    assert.equal(report.sections.length, 16);
    assert.deepEqual(
      report.sections.map((s) => s.id),
      [...PREMIUM_HISTORY_SECTION_ORDER]
    );
    assert.equal(report.plate, 'ABC123');
    assert.equal(report.brand, 'MAZDA');
    assert.equal(report.line, 'CX-30');
    assert.equal(report.year, '2023');
    assert.equal(report.thirdPartyPiiProtected, true);
    assert.equal(report.sideImageStoragePath, 'users/uid_test_1/vehicles/veh_abc123/side.webp');

    // Verify key consolidated sections
    const accidents = report.sections.find((s) => s.id === 'accidentes_siniestros')!;
    assert.equal(accidents.status, 'verified');
    assert.equal(accidents.confirmedClear, false);
    assert.equal(accidents.records.length, 1);

    const totalLoss = report.sections.find((s) => s.id === 'perdidas_totales')!;
    assert.equal(totalLoss.status, 'verified');
    assert.equal(totalLoss.confirmedClear, true);

    const repairs = report.sections.find((s) => s.id === 'reparaciones_indemnizadas')!;
    assert.equal(repairs.status, 'verified');
    assert.equal(repairs.records.length, 1);

    const owners = report.sections.find((s) => s.id === 'historial_propietarios')!;
    assert.equal(owners.status, 'verified');
    assert.equal(owners.records.length, 2);

    const financing = report.sections.find((s) => s.id === 'financiacion')!;
    assert.equal(financing.status, 'verified');
    assert.equal(financing.records.length, 1);

    const mileage = report.sections.find((s) => s.id === 'historial_kilometraje')!;
    assert.equal(mileage.status, 'verified');
    assert.equal(mileage.records.length, 4);
  });

  it('NEVER presents unknown, empty, or unconsulted risk sections as favorable', () => {
    const vehicle = makeSampleVehicle();
    vehicle.profile.odometer.currentKm = 0;
    vehicle.profile.odometer.history = [];
    vehicle.profile.maintenanceHistory = [];

    const report = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      intelligence: null,
      bundle: null,
      nowIso: '2026-06-01T10:00:00.000Z',
    });

    assert.equal(report.sections.length, 16);
    assert.equal(report.isAuthorizedConsultation, false);

    const mustNotBeFavorableIds = [
      'accidentes_siniestros',
      'perdidas_totales',
      'reparaciones_indemnizadas',
      'embargos_prendas',
      'limitaciones_propiedad',
      'multas_comparendos',
      'impuestos',
      'financiacion',
      'historial_kilometraje',
    ];

    for (const id of mustNotBeFavorableIds) {
      const sec = report.sections.find((s) => s.id === id)!;
      assert.equal(sec.status, 'unavailable', `${id} must be unavailable`);
      assert.equal(sec.confirmedClear, null, `${id} must NEVER be confirmedClear=true when unconsulted`);
      assert.ok(sec.cautionNotice, `${id} must include an explicit caution notice`);
    }
  });

  it('serializes cleanly for Firestore, scrubs third-party document numbers, and filters expired reports per provider retention', () => {
    const vehicle = makeSampleVehicle();
    const report = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      nowIso: '2026-06-01T10:00:00.000Z',
    });

    // Inject a synthetic raw third-party document string into a section summary to confirm scrubbing
    report.sections[2].summaryText = 'Propietario C.C. 1020304050 transferido';

    const sanitized = sanitizePremiumVehicleHistoryForCloud({
      uid: 'uid_test_1',
      report,
    });

    assert.equal(sanitized.ownerId, 'uid_test_1');
    assert.equal(sanitized.thirdPartyPiiProtected, true);
    assert.equal(sanitized.sections.length, 16);
    assert.ok(!sanitized.sections[2].summaryText.includes('1020304050'));
    assert.ok(sanitized.sections[2].summaryText.includes('[Documento protegido]'));
    assert.equal(sanitized.sideImageStoragePath, 'users/uid_test_1/vehicles/veh_abc123/side.webp');

    // Valid (non-expired) reconstruction
    const activeDoc = reconstructPremiumHistoryFromCloudDoc(
      sanitized.reportId,
      sanitized as unknown as Record<string, unknown>,
      Date.parse('2026-06-15T10:00:00.000Z')
    );
    assert.ok(activeDoc !== null);
    assert.equal(activeDoc!.sections.length, 16);

    // Expired reconstruction MUST return null (honoring provider retention expiry)
    const expiredDoc = reconstructPremiumHistoryFromCloudDoc(
      sanitized.reportId,
      sanitized as unknown as Record<string, unknown>,
      Date.parse('2026-08-01T10:00:00.000Z')
    );
    assert.equal(expiredDoc, null);

    // Strict per-vehicle filtering
    const otherPlateReport = buildPremiumVehicleHistoryReport({
      plate: 'XYZ789',
      nowIso: '2026-06-01T10:00:00.000Z',
    });
    const filtered = filterPremiumHistoriesForVehicle(
      [report, otherPlateReport],
      'ABC123',
      null,
      Date.parse('2026-06-15T10:00:00.000Z')
    );
    assert.equal(filtered.length, 1);
    assert.equal(filtered[0].plate, 'ABC123');
  });

  it('builds a chronological timeline across all 10 lifecycle categories with date, description, source, verification status, and confirmed-only ownership tenures', () => {
    const vehicle = makeSampleVehicle();
    const bundle = makeSamplePlacBundle();

    // Enrich sample bundle so all 10 lifecycle categories are present
    bundle.vehicle.tramites = [
      {
        fecha: '2024-03-14',
        tipo: 'Traspaso de propiedad',
        estado: 'AUTORIZADO',
        organismo: 'SDM BOGOTA',
        detalle: 'Cambio de titularidad C.C. 1018445566 autorizado',
      },
      {
        fecha: '2024-09-02',
        tipo: 'Duplicado de licencia de tránsito',
        estado: 'AUTORIZADO',
        organismo: 'SDM BOGOTA',
        detalle: 'Trámite realizado por NIT 900123456-7',
      },
    ];
    bundle.rtm = {
      vigente: {
        numeroCertificado: 'RTM-2025-001',
        cda: 'CDA Automas Norte',
        fechaExpedicion: '2025-11-20',
        fechaVencimiento: '2026-11-20',
        estado: 'VIGENTE',
        vigente: true,
      },
      exento: false,
      historico: [
        {
          numeroCertificado: 'RTM-2024-001',
          cda: 'CDA Automas Sur',
          fechaExpedicion: '2024-11-18',
          fechaVencimiento: '2025-11-18',
          estado: 'NO VIGENTE',
          vigente: false,
        },
      ],
    };
    bundle.siniestros.reclamaciones = [
      {
        fecha: '2025-02-10',
        tipo: 'Accidente de tránsito - colisión lateral',
        aseguradora: 'Seguros Sura',
        amparo: 'Pérdida parcial daños',
        valorIndemnizado: 8400000,
        perdidaTotal: false,
        descripcion: 'Choque lateral atendido en taller autorizado.',
      },
      {
        fecha: '2025-08-04',
        tipo: 'Siniestro por hurto parcial de espejos',
        aseguradora: 'Seguros Sura',
        amparo: 'Hurto parcial',
        valorIndemnizado: 2900000,
        perdidaTotal: false,
        descripcion: 'Reclamación de siniestro aprobada.',
      },
    ];
    bundle.siniestros.totalReclamaciones = 2;

    const vis = new VehicleIntelligenceService();
    const contributions: ProviderContributionPayload[] = [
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
          'transfer_eligibility',
        ],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 250,
        consultedAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T10:00:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: false,
          policyNote: 'Retención 30 días PlacAPI',
        },
        message: 'PlacAPI OK',
        placApiBundle: bundle,
      },
      {
        providerId: 'verifik',
        providerName: 'Verifik',
        capabilities: ['ownership_history', 'financing_history', 'pledges'],
        configured: true,
        attempted: true,
        ok: true,
        fromCache: false,
        latencyMs: 210,
        consultedAt: '2026-06-01T10:00:00.000Z',
        updatedAt: '2026-06-01T09:58:00.000Z',
        retention: {
          maxRetentionDays: 30,
          freshnessTtlHours: 24,
          requiresThirdPartyPiiScrubbing: true,
          policyNote: 'Retención 30 días Verifik',
        },
        message: 'Verifik OK',
        verifikBlock: bundle.propietarios!,
      },
    ];

    const { intelligence, combinedBundle } = vis.normalizeContributions({
      plate: 'ABC123',
      reportId: 'vis_abc123_timeline',
      consultedAt: '2026-06-01T10:00:00.000Z',
      contributions,
      nowMs: Date.parse('2026-06-01T10:05:00.000Z'),
    });

    const report = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      intelligence,
      bundle: combinedBundle,
      nowIso: '2026-06-01T10:05:00.000Z',
    });

    const tl = report.timeline;
    assert.equal(tl.thirdPartyPiiProtected, true);
    assert.ok(tl.totalEventsCount >= 10);

    // Every requested category must be present when backed by authorized data
    const expectedCategories = [
      'matricula_inicial',
      'cambio_propietario',
      'traspaso',
      'accidente',
      'siniestro',
      'constitucion_prenda',
      'levantamiento_prenda',
      'revision_tecnomecanica',
      'expedicion_seguro',
      'otro_tramite',
    ];
    for (const cat of expectedCategories) {
      assert.ok(
        tl.availableCategories.includes(cat as (typeof tl.availableCategories)[number]),
        `Expected timeline category ${cat} to be present`
      );
    }

    // Strict chronological ascending order for all dated events, and metadata completeness
    const dated = tl.events.filter((e) => e.date !== null);
    for (let i = 1; i < dated.length; i++) {
      assert.ok(
        dated[i - 1].date! <= dated[i].date!,
        `Expected chronological order: ${dated[i - 1].date} <= ${dated[i].date}`
      );
    }
    for (const evt of tl.events) {
      assert.ok(evt.displayDate.length > 0, 'Every event must have a displayDate');
      assert.ok(evt.description.length > 0, 'Every event must have a description');
      assert.ok(evt.sourceLabel.length > 0, 'Every event must have a sourceLabel');
      assert.ok(
        ['verified', 'stale', 'unavailable', 'query_error'].includes(evt.verificationStatus),
        'Every event must have a valid verificationStatus'
      );
      // Third-party document numbers must NEVER leak into timeline events
      assert.ok(!evt.description.includes('1018445566'), 'CC number must be scrubbed');
      assert.ok(!evt.description.includes('900123456'), 'NIT number must be scrubbed');
    }

    // Confirmed ownership count & tenure duration
    assert.equal(tl.ownershipSummary.ownersCountConfirmed, true);
    assert.equal(tl.ownershipSummary.ownersCount, 2);
    assert.equal(tl.ownershipSummary.ownershipChangesCount, 1);
    assert.equal(tl.ownershipSummary.tenures.length, 2);
    assert.equal(tl.ownershipSummary.tenures[0].label, 'Propietario #1');
    assert.equal(tl.ownershipSummary.tenures[0].durationConfirmed, true);
    assert.equal(tl.ownershipSummary.tenures[0].durationLabel, '1 año y 3 meses');
    assert.equal(tl.ownershipSummary.tenures[1].label, 'Propietario #2 (Actual)');
    assert.equal(tl.ownershipSummary.tenures[1].durationConfirmed, true);

    // Cloud round-trip preserves timeline cleanly
    const sanitized = sanitizePremiumVehicleHistoryForCloud({
      uid: 'uid_test_1',
      report,
    });
    assert.equal(sanitized.timeline.thirdPartyPiiProtected, true);
    assert.equal(sanitized.timeline.totalEventsCount, tl.totalEventsCount);

    const reconstructed = reconstructPremiumHistoryFromCloudDoc(
      sanitized.reportId,
      sanitized as unknown as Record<string, unknown>,
      Date.parse('2026-06-10T10:00:00.000Z')
    );
    assert.ok(reconstructed !== null);
    assert.equal(reconstructed!.timeline.totalEventsCount, tl.totalEventsCount);
    assert.equal(reconstructed!.timeline.ownershipSummary.ownersCount, 2);
  });

  it('never fabricates ownership counts, tenures, or events when unconfirmed and safely hydrates legacy cloud docs without timeline', () => {
    const vehicle = makeSampleVehicle();
    vehicle.profile.documents.soatExpiryDate = '';
    vehicle.profile.documents.rtmExpiryDate = '';
    vehicle.meta.soatCheckedAt = null;
    vehicle.meta.rtmCheckedAt = null;

    const unconsultedReport = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      intelligence: null,
      bundle: null,
      nowIso: '2026-06-01T10:00:00.000Z',
    });

    assert.equal(unconsultedReport.timeline.events.length, 0);
    assert.equal(unconsultedReport.timeline.ownershipSummary.ownersCountConfirmed, false);
    assert.equal(unconsultedReport.timeline.ownershipSummary.ownersCount, null);
    assert.equal(unconsultedReport.timeline.ownershipSummary.ownershipChangesCount, null);
    assert.equal(unconsultedReport.timeline.ownershipSummary.tenures.length, 0);

    // If an owner record lacks confirmed tenure dates, durationConfirmed MUST be false
    const partialBundle = makeSamplePlacBundle();
    partialBundle.propietarios!.ownersHistory = [
      {
        order: 1,
        label: 'Propietario #1',
        ownerCategory: 'persona_natural',
        isCurrent: false,
        acquisitionDate: null,
        endDate: null,
        duration: null,
        financingType: null,
        financialEntity: null,
        financingMonths: null,
        pledgeStatus: null,
        pledgeActive: false,
      },
    ];
    const partialReport = buildPremiumVehicleHistoryReport({
      plate: 'ABC123',
      vehicle,
      bundle: partialBundle,
      nowIso: '2026-06-01T10:00:00.000Z',
    });
    assert.equal(partialReport.timeline.ownershipSummary.tenures[0].durationConfirmed, false);
    assert.equal(partialReport.timeline.ownershipSummary.tenures[0].durationLabel, null);

    // Backward-compatibility: reconstructing an older cloud doc that has no `timeline` property
    const sanitizedLegacy = sanitizePremiumVehicleHistoryForCloud({
      uid: 'uid_test_1',
      report: unconsultedReport,
    }) as unknown as Record<string, unknown>;
    delete sanitizedLegacy.timeline;

    const hydratedLegacy = reconstructPremiumHistoryFromCloudDoc(
      'legacy_doc_1',
      sanitizedLegacy,
      Date.parse('2026-06-10T10:00:00.000Z')
    );
    assert.ok(hydratedLegacy !== null);
    assert.equal(hydratedLegacy!.timeline.thirdPartyPiiProtected, true);
    assert.equal(hydratedLegacy!.timeline.events.length, 0);
    assert.equal(hydratedLegacy!.timeline.ownershipSummary.ownersCountConfirmed, false);
  });
});

