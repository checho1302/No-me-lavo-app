import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGarageVehiclePatchFromPlacApiBundle,
  mergePlacApiBundleIntoFinesStore,
  mergePlacApiBundleIntoInsuranceStore,
  mergePlacApiBundleIntoRtmStore,
} from './placapiSyncLogic.ts';
import { createVehicleByPlate } from './garageLogic.ts';
import type { FinesStoreState } from './finesLogic.ts';
import type { InsuranceStoreState } from './insuranceLogic.ts';
import type { RtmPeritajeStoreState } from './rtmPeritajeLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';
import { sanitizeVerifikOwnershipTimelineForCloud } from './cloudPersistenceLogic.ts';

function makeRichBundle(): PlacApiFullBundle {
  return {
    plate: 'ABC123',
    consultedAt: '2026-07-24T15:04:05.000Z',
    vehicle: {
      plate: 'ABC123',
      marca: 'MAZDA',
      linea: 'CX-30',
      modelo: '2023',
      color: 'ROJO',
      claseVehiculo: 'CAMIONETA',
      tipoVehiculoDetectado: 'carro',
      tipoServicio: 'Particular',
      carroceria: 'WAGON',
      cilindraje: 2000,
      combustible: 'GASOLINA HÍBRIDO',
      estadoVehiculo: 'ACTIVO',
      fechaMatricula: '2023-03-15',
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
      tramites: [
        {
          tipo: 'TRÁMITE MATRÍCULA INICIAL',
          fecha: '2023-03-15',
          organismo: 'SDM BOGOTÁ D.C.',
          estado: 'AUTORIZADA',
          detalle: 'RNA',
        },
        {
          tipo: 'TRASPASO DE PROPIEDAD',
          fecha: '2025-02-10',
          organismo: 'SDM BOGOTÁ D.C.',
          estado: 'AUTORIZADA',
          detalle: 'RNA',
        },
      ],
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
      historico: [
        {
          numeroPoliza: '1508006948335000',
          aseguradora: 'SBS SEGUROS',
          fechaExpedicion: '2025-09-20',
          fechaInicio: '2025-09-20',
          fechaVencimiento: '2026-09-19',
          estado: 'VIGENTE',
          tarifaTipo: '120',
        },
        {
          numeroPoliza: '1508006948334000',
          aseguradora: 'SEGUROS SURA',
          fechaExpedicion: '2024-09-20',
          fechaInicio: '2024-09-20',
          fechaVencimiento: '2025-09-19',
          estado: 'VENCIDO',
          tarifaTipo: '120',
        },
      ],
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
      historico: [
        {
          numeroCertificado: '189733821',
          cda: 'CDA FONTIBON S.A.S',
          fechaExpedicion: '2025-09-22',
          fechaVencimiento: '2026-09-22',
          estado: 'APROBADA',
          vigente: true,
        },
      ],
      exento: false,
      diasParaVencer: 60,
    },
    antecedentes: {
      tieneLimitaciones: false,
      embargos: [],
      prendas: [],
      reportesHurto: null,
      resumen: 'Sin limitaciones reportadas.',
      historicoPropietarios: 2,
    },
    traspaso: {
      aptoTraspaso: true,
      estadoVehiculo: 'ACTIVO',
      historicoPropietarios: 2,
      traspasosCount: 1,
      traspasos: [],
      bloqueos: [],
      tienePrendas: false,
      tieneGravamenes: false,
    },
    simit: {
      status: 'danger',
      totalDeuda: 522700,
      comparendos: [
        {
          numero: '11001000000012345678',
          placa: 'ABC123',
          tipo: 'fotomulta',
          fecha: '2025-03-15',
          secretaria: 'SECRETARÍA DISTRITAL DE MOVILIDAD DE BOGOTÁ',
          departamento: 'Bogotá D.C.',
          estadoCartera: 'Pendiente',
          codigoInfraccion: 'C14',
          descripcion: 'No respetar pico y placa',
          valorOriginal: 522700,
          intereses: 0,
          valorPagar: 522700,
          estado: 'pendiente',
          asociadaDocumento: true,
          asociadaPlaca: true,
        },
      ],
      acuerdosPago: [],
    },
    impuesto: {
      estado: 'Pendiente',
      alDia: false,
      departamento: 'Bogotá D.C.',
      vigenciasPendientes: [2026],
      valorPendiente: 465000,
      baseGravable: 95000000,
      fechaLimite: '2026-07-31',
      fechaDescuento: '2026-05-15',
      portalUrl: 'https://www.haciendabogota.gov.co',
      anios: [
        { anio: 2025, valor: 438000, pagado: true },
        { anio: 2026, valor: 465000, pagado: false },
      ],
    },
    fasecolda: {
      codigo: '05636023',
      valorComercial: 109100000,
      referencia: 'MAZDA CX-30',
      vigencia: '2026',
      origen: 'vin',
      fichaTecnica: [],
    },
    picoYPlaca: {
      ubicacion: {
        ciudad: 'Bogotá',
        departamento: 'Bogotá D.C.',
        origen: 'ciudad',
      },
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
      disclaimer: 'Sin reclamaciones.',
    },
    licencia: {
      encontrada: true,
      estado: 'ACTIVO',
      organismoTransito: 'SDM BOGOTÁ',
      fechaExpedicion: '2025-04-23',
      fechaVencimiento: '2035-04-23',
      restricciones: null,
      categorias: [{ categoria: 'B1', fechaExpedicion: '2025-04-23', fechaVencimiento: '2035-04-23', estado: 'ACTIVA' }],
    },
  };
}

function makeEmptyBundle(): PlacApiFullBundle {
  return {
    plate: 'XYZ789',
    consultedAt: '2026-07-24T15:04:05.000Z',
    vehicle: {
      plate: 'XYZ789',
      marca: null,
      linea: null,
      modelo: null,
      color: null,
      claseVehiculo: null,
      tipoVehiculoDetectado: null,
      tipoServicio: null,
      carroceria: null,
      cilindraje: null,
      combustible: null,
      estadoVehiculo: null,
      fechaMatricula: null,
      organismoTransito: null,
      numeroLicenciaTransito: null,
      maskedVin: null,
      maskedNumeroMotor: null,
      maskedNumeroChasis: null,
      maskedNumeroSerie: null,
      capacidadCargaKg: null,
      pesoBrutoKg: null,
      ejes: null,
      llantas: null,
      pasajeros: null,
      puertas: null,
      signals: {
        regrabados: null,
        repotenciado: null,
        importado: null,
        vehiculoEnsenanza: null,
        antiguoClasico: null,
        seguridadEstado: null,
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
      prendas: [],
      reportesHurto: null,
      resumen: '',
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

test('buildGarageVehiclePatchFromPlacApiBundle maps specs, SOAT, RTM, SIMIT fines, taxes, Fasecolda, and lookupHistory accurately', () => {
  const baseVehicle = createVehicleByPlate({
    plate: 'ABC123',
    type: 'carro',
    city: 'bogota',
  });
  const patched = buildGarageVehiclePatchFromPlacApiBundle({
    current: baseVehicle,
    bundle: makeRichBundle(),
    todayIso: '2026-07-24',
  });

  assert.equal(patched.profile.vehicle.brand, 'MAZDA');
  assert.equal(patched.profile.vehicle.model, 'CX-30');
  assert.equal(patched.profile.vehicle.year, '2023');
  assert.equal(patched.profile.vehicle.displacementCc, '2000');
  assert.equal(patched.profile.documents.soatExpiryDate, '2026-09-19');
  assert.equal(patched.profile.documents.rtmExpiryDate, '2026-09-22');

  assert.equal(patched.meta.powertrain, 'hibrido');
  assert.equal(patched.meta.color, 'ROJO');
  assert.equal(patched.meta.soatInsurer, 'SBS SEGUROS');
  assert.equal(patched.meta.rtmCdaName, 'CDA FONTIBON S.A.S');
  assert.equal(patched.meta.specsStatus, 'verified');
  assert.equal(patched.meta.authorizedTechnicalInfo?.valorComercialFasecolda, 109100000);
  assert.equal(patched.meta.authorizedTechnicalInfo?.codigoFasecolda, '05636023');

  // Fines mapped into FinesObligation
  assert.equal(patched.meta.fines.consultationStatus, 'verified');
  assert.equal(patched.meta.fines.items.length, 1);
  assert.equal(patched.meta.fines.items[0].comparendoNumber, '11001000000012345678');
  assert.equal(patched.meta.fines.items[0].amountCop, 522700);
  assert.equal(patched.meta.fines.items[0].status, 'pendiente');

  // Taxes mapped into TaxObligation
  assert.equal(patched.meta.taxes.consultationStatus, 'verified');
  assert.equal(patched.meta.taxes.year, 2026);
  assert.equal(patched.meta.taxes.status, 'due_soon');
  assert.equal(patched.meta.taxes.amountCop, 465000);
  assert.equal(patched.meta.taxes.dueDate, '2026-07-31');
  assert.equal(patched.meta.taxes.discountDueDate, '2026-05-15');

  // Lookup history appended
  assert.equal(patched.meta.lookupHistory?.length, 1);
  assert.equal(patched.meta.lookupHistory?.[0].provider, 'placapi');
});

test('mergePlacApiBundleIntoFinesStore, InsuranceStore, and RtmStore persist real items and deduplicate history', () => {
  const bundle = makeRichBundle();

  // Fines store
  const emptyFines: FinesStoreState = { version: 1, byPlate: {} };
  const nextFines = mergePlacApiBundleIntoFinesStore({
    current: emptyFines,
    bundle,
    fallbackCity: 'medellin',
  });
  assert.ok(nextFines);
  assert.equal(nextFines.byPlate.ABC123.consultationStatus, 'verified');
  assert.equal(nextFines.byPlate.ABC123.items.length, 1);
  assert.equal(nextFines.byPlate.ABC123.items[0].kind, 'fotomulta');
  assert.equal(nextFines.byPlate.ABC123.items[0].cityCode, 'bogota');
  assert.equal(nextFines.byPlate.ABC123.items[0].infractionCode, 'C14');

  // Insurance store (and idempotency on second merge)
  const emptyIns: InsuranceStoreState = { version: 1, byPlate: {} };
  const ins1 = mergePlacApiBundleIntoInsuranceStore({ current: emptyIns, bundle });
  assert.ok(ins1);
  assert.equal(ins1.byPlate.ABC123.soat.status, 'verified');
  assert.equal(ins1.byPlate.ABC123.soat.policyNumber, '1508006948335000');
  assert.equal(ins1.byPlate.ABC123.history.length, 2);
  const ins2 = mergePlacApiBundleIntoInsuranceStore({ current: ins1, bundle });
  assert.ok(ins2);
  assert.equal(ins2.byPlate.ABC123.history.length, 2);

  // RTM store (and idempotency on second merge)
  const emptyRtm: RtmPeritajeStoreState = { version: 1, byPlate: {} };
  const rtm1 = mergePlacApiBundleIntoRtmStore({ current: emptyRtm, bundle });
  assert.ok(rtm1);
  assert.equal(rtm1.byPlate.ABC123.rtm.status, 'verified');
  assert.equal(rtm1.byPlate.ABC123.rtm.certificateNumber, '189733821');
  assert.equal(rtm1.byPlate.ABC123.inspectionHistory.length, 1);
  const rtm2 = mergePlacApiBundleIntoRtmStore({ current: rtm1, bundle });
  assert.ok(rtm2);
  assert.equal(rtm2.byPlate.ABC123.inspectionHistory.length, 1);
});

test('pure mappers never fabricate fines, policies, inspections, or taxes when PlacAPI bundle sections are empty', () => {
  const emptyBundle = makeEmptyBundle();
  const baseVehicle = createVehicleByPlate({ plate: 'XYZ789', type: 'carro', city: 'bogota' });

  const patched = buildGarageVehiclePatchFromPlacApiBundle({
    current: baseVehicle,
    bundle: emptyBundle,
    todayIso: '2026-07-24',
  });
  assert.equal(patched.meta.specsStatus, baseVehicle.meta.specsStatus);
  assert.equal(patched.meta.fines.consultationStatus, baseVehicle.meta.fines.consultationStatus);
  assert.equal(patched.meta.fines.items.length, 0);
  assert.equal(patched.meta.taxes.consultationStatus, baseVehicle.meta.taxes.consultationStatus);
  assert.equal(patched.meta.taxes.status, 'pending_query');

  assert.equal(
    mergePlacApiBundleIntoFinesStore({
      current: { version: 1, byPlate: {} },
      bundle: emptyBundle,
      fallbackCity: 'bogota',
    }),
    null
  );
  assert.equal(
    mergePlacApiBundleIntoInsuranceStore({
      current: { version: 1, byPlate: {} },
      bundle: emptyBundle,
    }),
    null
  );
  assert.equal(
    mergePlacApiBundleIntoRtmStore({
      current: { version: 1, byPlate: {} },
      bundle: emptyBundle,
    }),
    null
  );
});

test('Verifik enrichment updates garage lookupHistory provider to placapi+verifik and Firestore timeline sanitizer strips all third-party PII', () => {
  const bundle = makeRichBundle();
  const verifikBlock = {
    available: true,
    provider: 'verifik' as const,
    status: 'ok' as const,
    consultedAt: '2026-07-24T15:04:05.000Z',
    ownersCount: 2,
    ownershipChangesCount: 1,
    ownersHistory: [
      {
        order: 1,
        label: 'Propietario #1',
        ownerCategory: 'persona_natural' as const,
        isCurrent: false,
        acquisitionDate: '2023-03-15',
        endDate: '2025-02-10',
        duration: { years: 1, months: 10, days: 26, totalDays: 698, label: '1 año y 10 meses' },
        financingType: 'Crédito',
        financialEntity: 'BANCOLOMBIA S.A.',
        financingMonths: 48,
        pledgeStatus: 'Levantada',
        pledgeActive: false,
      },
    ],
    financingHistory: [],
    pledgesHistory: [],
    hasActivePledge: false,
    privacyProtected: true as const,
    privacyNotice: 'Protección de datos Ley 1581',
    providerCertifiedAt: null,
    providerRequestId: null,
    errorMessage: null,
  };
  bundle.propietarios = verifikBlock;

  const baseVehicle = createVehicleByPlate({ plate: 'ABC123', type: 'carro', city: 'bogota' });
  const patched = buildGarageVehiclePatchFromPlacApiBundle({
    current: baseVehicle,
    bundle,
    todayIso: '2026-07-24',
  });
  assert.equal(patched.meta.lookupHistory?.[0].provider, 'placapi+verifik');
  assert.ok(patched.meta.lookupHistory?.[0].summary.includes('2 propietario(s)'));

  const sanitized = sanitizeVerifikOwnershipTimelineForCloud([
    {
      ...verifikBlock.ownersHistory[0],
      // Attempted injection of third-party PII fields
      fullName: 'PEPITO PEREZ',
      documentNumber: '123456789',
    },
  ]);
  const serialized = JSON.stringify(sanitized);
  assert.equal(sanitized.length, 1);
  assert.equal(sanitized[0].label, 'Propietario #1');
  assert.equal(sanitized[0].durationLabel, '1 año y 10 meses');
  assert.equal(sanitized[0].hasFinancing, true);
  assert.equal(sanitized[0].hasPledge, true);
  assert.equal(serialized.includes('PEPITO'), false);
  assert.equal(serialized.includes('123456789'), false);
});

