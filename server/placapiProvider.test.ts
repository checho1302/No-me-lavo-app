import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_PLACAPI_FINES_URL,
  DEFAULT_PLACAPI_FULL_URL,
  executePlacApiFullVerification,
  executePlacApiServiceQuery,
  getPlacApiEndpointUrl,
  getPlacApiFinesEndpointUrl,
  isPlacApiConfigured,
  isSafePlacApiUrl,
  normalizeIsoDate,
  normalizePlacApiFullBundle,
  normalizePlacApiResponse,
  queryPlacApiFines,
} from './placapiProvider.ts';
import {
  buildPlacApiCacheKey,
  normalizePlacApiDocType,
  parsePlacApiUpstreamError,
  PLACAPI_OFFICIAL_SERVICES,
  PlacApiGuardrails,
  placApiGuardrails,
  resolvePlacApiServiceUrl,
} from './placapiGovernance.ts';
import {
  formatCopCurrency,
  formatFichaFieldLabel,
  summarizeFullBundleAlerts,
} from '../src/utils/placapiFullTypes.ts';
import { getGlobalProvidersStatusReport } from './vehicleLookupEngine.ts';

test('isSafePlacApiUrl enforces strict HTTPS and blocks loopback, private, and metadata hosts', () => {
  assert.equal(isSafePlacApiUrl('https://placapi.com/api/consulta-full'), true);
  assert.equal(isSafePlacApiUrl('https://api.placapi.com/v1/consulta'), true);

  // Reject non-HTTPS, localhost, loopback, private LAN, cloud metadata, and embedded credentials
  assert.equal(isSafePlacApiUrl('http://placapi.com/api/consulta-full'), false);
  assert.equal(isSafePlacApiUrl('https://localhost/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://127.0.0.1/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://169.254.169.254/latest/meta-data'), false);
  assert.equal(isSafePlacApiUrl('https://10.0.0.12/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://192.168.1.50/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://172.20.0.1/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://[::1]/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('https://user:pass@placapi.com/api/consulta'), false);
  assert.equal(isSafePlacApiUrl('not-a-url'), false);
});

test('normalizeIsoDate parses ISO and Colombian DD/MM/YYYY formats and rejects invalid calendar dates', () => {
  assert.equal(normalizeIsoDate('2026-11-20'), '2026-11-20');
  assert.equal(normalizeIsoDate('2026-11-20T15:30:00.000Z'), '2026-11-20');
  assert.equal(normalizeIsoDate('05/08/2027'), '2027-08-05');
  assert.equal(normalizeIsoDate('5-3-2026'), '2026-03-05');
  assert.equal(normalizeIsoDate('31/02/2026'), null);
  assert.equal(normalizeIsoDate('invalid'), null);
  assert.equal(normalizeIsoDate(null), null);
});

test('normalizePlacApiResponse normalizes RUNT, SOAT, RTM, SIMIT, Fasecolda, and masks sensitive identifiers', () => {
  const payload = {
    data: {
      runt: {
        marca: 'CFMOTO',
        linea: '700CL-X HERITAGE',
        modelo: 2024,
        color: 'GRIS NEGRO',
        claseVehiculo: 'MOTOCICLETA',
        tipoServicio: 'Particular',
        cilindraje: 693,
        combustible: 'GASOLINA',
        nroMotor: 'CF283MQ987654321',
        nroChasis: 'LCEPDTL10R6004321',
        vin: 'LCEPDTL10R6004321',
        estadoVehiculo: 'ACTIVO',
        fechaMatricula: '14/02/2024',
        organismoTransito: 'SDM BOGOTÁ D.C.',
        limitaciones: [],
      },
      soat: [
        {
          numeroPoliza: 'SOAT-OLD-001',
          entidadExpideSoat: 'Seguros Mundial',
          fechaExpedicion: '10/02/2024',
          fechaInicioVigencia: '11/02/2024',
          fechaFinVigencia: '11/02/2025',
          estado: 'VENCIDO',
        },
        {
          numeroPoliza: 'SOAT-NEW-002',
          entidadExpideSoat: 'Seguros SURA',
          fechaExpedicion: '10/02/2026',
          fechaInicioVigencia: '11/02/2026',
          fechaFinVigencia: '11/02/2027',
          estado: 'VIGENTE',
        },
      ],
      tecnomecanica: [
        {
          nroCertificado: 'RTM-998877',
          cdaExpide: 'CDA Automás Norte',
          fechaExpedicion: '15/02/2026',
          fechaVigencia: '15/02/2027',
          vigente: 'SI',
        },
      ],
      simit: {
        comparendos: [
          {
            numeroComparendo: '110010000000123456',
            placa: 'BDQ25I',
            tipo: 'Fotomulta',
            fechaComparendo: '01/05/2026',
            secretaria: 'Movilidad Bogotá',
            descripcion: 'C29 - Exceso de velocidad',
            valor: 650000,
            valorPagar: 650000,
            estado: 'Pendiente',
          },
          {
            numeroComparendo: '110010000000999999',
            placa: 'XYZ999',
            tipo: 'Comparendo',
            fechaComparendo: '12/04/2026',
            secretaria: 'Movilidad Medellín',
            descripcion: 'C02 - Estacionar en sitio prohibido',
            valor: 580000,
            valorPagar: 580000,
            estado: 'Pendiente',
          },
        ],
      },
      fasecolda: {
        codigo: '05401234',
        valorComercial: 34500000,
        vigencia: '2026',
      },
      impuestos: {
        estado: 'Al día',
        vigenciasPendientes: [],
        baseGravable: 31200000,
      },
    },
  };

  const result = normalizePlacApiResponse(payload, 'BDQ25I');

  assert.equal(result.hasRuntData, true);
  assert.equal(result.runt.brand, 'CFMOTO');
  assert.equal(result.runt.displacementCc, 693);
  assert.equal(result.runt.initialRegistrationDate, '2024-02-14');
  // Sensitive identifiers must be masked, never exposed in plaintext
  assert.ok(result.runt.maskedEngineNumber?.includes('•'));
  assert.equal(result.runt.maskedEngineNumber?.includes('CF283MQ987654321'), false);
  assert.ok(result.runt.maskedVin?.includes('•'));
  assert.equal(result.runt.maskedVin?.includes('LCEPDTL10R6004321'), false);

  // Latest SOAT wins
  assert.equal(result.hasSoatData, true);
  assert.equal(result.soatCurrent?.policyNumber, 'SOAT-NEW-002');
  assert.equal(result.soatCurrent?.expiryDate, '2027-02-11');
  assert.equal(result.soatHistory.length, 2);

  // RTM normalized
  assert.equal(result.hasRtmData, true);
  assert.equal(result.rtmCurrent?.certificateNumber, 'RTM-998877');
  assert.equal(result.rtmCurrent?.expiryDate, '2027-02-15');

  // Strict separation of vehicle fines vs owner_person fines
  assert.equal(result.hasFinesData, true);
  assert.equal(result.vehicleFines.length, 1);
  assert.equal(result.vehicleFines[0].infractionNumber, '110010000000123456');
  assert.equal(result.vehicleFines[0].kind, 'fotomulta');
  assert.equal(result.ownerPersonFines.length, 1);
  assert.equal(result.ownerPersonFines[0].infractionNumber, '110010000000999999');

  // Fasecolda & Taxes
  assert.equal(result.hasFasecoldaData, true);
  assert.equal(result.fasecolda.commercialValueCop, 34500000);
  assert.equal(result.hasTaxesData, true);
  assert.equal(result.taxes.status, 'al_dia');
});

test('normalizePlacApiResponse never fabricates dates or fines when payload is empty or partial', () => {
  const result = normalizePlacApiResponse({ data: {} }, 'ABC123');
  assert.equal(result.hasRuntData, false);
  assert.equal(result.hasSoatData, false);
  assert.equal(result.soatCurrent, null);
  assert.equal(result.hasRtmData, false);
  assert.equal(result.rtmCurrent, null);
  assert.equal(result.hasFinesData, false);
  assert.equal(result.vehicleFines.length, 0);
  assert.equal(result.ownerPersonFines.length, 0);
});

test('PlacAPI configuration helpers respect environment variables and derive /api/multas cleanly', () => {
  const prevKey = process.env.PLACAPI_API_KEY;
  const prevUrl = process.env.PLACAPI_API_URL;
  try {
    delete process.env.PLACAPI_API_KEY;
    delete process.env.PLACAPI_API_URL;
    assert.equal(isPlacApiConfigured(), false);
    assert.equal(getPlacApiEndpointUrl(), DEFAULT_PLACAPI_FULL_URL);
    assert.equal(getPlacApiFinesEndpointUrl(), DEFAULT_PLACAPI_FINES_URL);

    process.env.PLACAPI_API_KEY = 'example-placapi-key-for-unit-test';
    process.env.PLACAPI_API_URL = 'https://placapi.com/api/consulta';
    assert.equal(isPlacApiConfigured(), true);
    assert.equal(getPlacApiFinesEndpointUrl(), 'https://placapi.com/api/multas');

    // Malformed or pasted curl snippet in PLACAPI_API_URL must safely fall back to official default URL
    process.env.PLACAPI_API_URL = 'curl -X POST "https://placapi.com/api/consulta-full" -H "x-api-key: foo"';
    assert.equal(getPlacApiEndpointUrl(), DEFAULT_PLACAPI_FULL_URL);
    assert.equal(isPlacApiConfigured(), true);

    const report = getGlobalProvidersStatusReport();
    const runt = report.providers.find((p) => p.id === 'runt');
    const simit = report.providers.find((p) => p.id === 'simit');
    const fasecolda = report.providers.find((p) => p.id === 'fasecolda');
    assert.equal(runt?.operational, true);
    assert.equal(simit?.operational, true);
    assert.equal(fasecolda?.operational, true);
  } finally {
    if (prevKey === undefined) delete process.env.PLACAPI_API_KEY;
    else process.env.PLACAPI_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.PLACAPI_API_URL;
    else process.env.PLACAPI_API_URL = prevUrl;
  }
});

test('normalizePlacApiFullBundle & normalizePlacApiResponse parse exact official PlacAPI /api/consulta-full wrapped { source, status, data } payload across all 10 blocks', () => {
  const officialPayload = {
    input: { placa: 'ABC123', docType: 'CC', docNumber: '1020304050', ciudad: 'Bogotá' },
    mode: 'live',
    generatedAt: '2026-07-24T15:04:05.000Z',
    vehicle: {
      source: 'vehiculo',
      status: 'ok',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        placa: 'ABC123',
        marca: 'MAZDA',
        linea: 'CX-30',
        modelo: 2023,
        cilindraje: 2000,
        combustible: 'GASOLINA',
        servicio: 'Particular',
        carroceria: 'CAMIONETA',
        color: 'ROJO',
        motor: 'MTR0000001',
        chasis: '9GAJC6915FB040270',
        vin: '9GAJC6915FB040270',
        fechaMatricula: '15/03/2023',
        organismoTransito: 'SECRETARIA DISTRITAL DE MOVILIDAD DE BOGOTA',
        estado: 'activo',
        clase: 'CAMIONETA',
        capacidadCarga: null,
        pesoBruto: 1830,
        ejes: 2,
        llantas: null,
        pasajerosSentados: 5,
        pasajerosTotal: null,
        puertas: 5,
        clasificacion: 'CAMIONETA',
        numeroSerie: '9GAJC6915FB040270',
        licenciaTransito: '10035451456',
        regrabados: [],
        repotenciado: false,
        importado: false,
        vehiculoEnsenanza: false,
        antiguoClasico: false,
        seguridadEstado: false,
        tarjetaOperacion: null,
        polizasRc: [],
        tramites: [
          {
            id: '267205667',
            fecha: '2023-03-15',
            estado: 'AUTORIZADA',
            tramite: 'TRÁMITE MATRÍCULA INICIAL',
            entidad: 'SECRETARIA DISTRITAL DE MOVILIDAD DE BOGOTA',
            registro: 'RNA',
          },
        ],
        normalizacion: null,
      },
    },
    soat: {
      source: 'soat',
      status: 'ok',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        vigente: true,
        aseguradora: 'SBS SEGUROS',
        poliza: '1508006948335000',
        fechaExpedicion: '20/09/2025',
        fechaVencimiento: '19/09/2026',
        diasParaVencer: 69,
        historico: [
          {
            poliza: '1508006948335000',
            aseguradora: 'SBS SEGUROS',
            fechaExpedicion: '2025-09-20',
            fechaInicioVigencia: '2025-09-20',
            fechaVencimiento: '2026-09-19',
            estado: 'VIGENTE',
            estadoSoat: 'EMITIDA',
            tipoTarifa: '120',
            origen: 'NACIONAL',
          },
        ],
      },
    },
    rtm: {
      source: 'rtm',
      status: 'ok',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        vigente: true,
        exento: false,
        fechaPrimeraRevision: null,
        cda: 'CDA FONTIBON S.A.S',
        fechaExpedicion: '22/09/2025',
        fechaVencimiento: '22/09/2026',
        diasParaVencer: 72,
        certificadoNumero: '189733821',
        historico: [
          {
            certificadoNumero: '189733821',
            cda: 'CDA FONTIBON S.A.S',
            fechaExpedicion: '2025-09-22',
            fechaVencimiento: '2026-09-22',
            estado: 'APROBADA',
            tipoRevision: 'REVISION TECNICO-MECANICO',
            vigente: true,
            informacionConsistente: true,
          },
        ],
      },
    },
    antecedentes: {
      source: 'antecedentes',
      status: 'ok',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        prendas: [
          {
            acreedor: 'RCI COLOMBIA S.A. COMPAÑIA DE FINANCIAMIENTO',
            docAcreedor: '900977629',
            tipoDocAcreedor: 'NIT',
            fechaInscripcion: '2021-09-30',
            confecamaras: true,
          },
        ],
        embargos: [],
        historicoPropietarios: 1,
      },
    },
    simit: {
      source: 'multas',
      status: 'danger',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        totalDeuda: 522700,
        totalMultas: 1,
        multas: [
          {
            comparendoId: '11001000000012345678',
            fecha: '2025-03-15',
            organismo: 'SECRETARÍA DISTRITAL DE MOVILIDAD DE BOGOTÁ',
            departamento: 'Bogotá D.C.',
            estadoCartera: 'Pendiente',
            infraccion: 'No respetar pico y placa',
            codigo: 'C14',
            estado: 'pendiente',
            valor: 522700,
            tipo: 'comparendo',
            placa: 'ABC123',
            asociadaDocumento: true,
            asociadaPlaca: true,
          },
        ],
        acuerdosPago: 1,
        acuerdos: [
          {
            resolucion: '324',
            fechaResolucion: '2025-02-16',
            estado: 'Acuerdo de pago',
            valorAcuerdo: 837716,
            pendiente: 500000,
            secretaria: 'Jamundí',
            departamento: 'Valle del Cauca',
          },
        ],
        pazSalvo: false,
      },
    },
    impuestos: {
      source: 'Bogotá D.C.',
      status: 'warn',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      portalUrl: 'https://www.haciendabogota.gov.co/es/sdh/pagos-impuesto-vehiculos',
      data: {
        departamento: 'Bogotá D.C.',
        anios: [
          { anio: 2024, valor: 412000, pagado: true },
          { anio: 2025, valor: 438000, pagado: true },
          { anio: 2026, valor: 465000, pagado: false },
        ],
        totalPendiente: 465000,
      },
    },
    fasecolda: {
      source: 'avaluo',
      status: 'info',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      data: {
        codigo: '05636023',
        marca: 'MAZDA',
        linea: 'CX30 GRAND TOURING LX TP 2500CC 7AB R18 TC CT AWD',
        modelo: 2023,
        valorComercial: 109100000,
        fichaTecnica: {
          cilindraje: 2488,
          potencia: 186,
          combustible: 'GASOLINA',
          transmision: '4X4',
          abs: true,
          airbags: 7,
        },
        origen: 'vin',
        aproximado: false,
      },
    },
    picoYPlaca: {
      source: 'pico-y-placa',
      status: 'ok',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      mode: 'live',
      ubicacion: {
        matched: true,
        source: 'ciudad',
        consulta: { ciudad: 'Bogotá' },
        ciudad: 'Bogotá',
        departamento: 'Bogotá D.C.',
      },
      data: [
        {
          ciudad: 'Bogotá',
          departamento: 'Bogotá D.C.',
          tipoVehiculo: 'carro',
          digitoPlaca: 'ultimo',
          tienePicoYPlaca: true,
          esquema: 'parImpar',
          hoyAplica: false,
          manianaAplica: true,
          digitosHoy: [1, 2, 3, 4, 5],
          horarios: 'L–V, 6:00–21:00',
          nota: null,
          vigencia: 'Vigente en julio de 2026',
        },
      ],
    },
    siniestros: {
      source: 'siniestros',
      status: 'danger',
      mode: 'live',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      data: {
        placa: 'ABC123',
        perdidaTotal: true,
        totalSiniestros: 2,
        siniestros: [
          { fecha: '2022-09-13', amparo: 'Pérdida Mayor Cuantía', severidad: 'mayor' },
          { fecha: '2015-01-20', amparo: 'Pérdida Menor Cuantía', severidad: 'menor' },
        ],
        cobertura: 'Solo vehículos que estuvieron asegurados desde 2008.',
      },
    },
    licencia: {
      mode: 'live',
      fetchedAt: '2026-07-24T15:04:05.000Z',
      data: {
        documentType: 'CC',
        documentNumber: '1020304050',
        fullName: 'J**N P***Z',
        driverStatus: 'ACTIVO',
        citizenStatus: 'ACTIVA',
        totalLicenses: '1',
        licenses: [
          {
            category: 'B1',
            status: 'ACTIVA',
            licenceNumber: '1020304050',
            otExpide: 'INSTITUTO DE MOVILIDAD',
            expeditionDate: '23/04/2025',
            dueDate: '23/04/2035',
            restrictions: null,
          },
        ],
      },
    },
    cost: 3,
  };

  const bundle = normalizePlacApiFullBundle(officialPayload, 'ABC123', { usedCity: true });

  assert.equal(bundle.plate, 'ABC123');
  assert.equal(bundle.vehicle.marca, 'MAZDA');
  assert.equal(bundle.vehicle.linea, 'CX-30');
  assert.equal(bundle.vehicle.modelo, '2023');
  assert.equal(bundle.vehicle.color, 'ROJO');
  assert.equal(bundle.vehicle.cilindraje, 2000);
  assert.equal(bundle.vehicle.pesoBrutoKg, 1830);
  assert.equal(bundle.vehicle.ejes, 2);
  assert.equal(bundle.vehicle.pasajeros, 5);
  assert.equal(bundle.vehicle.puertas, 5);
  assert.equal(bundle.vehicle.numeroLicenciaTransito, '10035451456');
  assert.equal(bundle.vehicle.signals.regrabados, false);
  assert.equal(bundle.vehicle.tramites.length, 1);
  assert.equal(bundle.vehicle.tramites[0].tipo, 'TRÁMITE MATRÍCULA INICIAL');
  assert.equal(bundle.vehicle.tramites[0].organismo, 'SECRETARIA DISTRITAL DE MOVILIDAD DE BOGOTA');

  assert.equal(bundle.soat.vigente?.aseguradora, 'SBS SEGUROS');
  assert.equal(bundle.soat.vigente?.numeroPoliza, '1508006948335000');
  assert.equal(bundle.soat.vigente?.fechaInicio, '2025-09-20');
  assert.equal(bundle.soat.vigente?.fechaVencimiento, '2026-09-19');
  assert.equal(bundle.soat.vigente?.estado, 'VIGENTE');
  assert.equal(bundle.soat.historico.length, 1);

  assert.equal(bundle.rtm.vigente?.cda, 'CDA FONTIBON S.A.S');
  assert.equal(bundle.rtm.vigente?.numeroCertificado, '189733821');
  assert.equal(bundle.rtm.vigente?.fechaVencimiento, '2026-09-22');
  assert.equal(bundle.rtm.historico.length, 1);

  assert.equal(bundle.antecedentes.tieneLimitaciones, true);
  assert.equal(bundle.antecedentes.prendas.length, 1);
  assert.ok(bundle.antecedentes.prendas[0].includes('RCI COLOMBIA'));

  assert.equal(bundle.simit.totalDeuda, 522700);
  assert.equal(bundle.simit.comparendos.length, 1);
  assert.equal(bundle.simit.comparendos[0].numero, '11001000000012345678');
  assert.equal(bundle.simit.comparendos[0].codigoInfraccion, 'C14');
  assert.equal(bundle.simit.comparendos[0].secretaria, 'SECRETARÍA DISTRITAL DE MOVILIDAD DE BOGOTÁ');
  assert.equal(bundle.simit.acuerdosPago.length, 1);
  assert.equal(bundle.simit.acuerdosPago[0].numeroAcuerdo, '324');
  assert.equal(bundle.simit.acuerdosPago[0].saldoPendiente, 500000);

  assert.equal(bundle.impuesto.departamento, 'Bogotá D.C.');
  assert.equal(bundle.impuesto.alDia, false);
  assert.deepEqual(bundle.impuesto.vigenciasPendientes, [2026]);
  assert.equal(bundle.impuesto.valorPendiente, 465000);
  assert.equal(bundle.impuesto.anios?.length, 3);
  assert.equal(bundle.impuesto.portalUrl, 'https://www.haciendabogota.gov.co/es/sdh/pagos-impuesto-vehiculos');

  assert.equal(bundle.fasecolda.codigo, '05636023');
  assert.equal(bundle.fasecolda.valorComercial, 109100000);
  assert.equal(bundle.fasecolda.origen, 'vin');
  assert.equal(bundle.fasecolda.fichaTecnica.length, 6);

  assert.equal(bundle.picoYPlaca.ubicacion?.ciudad, 'Bogotá');
  assert.equal(bundle.picoYPlaca.ubicacion?.origen, 'ciudad');
  assert.equal(bundle.picoYPlaca.aplicaHoy, false);
  assert.equal(bundle.picoYPlaca.puedeCircularHoy, true);
  assert.equal(bundle.picoYPlaca.horario, 'L–V, 6:00–21:00');
  assert.equal(bundle.picoYPlaca.digitoPlaca, 'ultimo');
  assert.equal(bundle.picoYPlaca.ciudades.length, 1);

  assert.equal(bundle.siniestros.available, true);
  assert.equal(bundle.siniestros.perdidaTotal, true);
  assert.equal(bundle.siniestros.totalReclamaciones, 2);
  assert.equal(bundle.siniestros.reclamaciones[0].perdidaTotal, true);
  assert.equal(bundle.siniestros.reclamaciones[1].perdidaTotal, false);

  assert.equal(bundle.licencia.encontrada, true);
  assert.equal(bundle.licencia.estado, 'ACTIVO');
  assert.equal(bundle.licencia.organismoTransito, 'INSTITUTO DE MOVILIDAD');
  assert.equal(bundle.licencia.fechaVencimiento, '2035-04-23');
  assert.equal(bundle.licencia.categorias.length, 1);
  assert.equal(bundle.licencia.categorias[0].categoria, 'B1');

  const legacy = normalizePlacApiResponse(officialPayload, 'ABC123');
  assert.equal(legacy.hasRuntData, true);
  assert.equal(legacy.runt.brand, 'MAZDA');
  assert.equal(legacy.hasSoatData, true);
  assert.equal(legacy.soatCurrent?.insurerName, 'SBS SEGUROS');
  assert.equal(legacy.hasRtmData, true);
  assert.equal(legacy.rtmCurrent?.certificateNumber, '189733821');
  assert.equal(legacy.hasFinesData, true);
  assert.equal(legacy.vehicleFines.length, 1);
  assert.equal(legacy.hasFasecoldaData, true);
  assert.equal(legacy.fasecolda.commercialValueCop, 109100000);
  assert.equal(legacy.hasTaxesData, true);
  assert.equal(legacy.taxes.status, 'pendiente');
  assert.deepEqual(legacy.taxes.pendingYears, [2026]);

  // Also verify apellido_requerido notice on licencia block
  const withApellidoReq = normalizePlacApiFullBundle(
    {
      ...officialPayload,
      licencia: { status: 'error', code: 'apellido_requerido', data: null },
    },
    'ABC123'
  );
  assert.equal(withApellidoReq.licencia.encontrada, false);
  assert.equal(withApellidoReq.licencia.errorCode, 'apellido_requerido');
  assert.ok(withApellidoReq.licencia.errorMessage?.includes('primer apellido'));
  assert.equal(withApellidoReq.sourceNotices?.length, 1);
});


test('normalizePlacApiFullBundle parses all 10 v0.71.0+ blocks including tramites, historicos, oficios, SIMIT flags, Fasecolda fichaTecnica, GPS picoYPlaca, partial siniestros, and licencia', () => {
  const raw = {
    data: {
      vehicle: {
        placa: 'WLP456',
        marca: 'KENWORTH',
        linea: 'T800',
        modelo: 2022,
        color: 'BLANCO',
        claseVehiculo: 'TRACTOCAMION',
        tipoServicio: 'Público',
        carroceria: 'TRACTOR',
        cilindraje: 14900,
        combustible: 'DIESEL',
        estadoVehiculo: 'ACTIVO',
        fechaMatricula: '10/03/2022',
        organismoTransito: 'SDM BOGOTÁ D.C.',
        numeroLicenciaTransito: '10023456789',
        numeroSerie: 'KW998877665544',
        numeroMotor: 'ISX15000998877',
        numeroChasis: '1XKDD49X5NJ123456',
        capacidadCargaKg: 35000,
        pesoBrutoKg: 52000,
        ejes: 3,
        llantas: 10,
        pasajeros: 2,
        puertas: 2,
        regrabados: false,
        repotenciado: false,
        importado: true,
        vehiculoEnsenanza: false,
        antiguoClasico: false,
        seguridadEstado: false,
        tarjetaOperacion: {
          numero: 'TO-889900',
          empresa: 'TRANSPORTES ANDINOS S.A.S.',
          modalidad: 'Carga Nacional',
          radioAccion: 'Nacional',
          fechaExpedicion: '01/01/2026',
          fechaVencimiento: '01/01/2028',
          estado: 'ACTIVA',
        },
        polizasRc: [
          {
            numeroPoliza: 'RC-554433',
            tipo: 'RCE Carga',
            aseguradora: 'Seguros Bolívar',
            fechaInicio: '01/01/2026',
            fechaVencimiento: '01/01/2027',
            estado: 'VIGENTE',
            amparos: [
              { nombre: 'Daños a bienes de terceros', valorAsegurado: 500000000, deducible: '10%' },
            ],
          },
        ],
        tramites: [
          {
            tipo: 'Matrícula inicial',
            fecha: '10/03/2022',
            organismo: 'SDM BOGOTÁ D.C.',
            estado: 'AUTORIZADO',
          },
          {
            tipo: 'Traspaso de propiedad',
            fecha: '18/06/2024',
            organismo: 'SDM BOGOTÁ D.C.',
            estado: 'AUTORIZADO',
          },
        ],
        normalizacion: {
          tieneDeficiencia: true,
          estado: 'Pendiente',
          descripcion: 'Requiere saneamiento de registro inicial de carga',
          fecha: '12/01/2025',
        },
      },
      soat: {
        vigente: {
          numeroPoliza: 'SOAT-2026-88',
          aseguradora: 'Seguros del Estado',
          fechaInicio: '01/02/2026',
          fechaVencimiento: '01/02/2027',
          estado: 'VIGENTE',
        },
        historico: [
          {
            numeroPoliza: 'SOAT-2025-77',
            aseguradora: 'AXA Colpatria',
            fechaInicio: '01/02/2025',
            fechaVencimiento: '01/02/2026',
            estado: 'VENCIDO',
          },
          {
            numeroPoliza: 'SOAT-2026-88',
            aseguradora: 'Seguros del Estado',
            fechaInicio: '01/02/2026',
            fechaVencimiento: '01/02/2027',
            estado: 'VIGENTE',
          },
        ],
      },
      rtm: {
        vigente: {
          numeroCertificado: 'RTM-4455',
          cda: 'CDA Pesados Bogotá',
          fechaExpedicion: '15/03/2026',
          fechaVencimiento: '15/03/2027',
          estado: 'VIGENTE',
          vigente: true,
        },
        historico: [
          {
            numeroCertificado: 'RTM-3322',
            cda: 'CDA Pesados Bogotá',
            fechaVencimiento: '15/03/2026',
            estado: 'VENCIDO',
          },
          {
            numeroCertificado: 'RTM-4455',
            cda: 'CDA Pesados Bogotá',
            fechaVencimiento: '15/03/2027',
            estado: 'VIGENTE',
          },
        ],
      },
      antecedentes: {
        tieneLimitaciones: true,
        embargos: [
          {
            tipo: 'Embargo judicial',
            entidad: 'Juzgado 12 Civil Municipal',
            documento: 'OFICIO-2025-00981',
            fecha: '20/08/2025',
            estado: 'VIGENTE',
          },
        ],
        prendas: ['Leasing Bancolombia'],
      },
      simit: {
        totalDeuda: 650000,
        comparendos: [
          {
            numero: '11001000098765',
            placa: 'WLP456',
            tipo: 'Fotomulta',
            fecha: '04/04/2026',
            secretaria: 'Movilidad Bogotá',
            departamento: 'Bogotá D.C.',
            estadoCartera: 'Cobro coactivo',
            codigoInfraccion: 'C29',
            descripcion: 'Exceso de velocidad',
            valorOriginal: 600000,
            intereses: 50000,
            valorPagar: 650000,
            asociadaDocumento: true,
            asociadaPlaca: true,
          },
        ],
        acuerdosPago: [
          {
            numeroAcuerdo: 'AP-7788',
            secretaria: 'Movilidad Bogotá',
            estado: 'ACTIVO',
            valorTotal: 1200000,
            saldoPendiente: 400000,
            cuotasPendientes: 2,
            proximaCuota: '30/05/2026',
          },
        ],
      },
      impuesto: {
        estado: 'Pendiente',
        alDia: false,
        departamento: 'Cundinamarca',
        vigenciasPendientes: [2025],
        valorPendiente: 1450000,
        baseGravable: 280000000,
        fechaLimite: '25/07/2026',
      },
      fasecolda: {
        codigo: '04910022',
        valorComercial: 310000000,
        origen: 'Estados Unidos',
        fichaTecnica: {
          potenciaHp: '450 HP',
          transmision: 'Manual 18 velocidades',
          traccion: '6x4',
        },
      },
      picoYPlaca: {
        ubicacion: {
          ciudad: 'Bogotá',
          departamento: 'Cundinamarca',
        },
        digitoPlaca: '6',
        aplicaHoy: false,
        puedeCircularHoy: true,
        horario: '06:00 - 21:00',
      },
      siniestros: {
        data: null,
        errorCode: 'SINIESTROS_SOURCE_TIMEOUT',
        message: 'Fuente de aseguradoras temporalmente sin respuesta',
      },
      licencia: {
        estado: 'ACTIVA',
        organismoTransito: 'SDM BOGOTÁ D.C.',
        fechaVencimiento: '15/09/2028',
        categorias: [
          { categoria: 'C3', fechaVencimiento: '15/09/2028', estado: 'ACTIVA' },
        ],
      },
    },
  };

  const bundle = normalizePlacApiFullBundle(raw, 'WLP456', { usedGps: true });

  assert.equal(bundle.plate, 'WLP456');
  assert.equal(bundle.vehicle.capacidadCargaKg, 35000);
  assert.equal(bundle.vehicle.ejes, 3);
  assert.equal(bundle.vehicle.llantas, 10);
  assert.equal(bundle.vehicle.signals.importado, true);
  assert.equal(bundle.vehicle.tarjetaOperacion?.numero, 'TO-889900');
  assert.equal(bundle.vehicle.polizasRc.length, 1);
  assert.equal(bundle.vehicle.polizasRc[0].amparos[0].valorAsegurado, 500000000);
  assert.equal(bundle.vehicle.tramites.length, 2);
  assert.equal(bundle.vehicle.normalizacion?.tieneDeficiencia, true);
  // Masking verified on serie/motor/chasis
  assert.ok(bundle.vehicle.maskedNumeroSerie?.includes('•'));
  assert.equal(bundle.vehicle.maskedNumeroSerie?.includes('KW998877665544'), false);

  // SOAT & RTM historicos
  assert.equal(bundle.soat.vigente?.numeroPoliza, 'SOAT-2026-88');
  assert.equal(bundle.soat.historico.length, 2);
  assert.equal(bundle.rtm.vigente?.numeroCertificado, 'RTM-4455');
  assert.equal(bundle.rtm.historico.length, 2);

  // Antecedentes oficio documento
  assert.equal(bundle.antecedentes.embargos[0].documento, 'OFICIO-2025-00981');

  // SIMIT departamento, estadoCartera, asociadaDocumento, asociadaPlaca, acuerdosPago
  assert.equal(bundle.simit.comparendos[0].departamento, 'Bogotá D.C.');
  assert.equal(bundle.simit.comparendos[0].estadoCartera, 'Cobro coactivo');
  assert.equal(bundle.simit.comparendos[0].asociadaDocumento, true);
  assert.equal(bundle.simit.comparendos[0].asociadaPlaca, true);
  assert.equal(bundle.simit.acuerdosPago.length, 1);

  // Fasecolda origen + fichaTecnica
  assert.equal(bundle.fasecolda.origen, 'Estados Unidos');
  assert.equal(bundle.fasecolda.fichaTecnica.length, 3);

  // Pico y Placa GPS ubicacion & digitoPlaca
  assert.equal(bundle.picoYPlaca.ubicacion?.origen, 'gps');
  assert.equal(bundle.picoYPlaca.digitoPlaca, '6');

  // Partial siniestros failure handled gracefully without failing the bundle
  assert.equal(bundle.siniestros.available, false);
  assert.equal(bundle.siniestros.errorCode, 'SINIESTROS_SOURCE_TIMEOUT');
  assert.ok(bundle.siniestros.disclaimer.includes('no figura'));

  // Licencia
  assert.equal(bundle.licencia.encontrada, true);
  assert.equal(bundle.licencia.categorias[0].categoria, 'C3');

  // Summary highlights & helper utilities
  const summary = summarizeFullBundleAlerts(bundle);
  assert.equal(summary.criticalCount, 1);
  assert.equal(summary.warningCount, 3);
  assert.equal(formatFichaFieldLabel('potenciaHp'), 'Potencia hp');
  assert.ok(formatCopCurrency(650000).includes('650'));
});

test('executePlacApiFullVerification validates plate/document strictly and returns pending_credentials when key is unset', async () => {
  const invalidPlateRes = await executePlacApiFullVerification({
    plate: '12',
    docType: 'CC',
    docNumber: '1012345678',
  });
  assert.equal(invalidPlateRes.ok, false);
  assert.equal(invalidPlateRes.status, 'invalid_request');

  const invalidDocRes = await executePlacApiFullVerification({
    plate: 'BDQ25I',
    docType: 'CC',
    docNumber: '123',
  });
  assert.equal(invalidDocRes.ok, false);
  assert.equal(invalidDocRes.status, 'invalid_request');

  const prevKey = process.env.PLACAPI_API_KEY;
  try {
    delete process.env.PLACAPI_API_KEY;
    const pendingRes = await executePlacApiFullVerification({
      plate: 'BDQ25I',
      docType: 'CC',
      docNumber: '1012345678',
      ciudad: 'Bogotá',
    });
    assert.equal(pendingRes.ok, false);
    assert.equal(pendingRes.status, 'pending_credentials');
    assert.equal(pendingRes.creditsCost, 3);
    assert.equal(pendingRes.bundle, null);
  } finally {
    if (prevKey === undefined) delete process.env.PLACAPI_API_KEY;
    else process.env.PLACAPI_API_KEY = prevKey;
  }
});

test('normalizePlacApiDocType and resolvePlacApiServiceUrl conform strictly to official PlacApi OpenAPI 3.1', () => {
  assert.equal(normalizePlacApiDocType('cc'), 'CC');
  assert.equal(normalizePlacApiDocType('PAS'), 'PA');
  assert.equal(normalizePlacApiDocType('PPT'), 'PPT');
  assert.equal(normalizePlacApiDocType('RC'), 'RC');
  assert.equal(normalizePlacApiDocType('INVALID'), null);

  assert.equal(
    resolvePlacApiServiceUrl('https://placapi.com/api/consulta-full', 'apto_traspaso'),
    'https://placapi.com/api/apto-traspaso'
  );
  assert.equal(
    resolvePlacApiServiceUrl('https://placapi.com/api/consulta-full', 'comparendos'),
    'https://placapi.com/api/comparendos'
  );
  assert.equal(
    resolvePlacApiServiceUrl('https://placapi.com/api/consulta-full', 'garantias_rgm'),
    'https://placapi.com/api/garantias-rgm'
  );
  assert.equal(Object.keys(PLACAPI_OFFICIAL_SERVICES).length, 13);
});

test('parsePlacApiUpstreamError handles official 400, 401, 402, 404, 429, and 5xx credit/retry contracts accurately', () => {
  const err402NoCredits = parsePlacApiUpstreamError(402, {
    code: 'no_credits',
    costo: 3,
    saldo: 1,
  });
  assert.equal(err402NoCredits.category, 'credits_exhausted');
  assert.equal(err402NoCredits.code, 'no_credits');
  assert.equal(err402NoCredits.remainingCredits, 1);
  assert.equal(err402NoCredits.charged, false);

  const err402KeyCap = parsePlacApiUpstreamError(402, {
    code: 'key_limit_reached',
    tope: 100,
    restante: 0,
  });
  assert.equal(err402KeyCap.category, 'credits_exhausted');
  assert.equal(err402KeyCap.code, 'key_limit_reached');
  assert.equal(err402KeyCap.remainingCredits, 0);

  const err404Owner = parsePlacApiUpstreamError(404, {
    code: 'propietario_no_coincide',
    charged: false,
    freeNoResultsLeft: 8,
    fromCache: false,
  });
  assert.equal(err404Owner.category, 'not_found');
  assert.equal(err404Owner.code, 'propietario_no_coincide');
  assert.equal(err404Owner.charged, false);
  assert.equal(err404Owner.freeNoResultsLeft, 8);
  assert.ok(err404Owner.message.includes('propietario activo'));

  const err429 = parsePlacApiUpstreamError(429, { error: 'rate_limited' }, '42');
  assert.equal(err429.category, 'rate_limited');
  assert.equal(err429.retryAfterSeconds, 42);

  const err503 = parsePlacApiUpstreamError(503, null);
  assert.equal(err503.category, 'upstream_unavailable');
  assert.equal(err503.retryable, true);
  assert.equal(err503.charged, false);
});

test('PlacApiGuardrails enforces per-caller rate limits, daily credit caps, hashed cache keys, and in-flight deduplication', async () => {
  const guardrails = new PlacApiGuardrails({
    maxRequestsPerMinutePerCaller: 2,
    dailyCreditLimitPerCaller: 5,
    globalDailyCreditLimit: 10,
  });

  // Cache keys must hash raw document numbers so PII is never exposed in keys/logs
  const cacheKey = buildPlacApiCacheKey({
    callerId: 'uid_test_1',
    serviceId: 'consulta_full',
    plate: 'ABC123',
    docType: 'CC',
    docNumber: '1020304050',
  });
  assert.equal(cacheKey.includes('1020304050'), false);
  assert.equal(cacheKey.length, 64);

  // Rolling 60s rate limit
  const t0 = 1_700_000_000_000;
  assert.equal(guardrails.checkRateLimit('uid_a', t0).allowed, true);
  assert.equal(guardrails.checkRateLimit('uid_a', t0 + 1000).allowed, true);
  const blocked = guardrails.checkRateLimit('uid_a', t0 + 2000);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSeconds >= 57);
  // After window expires, allowed again
  assert.equal(guardrails.checkRateLimit('uid_a', t0 + 61_000).allowed, true);

  // Per-caller daily credit cap
  assert.equal(guardrails.checkCreditBudget('uid_b', 3, t0).allowed, true);
  guardrails.recordCreditsCharged('uid_b', 3, t0);
  const overCallerCap = guardrails.checkCreditBudget('uid_b', 3, t0);
  assert.equal(overCallerCap.allowed, false);
  assert.equal(overCallerCap.callerUsed, 3);

  // Concurrent in-flight deduplication executes upstream task only once
  let execCount = 0;
  const [r1, r2] = await Promise.all([
    guardrails.runDeduplicated('dedup-key', async () => {
      execCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      return { ok: true };
    }),
    guardrails.runDeduplicated('dedup-key', async () => {
      execCount += 1;
      return { ok: true };
    }),
  ]);
  assert.equal(execCount, 1);
  assert.deepEqual(r1, { ok: true });
  assert.deepEqual(r2, { ok: true });
});

test('normalizePlacApiFullBundle derives traspaso block, RTM exento/diasParaVencer, and Fasecolda rangoMercado', () => {
  const bundle = normalizePlacApiFullBundle(
    {
      vehicle: {
        status: 'ok',
        data: {
          placa: 'NUV123',
          marca: 'TOYOTA',
          linea: 'COROLLA CROSS',
          modelo: 2026,
          estado: 'ACTIVO',
          tramites: [
            { tramite: 'MATRÍCULA INICIAL', fecha: '2026-01-10', estado: 'AUTORIZADA' },
            { tramite: 'TRASPASO DE PROPIEDAD', fecha: '2026-06-01', estado: 'AUTORIZADA' },
          ],
        },
      },
      soat: {
        status: 'ok',
        data: {
          vigente: true,
          aseguradora: 'SURA',
          poliza: 'POL-123',
          fechaVencimiento: '2027-01-10',
          diasParaVencer: 180,
        },
      },
      rtm: {
        status: 'ok',
        data: {
          vigente: true,
          exento: true,
          fechaPrimeraRevision: '2031-01-10',
        },
      },
      antecedentes: {
        status: 'ok',
        data: {
          prendas: [],
          embargos: [],
          historicoPropietarios: 2,
        },
      },
      fasecolda: {
        status: 'ok',
        data: {
          codigo: '09012345',
          valorComercial: 138000000,
          rangoMercado: { min: 132000000, max: 145000000 },
        },
      },
    },
    'NUV123'
  );

  assert.equal(bundle.soat.diasParaVencer, 180);
  assert.equal(bundle.rtm.exento, true);
  assert.equal(bundle.rtm.fechaPrimeraRevision, '2031-01-10');
  assert.equal(bundle.fasecolda.rangoMercado?.min, 132000000);
  assert.equal(bundle.fasecolda.rangoMercado?.max, 145000000);
  assert.equal(bundle.traspaso?.aptoTraspaso, true);
  assert.equal(bundle.traspaso?.traspasosCount, 1);
  assert.equal(bundle.traspaso?.historicoPropietarios, 2);
  assert.equal(bundle.traspaso?.bloqueos.length, 0);
});

test('queryPlacApiFines routes doc-only queries to /api/comparendos, plate queries to /api/multas, and caches responses', async () => {
  placApiGuardrails.resetForTests();
  const prevKey = process.env.PLACAPI_API_KEY;
  const prevUrl = process.env.PLACAPI_API_URL;
  const origFetch = globalThis.fetch;
  const calledUrls: string[] = [];

  try {
    process.env.PLACAPI_API_KEY = 'test-live-key-fines';
    process.env.PLACAPI_API_URL = 'https://placapi.com/api/consulta-full';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      calledUrls.push(String(input));
      return new Response(
        JSON.stringify({
          cost: 1,
          fromCache: false,
          data: {
            multas: [
              {
                comparendoId: 'CMP-9901',
                placa: 'ABC123',
                fecha: '2026-05-01',
                organismo: 'SDM BOGOTÁ',
                infraccion: 'C29 - Exceso velocidad',
                valor: 650000,
                estado: 'pendiente',
              },
            ],
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    // 1. Document-only lookup MUST hit /api/comparendos
    const docOnlyRes = await queryPlacApiFines({
      docType: 'CC',
      docNumber: '1012345678',
      callerId: 'uid_fines_test',
    });
    assert.equal(docOnlyRes.status, 'configured');
    assert.equal(docOnlyRes.fines.length, 1);
    assert.equal(calledUrls[0], 'https://placapi.com/api/comparendos');

    // 2. Repeating identical doc-only lookup hits cache without calling fetch again
    const cachedDocRes = await queryPlacApiFines({
      docType: 'CC',
      docNumber: '1012345678',
      callerId: 'uid_fines_test',
    });
    assert.equal(cachedDocRes.fines.length, 1);
    assert.equal(calledUrls.length, 1);

    // 3. Plate lookup hits /api/multas
    const plateRes = await queryPlacApiFines({
      plate: 'ABC123',
      callerId: 'uid_fines_test',
    });
    assert.equal(plateRes.status, 'configured');
    assert.equal(calledUrls[1], 'https://placapi.com/api/multas');
  } finally {
    globalThis.fetch = origFetch;
    placApiGuardrails.resetForTests();
    if (prevKey === undefined) delete process.env.PLACAPI_API_KEY;
    else process.env.PLACAPI_API_KEY = prevKey;
    if (prevUrl === undefined) delete process.env.PLACAPI_API_URL;
    else process.env.PLACAPI_API_URL = prevUrl;
  }
});

test('executePlacApiServiceQuery supports official modular endpoints, credit controls, and 404 negative caching', async () => {
  placApiGuardrails.resetForTests();
  const prevKey = process.env.PLACAPI_API_KEY;
  const origFetch = globalThis.fetch;
  let fetchCalls = 0;

  try {
    process.env.PLACAPI_API_KEY = 'test-live-key-svc';

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      fetchCalls += 1;
      const url = String(input);
      if (url.endsWith('/apto-traspaso')) {
        return new Response(
          JSON.stringify({
            cost: 1,
            fromCache: false,
            placa: 'ABC123',
            aptoTraspaso: false,
            estado: 'ACTIVO',
            bloqueos: ['Registra prenda vigente'],
            detalle: { tieneGravamenes: false, tienePrendas: true, limitaciones: 0, garantias: 1 },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      if (url.endsWith('/reporte-hurto')) {
        return new Response(
          JSON.stringify({
            code: 'vehiculo_no_registrado',
            charged: false,
            freeNoResultsLeft: 9,
            fromCache: false,
          }),
          { status: 404, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({ code: 'no_credits', saldo: 0, costo: 1 }),
        { status: 402, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch;

    // 1. apto_traspaso live + cache
    const traspaso = await executePlacApiServiceQuery(
      { serviceId: 'apto_traspaso', plate: 'ABC123', docType: 'CC', docNumber: '1012345678' },
      { callerId: 'uid_svc_1' }
    );
    assert.equal(traspaso.ok, true);
    assert.equal(traspaso.status, 'ok');
    assert.equal(traspaso.creditsCharged, 1);
    assert.equal((traspaso.data as { aptoTraspaso: boolean }).aptoTraspaso, false);

    const traspasoCached = await executePlacApiServiceQuery(
      { serviceId: 'apto_traspaso', plate: 'ABC123', docType: 'CC', docNumber: '1012345678' },
      { callerId: 'uid_svc_1' }
    );
    assert.equal(traspasoCached.ok, true);
    assert.equal(traspasoCached.fromCache, true);
    assert.equal(traspasoCached.creditsCharged, 0);
    assert.equal(fetchCalls, 1);

    // 2. 404 negative cache protects freeNoResultsLeft quota
    const hurto404 = await executePlacApiServiceQuery(
      { serviceId: 'reporte_hurto', plate: 'ZZZ999' },
      { callerId: 'uid_svc_1' }
    );
    assert.equal(hurto404.ok, false);
    assert.equal(hurto404.status, 'not_found');
    assert.equal(hurto404.creditsCharged, 0);
    assert.equal(hurto404.creditUsage?.freeNoResultsLeft, 9);

    const hurto404Cached = await executePlacApiServiceQuery(
      { serviceId: 'reporte_hurto', plate: 'ZZZ999' },
      { callerId: 'uid_svc_1' }
    );
    assert.equal(hurto404Cached.status, 'not_found');
    assert.equal(hurto404Cached.fromCache, true);
    assert.equal(fetchCalls, 2);

    // 3. 402 credits_exhausted charges 0 credits
    const exhausted = await executePlacApiServiceQuery(
      { serviceId: 'garantias_rgm', plate: 'ABC123' },
      { callerId: 'uid_svc_1' }
    );
    assert.equal(exhausted.ok, false);
    assert.equal(exhausted.status, 'credits_exhausted');
    assert.equal(exhausted.creditsCharged, 0);
    assert.equal(exhausted.creditUsage?.remainingCredits, 0);
  } finally {
    globalThis.fetch = origFetch;
    placApiGuardrails.resetForTests();
    if (prevKey === undefined) delete process.env.PLACAPI_API_KEY;
    else process.env.PLACAPI_API_KEY = prevKey;
  }
});



