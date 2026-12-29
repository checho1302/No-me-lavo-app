import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  buildTroppaPdfFileName,
  generateAndStorePremiumVehiclePdf,
  generatePremiumVehicleHistoryPdfBuffer,
  generateUniqueReportNumber,
  maskPlateForPublicVerification,
  TROPPA_PDF_DISCLAIMER,
  verifyReportQrToken,
  verifyStoredPremiumPdfAccess,
} from './premiumPdfReportService.ts';
import {
  buildMyVehicleReportsCatalog,
  buildPremiumVehicleHistoryReport,
  canDownloadPremiumPdfReport,
  describePremiumPdfStatus,
  sanitizePremiumVehicleHistoryForCloud,
} from '../src/utils/premiumVehicleHistoryLogic.ts';
import type { PlacApiFullBundle } from '../src/utils/placapiFullTypes.ts';

function buildSampleConsolidatedReport(consultedAt = new Date().toISOString()) {
  const bundle: PlacApiFullBundle = {
    plate: 'KTR456',
    reportId: 'rep_ktr456_test',
    consultedAt,
    vehicle: {
      plate: 'KTR456',
      marca: 'MAZDA',
      linea: 'CX-30',
      modelo: '2023',
      color: 'ROJO DIAMANTE',
      claseVehiculo: 'CAMIONETA',
      tipoVehiculoDetectado: 'carro',
      tipoServicio: 'PARTICULAR',
      carroceria: 'STATION WAGON',
      combustible: 'GASOLINA',
      cilindraje: 1998,
      estadoVehiculo: 'ACTIVO',
      fechaMatricula: '2022-11-10',
      organismoTransito: 'SDM BOGOTA',
      numeroLicenciaTransito: null,
      maskedNumeroSerie: null,
      maskedNumeroMotor: 'PE2••••8812',
      maskedNumeroChasis: '3MV••••1812',
      maskedVin: '3MV••••1812',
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
          fecha: '2024-06-15',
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
        numeroPoliza: 'SOAT-992817',
        aseguradora: 'SURA',
        fechaExpedicion: '2025-11-10',
        fechaInicio: '2025-11-10',
        fechaVencimiento: '2026-11-10',
        estado: 'VIGENTE',
        tarifaTipo: null,
      },
      historico: [],
    },
    rtm: {
      vigente: {
        numeroCertificado: 'RTM-88210',
        cda: 'CDA AUTOCHECK BOGOTA',
        fechaExpedicion: '2025-11-05',
        fechaVencimiento: '2027-11-10',
        estado: 'VIGENTE',
        vigente: true,
      },
      historico: [],
      exento: false,
    },
    antecedentes: {
      tieneLimitaciones: false,
      resumen: 'Sin embargos ni limitaciones judiciales registradas.',
      prendas: ['Prenda levantada - BANCOLOMBIA S.A.'],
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
      traspasos: [
        {
          fecha: '2024-06-15',
          tipo: 'Traspaso',
          estado: 'COMPLETADO',
          organismo: 'SDM BOGOTA',
          detalle: null,
        },
      ],
      bloqueos: [],
    },
    simit: {
      status: 'pending_fines',
      totalDeuda: 650000,
      comparendos: [
        {
          numero: 'CMP-2025-00112',
          placa: 'KTR456',
          tipo: 'comparendo',
          fecha: '2025-08-22',
          secretaria: 'SDM Bogotá',
          departamento: 'Bogotá D.C.',
          estadoCartera: 'Pendiente',
          codigoInfraccion: 'C29',
          descripcion: 'Exceso de velocidad',
          estado: 'Pendiente',
          valorOriginal: 650000,
          intereses: 0,
          valorPagar: 650000,
          asociadaDocumento: false,
          asociadaPlaca: true,
        },
      ],
      acuerdosPago: [],
    },
    impuesto: {
      estado: 'AL DIA',
      departamento: 'Bogotá D.C.',
      alDia: true,
      vigenciasPendientes: [],
      valorPendiente: 0,
      baseGravable: 98500000,
      fechaLimite: '2026-07-15',
      fechaDescuento: '2026-05-25',
      anios: [{ anio: 2026, pagado: true, valor: 1450000 }],
    },
    fasecolda: {
      codigo: '05606021',
      valorComercial: 98500000,
      referencia: 'MAZDA CX-30 GRAND TOURING',
      origen: 'Fasecolda / PlacAPI',
      vigencia: '2026',
      fichaTecnica: [],
    },
    picoYPlaca: {
      ubicacion: { ciudad: 'Bogotá', departamento: 'Cundinamarca', origen: 'ciudad' },
      digitoPlaca: '6',
      tipoVehiculo: 'carro',
      aplicaHoy: false,
      puedeCircularHoy: true,
      horario: '06:00 - 21:00',
      detalle: 'Sin restricción hoy',
      ciudades: [],
    },
    siniestros: {
      available: true,
      totalReclamaciones: 0,
      perdidaTotal: false,
      reclamaciones: [],
      disclaimer: 'Consulta aseguradora autorizada.',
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
      consultedAt,
      providerCertifiedAt: consultedAt,
      providerRequestId: 'vfk_test_001',
      ownersCount: 2,
      ownershipChangesCount: 1,
      ownersHistory: [
        {
          order: 1,
          label: 'Propietario #1',
          ownerCategory: 'persona_natural',
          isCurrent: false,
          acquisitionDate: '2022-11-10',
          endDate: '2024-06-15',
          duration: {
            years: 1,
            months: 7,
            days: 5,
            totalDays: 583,
            label: '1 año y 7 meses',
          },
          financingType: 'Crédito vehicular',
          financialEntity: 'BANCOLOMBIA S.A.',
          financingMonths: 36,
          pledgeStatus: 'Levantada',
          pledgeActive: false,
        },
        {
          order: 2,
          label: 'Propietario #2 (Actual)',
          ownerCategory: 'persona_natural',
          isCurrent: true,
          acquisitionDate: '2024-06-15',
          endDate: null,
          duration: {
            years: 1,
            months: 10,
            days: 0,
            totalDays: 669,
            label: '1 año y 10 meses',
          },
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
          financialEntity: 'BANCOLOMBIA S.A.',
          financingType: 'Crédito vehicular',
          financingMonths: 36,
          startDate: '2022-11-12',
          endDate: '2024-06-01',
        },
      ],
      pledgesHistory: [
        {
          ownerOrder: 1,
          status: 'Levantada',
          active: false,
          financialEntity: 'BANCOLOMBIA S.A.',
          financingType: 'Crédito vehicular',
          startDate: '2022-11-12',
          endDate: '2024-06-01',
        },
      ],
      hasActivePledge: false,
      privacyProtected: true,
      privacyNotice: 'Uso autorizado bajo contrato Verifik y Ley 1581 de 2012.',
      errorMessage: null,
    },
  };

  return buildPremiumVehicleHistoryReport({
    plate: 'KTR456',
    bundle,
  });
}

test('buildTroppaPdfFileName enforces Troppa_Historial_Vehicular_PLACA_FECHA.pdf format', () => {
  const fileName = buildTroppaPdfFileName('ktr-456', '2026-04-15T18:30:00.000Z');
  assert.equal(fileName, 'Troppa_Historial_Vehicular_KTR456_20260415.pdf');
});

test('generateUniqueReportNumber follows TRP-YYYYMMDD-XXXXXX format and is unique', () => {
  const a = generateUniqueReportNumber('KTR456', '2026-04-15T18:30:00.000Z');
  const b = generateUniqueReportNumber('KTR456', '2026-04-15T18:30:00.000Z');
  assert.match(a, /^TRP-20260415-[A-F0-9]{6}$/);
  assert.match(b, /^TRP-20260415-[A-F0-9]{6}$/);
  assert.notEqual(a, b);
});

test('maskPlateForPublicVerification masks plate without leaking full characters', () => {
  assert.equal(maskPlateForPublicVerification('KTR456'), 'KT•••6');
  assert.equal(maskPlateForPublicVerification('BDQ25I'), 'BD•••I');
});

test('generatePremiumVehicleHistoryPdfBuffer builds valid multi-page A4 PDF with QR & non-RUNT notice', async () => {
  const report = buildSampleConsolidatedReport();
  const reportNumber = generateUniqueReportNumber(report.plate, report.consultedAt);
  const res = await generatePremiumVehicleHistoryPdfBuffer({
    report,
    reportNumberOverride: reportNumber,
    baseUrl: 'https://troppa.co',
  });

  assert.ok(Buffer.isBuffer(res.buffer));
  assert.ok(res.buffer.byteLength > 10_000, 'PDF buffer should contain full rendered pages and images');
  assert.equal(res.buffer.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(res.pageCount >= 2, `Expected multi-page A4 report, got ${res.pageCount}`);
  assert.match(res.sha256Hex, /^[a-f0-9]{64}$/);
  assert.equal(res.reportNumber, reportNumber);
  assert.match(res.verificationUrl, /^https:\/\/troppa\.co\/api\/v1\/reports\/verify\//);
  assert.match(TROPPA_PDF_DISCLAIMER, /NO constituye un certificado oficial del RUNT/i);
});

test('generateAndStorePremiumVehiclePdf stores privately under UID, verifies file existence & owner access, and rejects tampering', async () => {
  const report = buildSampleConsolidatedReport();
  const testUid = 'uid_pdf_test_991';
  const testVehicleId = 'veh_mazda_cx30';

  const generated = await generateAndStorePremiumVehiclePdf({
    report,
    uid: testUid,
    vehicleId: testVehicleId,
    // Attempt cross-UID image path — must be silently ignored/blocked without crashing
    sideImageStoragePath: 'users/other_uid/vehicles/stolen/side.webp',
    baseUrl: 'https://app.troppa.co',
  });

  try {
    assert.equal(generated.metadata.isOfficialRuntCertificate, false);
    assert.equal(generated.metadata.fileExists, true);
    assert.ok(
      generated.metadata.status === 'completed' || generated.metadata.status === 'partial',
      `Expected completed or partial status, got ${generated.metadata.status}`
    );
    assert.match(
      generated.metadata.fileName,
      /^Troppa_Historial_Vehicular_KTR456_\d{8}\.pdf$/
    );
    assert.equal(generated.metadata.storageBackend, 'server_private_vault');
    assert.ok(
      generated.metadata.storagePath?.startsWith(`users/${testUid}/vehicles/${testVehicleId}/reports/`),
      `Expected UID-scoped storagePath, got ${generated.metadata.storagePath}`
    );
    assert.ok(generated.metadata.temporaryUrl?.includes('/api/v1/storage/file?'));

    // Owner access verification succeeds and mints a fresh temporary URL
    const ownerAccess = verifyStoredPremiumPdfAccess({
      uid: testUid,
      storagePath: generated.metadata.storagePath!,
    });
    assert.equal(ownerAccess.exists, true);
    assert.ok(ownerAccess.temporaryUrl?.includes('/api/v1/storage/file?'));
    assert.equal(ownerAccess.sha256Hex, generated.metadata.sha256Hex);

    // Cross-UID access verification MUST fail closed
    const intruderAccess = verifyStoredPremiumPdfAccess({
      uid: 'uid_intruder_404',
      storagePath: generated.metadata.storagePath!,
    });
    assert.equal(intruderAccess.exists, false);
    assert.equal(intruderAccess.temporaryUrl, null);

    // Non-existent file MUST fail closed
    const missingFileAccess = verifyStoredPremiumPdfAccess({
      uid: testUid,
      storagePath: `users/${testUid}/vehicles/${testVehicleId}/reports/TRP-20260101-NOPE00.pdf`,
    });
    assert.equal(missingFileAccess.exists, false);
    assert.equal(missingFileAccess.temporaryUrl, null);

    // Extract token from QR verification URL
    const parsedQr = new URL(generated.metadata.verificationUrl);
    const token = parsedQr.searchParams.get('v') || '';
    assert.ok(token.length >= 24);

    // 1. Valid QR verification: ZERO personal data, ZERO raw plate, ZERO download URL
    const validCheck = verifyReportQrToken(generated.metadata.reportNumber, token);
    assert.equal(validCheck.valid, true);
    assert.equal(validCheck.isOfficialRuntCertificate, false);
    assert.equal(validCheck.downloadAvailableViaQr, false);
    assert.equal(validCheck.maskedPlate, 'KT•••6');
    const serialized = JSON.stringify(validCheck);
    assert.equal(serialized.includes('KTR456'), false, 'QR verification must NOT expose full raw plate');
    assert.equal(serialized.includes(testUid), false, 'QR verification must NOT expose owner UID');
    assert.equal(serialized.includes('storage/file'), false, 'QR verification must NOT expose private download URL');
    assert.equal(serialized.includes('4567'), false, 'QR verification must NOT expose document numbers');

    // 2. Tampered QR token must fail closed
    const tampered = verifyReportQrToken(generated.metadata.reportNumber, `${token.slice(0, -2)}xx`);
    assert.equal(tampered.valid, false);

    // 3. Unknown report number must fail closed
    const missing = verifyReportQrToken('TRP-20260101-FFFFFF', token);
    assert.equal(missing.valid, false);
  } finally {
    // Clean up test PDF file from local private vault
    if (generated.metadata.storagePath) {
      const diskPath = path.join(
        process.cwd(),
        '.nomelavo-data',
        'private-storage',
        generated.metadata.storagePath
      );
      if (fs.existsSync(diskPath)) {
        fs.rmSync(diskPath, { force: true });
      }
      if (fs.existsSync(`${diskPath}.meta.json`)) {
        fs.rmSync(`${diskPath}.meta.json`, { force: true });
      }
    }
  }
});

test('sanitizePremiumVehicleHistoryForCloud strips transient temporaryUrl and enforces UID ownership on pdfReport', () => {
  const report = buildSampleConsolidatedReport();
  const uid = 'uid_owner_777';

  report.pdfReport = {
    reportNumber: 'TRP-20260415-ABCDEF',
    fileName: 'Troppa_Historial_Vehicular_KTR456_20260415.pdf',
    storagePath: `users/${uid}/vehicles/veh_1/reports/TRP-20260415-ABCDEF.pdf`,
    storageBackend: 'server_private_vault',
    sizeBytes: 48200,
    sha256Hex: 'a'.repeat(64),
    verificationCode: '1234567890ABCDEF',
    expiresAt: '2026-05-15T18:30:00.000Z',
    temporaryUrl: '/api/v1/storage/file?p=secret&sig=123',
    status: 'completed',
    fileExists: true,
    savedToMyDocuments: true,
  };

  const sanitizedValid = sanitizePremiumVehicleHistoryForCloud({ uid, report });
  assert.ok(sanitizedValid.pdfReport);
  assert.equal(sanitizedValid.pdfReport?.reportNumber, 'TRP-20260415-ABCDEF');
  assert.equal(sanitizedValid.pdfReport?.status, 'completed');
  assert.equal(sanitizedValid.pdfReport?.fileExists, true);
  assert.equal(sanitizedValid.pdfReport?.savedToMyDocuments, true);
  assert.equal('temporaryUrl' in (sanitizedValid.pdfReport ?? {}), false);

  // Cross-UID storagePath must be dropped before Firestore write
  report.pdfReport.storagePath = 'users/other_user/vehicles/veh_1/reports/stolen.pdf';
  const sanitizedCrossUid = sanitizePremiumVehicleHistoryForCloud({ uid, report });
  assert.equal(sanitizedCrossUid.pdfReport, undefined);
});

test('canDownloadPremiumPdfReport & describePremiumPdfStatus enforce 5 states, real file existence, and exact ready message', () => {
  const nowMs = Date.parse('2026-04-16T12:00:00.000Z');
  const futureExpiry = '2026-05-15T18:30:00.000Z';
  const pastExpiry = '2026-04-01T00:00:00.000Z';

  // Exact ready copy for completed & partial
  assert.equal(describePremiumPdfStatus('completed').readyMessage, 'Tu historial vehicular está listo');
  assert.equal(describePremiumPdfStatus('partial').readyMessage, 'Tu historial vehicular está listo');

  // Pending, processing, failed MUST NEVER allow download even if fileExists is true
  assert.equal(canDownloadPremiumPdfReport({ status: 'pending', fileExists: true, expiresAt: futureExpiry, nowMs }), false);
  assert.equal(canDownloadPremiumPdfReport({ status: 'processing', fileExists: true, expiresAt: futureExpiry, nowMs }), false);
  assert.equal(canDownloadPremiumPdfReport({ status: 'failed', fileExists: true, expiresAt: futureExpiry, nowMs }), false);

  // Completed/partial MUST NOT allow download when fileExists is false
  assert.equal(canDownloadPremiumPdfReport({ status: 'completed', fileExists: false, expiresAt: futureExpiry, nowMs }), false);
  assert.equal(canDownloadPremiumPdfReport({ status: 'partial', fileExists: false, expiresAt: futureExpiry, nowMs }), false);

  // Expired reports MUST NOT allow download
  assert.equal(canDownloadPremiumPdfReport({ status: 'completed', fileExists: true, expiresAt: pastExpiry, nowMs }), false);

  // Only completed or partial with fileExists=true and unexpired allow download
  assert.equal(canDownloadPremiumPdfReport({ status: 'completed', fileExists: true, expiresAt: futureExpiry, nowMs }), true);
  assert.equal(canDownloadPremiumPdfReport({ status: 'partial', fileExists: true, expiresAt: futureExpiry, nowMs }), true);
});

test('buildMyVehicleReportsCatalog recovers cross-device cloud reports, preserves savedToMyDocuments, and prunes expired records', () => {
  const consultedAt = '2026-04-15T18:30:00.000Z';
  const nowMs = Date.parse('2026-04-16T12:00:00.000Z');
  const report = buildSampleConsolidatedReport(consultedAt);
  report.pdfReport = {
    reportNumber: 'TRP-20260415-AAA111',
    fileName: 'Troppa_Historial_Vehicular_KTR456_20260415.pdf',
    storagePath: 'users/uid_sync/vehicles/veh_1/reports/TRP-20260415-AAA111.pdf',
    storageBackend: 'server_private_vault',
    sizeBytes: 51200,
    sha256Hex: 'b'.repeat(64),
    verificationCode: 'CODE11112222',
    expiresAt: '2026-05-15T18:30:00.000Z',
    status: 'completed',
    fileExists: true,
    savedToMyDocuments: false,
  };

  const catalog = buildMyVehicleReportsCatalog({
    premiumHistories: [report],
    pdfReports: [
      // Updates savedToMyDocuments from another device for the same reportNumber
      {
        id: 'pdf_aaa111',
        kind: 'consulta_troppa_pdf',
        label: 'Historial Vehicular Premium · KTR456',
        reportNumber: 'TRP-20260415-AAA111',
        plate: 'KTR456',
        vehicleId: 'veh_1',
        fileName: 'Troppa_Historial_Vehicular_KTR456_20260415.pdf',
        storagePath: 'users/uid_sync/vehicles/veh_1/reports/TRP-20260415-AAA111.pdf',
        storageBackend: 'server_private_vault',
        sizeBytes: 51200,
        sha256Hex: 'b'.repeat(64),
        verificationCode: 'CODE11112222',
        expiresAt: '2026-05-15T18:30:00.000Z',
        createdAt: consultedAt,
        reportStatus: 'completed',
        fileExists: true,
        savedToMyDocuments: true,
        vehicleLabel: 'MAZDA CX-30 2023',
        consultedAt,
      },
      // Standalone PDF report persisted in Firestore from another device
      {
        id: 'pdf_bbb222',
        kind: 'consulta_troppa_pdf',
        label: 'Historial Vehicular Premium · BDQ25I',
        reportNumber: 'TRP-20260414-BBB222',
        plate: 'BDQ25I',
        vehicleId: 'veh_moto',
        fileName: 'Troppa_Historial_Vehicular_BDQ25I_20260414.pdf',
        storagePath: 'users/uid_sync/vehicles/veh_moto/reports/TRP-20260414-BBB222.pdf',
        storageBackend: 'server_private_vault',
        sizeBytes: 42000,
        sha256Hex: 'c'.repeat(64),
        verificationCode: 'CODE33334444',
        expiresAt: '2026-05-14T18:30:00.000Z',
        createdAt: '2026-04-14T18:30:00.000Z',
        reportStatus: 'partial',
        fileExists: true,
        savedToMyDocuments: false,
        vehicleLabel: 'YAMAHA MT-09 2025',
        consultedAt: '2026-04-14T18:30:00.000Z',
      },
      // Expired report — MUST be pruned per provider retention policy
      {
        id: 'pdf_expired',
        kind: 'consulta_troppa_pdf',
        label: 'Historial Vehicular Premium · OLD123',
        reportNumber: 'TRP-20250101-EXPIRED',
        plate: 'OLD123',
        vehicleId: 'veh_old',
        fileName: 'Troppa_Historial_Vehicular_OLD123_20250101.pdf',
        storagePath: 'users/uid_sync/vehicles/veh_old/reports/TRP-20250101-EXPIRED.pdf',
        storageBackend: 'server_private_vault',
        sizeBytes: 31000,
        sha256Hex: 'd'.repeat(64),
        verificationCode: 'EXPIRED0000',
        expiresAt: '2025-02-01T00:00:00.000Z',
        createdAt: '2025-01-01T10:00:00.000Z',
        reportStatus: 'completed',
        fileExists: true,
        savedToMyDocuments: false,
        vehicleLabel: 'CHEVROLET SPARK 2018',
        consultedAt: '2025-01-01T10:00:00.000Z',
      },
    ],
    nowMs,
  });

  assert.equal(catalog.length, 2, 'Expired report should be pruned, leaving 2 valid reports');
  const merged = catalog.find((item) => item.reportNumber === 'TRP-20260415-AAA111');
  assert.ok(merged);
  assert.equal(merged.savedToMyDocuments, true);
  assert.equal(merged.status, 'completed');
  assert.equal(merged.fileExists, true);

  const syncedMoto = catalog.find((item) => item.reportNumber === 'TRP-20260414-BBB222');
  assert.ok(syncedMoto);
  assert.equal(syncedMoto.plate, 'BDQ25I');
  assert.equal(syncedMoto.status, 'partial');
  assert.equal(syncedMoto.vehicleLabel, 'YAMAHA MT-09 2025');
});

