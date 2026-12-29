import type { DetailedFineItem, DetailedFineStatus, FinesStoreState, InfractionKind } from './finesLogic.ts';
import type {
  ColombianCityCode,
  FineRecord,
  FinesObligation,
  GarageVehicleRecord,
  TaxObligation,
  TaxPaymentStatus,
} from './garageLogic.ts';
import type {
  InsuranceHistoryEntry,
  InsuranceStoreState,
} from './insuranceLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';
import { extractVehicleVersionHint } from './vehicleSideImageLogic.ts';
import type {
  RtmInspectionHistoryEntry,
  RtmPeritajeStoreState,
} from './rtmPeritajeLogic.ts';
import {
  appendVehicleLookupHistory,
  sanitizeAuthorizedTechnicalInfo,
} from './garageLogic.ts';

function normalizeCityCodeFromText(
  text: string | null | undefined,
  fallback: ColombianCityCode
): ColombianCityCode {
  const norm = (text ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (norm.includes('bogot')) return 'bogota';
  if (norm.includes('medell') || norm.includes('antioquia') || norm.includes('envigado') || norm.includes('bello')) {
    return 'medellin';
  }
  if (norm.includes('cali') || norm.includes('valle')) return 'cali';
  if (norm.includes('barranquilla') || norm.includes('atlantico')) return 'barranquilla';
  if (norm.includes('bucaramanga') || norm.includes('santander')) return 'bucaramanga';
  if (norm.includes('cartagena') || norm.includes('bolivar')) return 'cartagena';
  if (norm.includes('pereira') || norm.includes('risaralda')) return 'pereira';
  if (norm.includes('manizales') || norm.includes('caldas')) return 'manizales';
  return fallback;
}

function mapSimitStatusToDetailedStatus(
  estado: string | null,
  estadoCartera: string | null
): DetailedFineStatus {
  const norm = `${estado ?? ''} ${estadoCartera ?? ''}`
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (norm.includes('anulad')) return 'anulado';
  if (norm.includes('pagad')) return 'pagado';
  if (norm.includes('acuerdo') || norm.includes('convenio')) return 'acuerdo_pago';
  if (norm.includes('impugn') || norm.includes('recurso')) return 'en_impugnacion';
  return 'pendiente';
}

function mapSimitStatusToGarageFineStatus(
  estado: string | null,
  estadoCartera: string | null
): FineRecord['status'] {
  const detailed = mapSimitStatusToDetailedStatus(estado, estadoCartera);
  if (detailed === 'pagado' || detailed === 'anulado') return 'pagado';
  if (detailed === 'acuerdo_pago') return 'acuerdo_pago';
  return 'pendiente';
}

function mapSimitKind(tipo: 'comparendo' | 'fotomulta' | 'multa'): InfractionKind {
  if (tipo === 'fotomulta') return 'fotomulta';
  if (tipo === 'multa') return 'multa_ejecutoriada';
  return 'comparendo';
}

function resolveGarageTaxStatus(params: {
  bundle: PlacApiFullBundle;
  todayIso: string;
}): {
  status: TaxPaymentStatus;
  year: number;
  amountCop: number | null;
} {
  const { bundle, todayIso } = params;
  const currentYear = Number(todayIso.slice(0, 4)) || new Date().getFullYear();

  const unpaidYearsFromAnios = (bundle.impuesto.anios ?? [])
    .filter((a) => a.pagado === false)
    .sort((a, b) => b.anio - a.anio);
  const pendingYears =
    bundle.impuesto.vigenciasPendientes.length > 0
      ? [...bundle.impuesto.vigenciasPendientes].sort((a, b) => b - a)
      : unpaidYearsFromAnios.map((a) => a.anio);

  if (bundle.impuesto.alDia === true && pendingYears.length === 0) {
    const latestPaid = (bundle.impuesto.anios ?? [])
      .filter((a) => a.pagado === true)
      .sort((a, b) => b.anio - a.anio)[0];
    return {
      status: 'paid',
      year: latestPaid?.anio ?? currentYear,
      amountCop: latestPaid?.valor !== null && latestPaid?.valor !== undefined ? Math.round(latestPaid.valor) : null,
    };
  }

  if (pendingYears.length > 0 || bundle.impuesto.alDia === false) {
    const targetYear = pendingYears[0] ?? currentYear;
    const isPastYear = targetYear < currentYear;
    const isPastDueDate =
      Boolean(bundle.impuesto.fechaLimite) && bundle.impuesto.fechaLimite! < todayIso;
    const status: TaxPaymentStatus = isPastYear || isPastDueDate ? 'overdue' : 'due_soon';

    const amountFromAnios = unpaidYearsFromAnios.reduce(
      (sum, item) => sum + (item.valor !== null && Number.isFinite(item.valor) ? item.valor : 0),
      0
    );
    const amountCop =
      bundle.impuesto.valorPendiente !== null && Number.isFinite(bundle.impuesto.valorPendiente)
        ? Math.round(bundle.impuesto.valorPendiente)
        : amountFromAnios > 0
          ? Math.round(amountFromAnios)
          : null;

    return {
      status,
      year: targetYear,
      amountCop,
    };
  }

  return {
    status: 'pending_query',
    year: currentYear,
    amountCop: null,
  };
}

/**
 * Pure mapper: applies an authorized PlacApiFullBundle onto a GarageVehicleRecord
 * without ever fabricating missing fields. Maps technical specs, SOAT, RTM,
 * SIMIT fines, vehicle taxes, Fasecolda commercial value, and lookup history.
 */
export function buildGarageVehiclePatchFromPlacApiBundle(params: {
  current: GarageVehicleRecord;
  bundle: PlacApiFullBundle;
  todayIso?: string;
}): GarageVehicleRecord {
  const { current, bundle } = params;
  const today = params.todayIso ?? new Date().toISOString().slice(0, 10);

  const vehicleType: 'moto' | 'carro' =
    bundle.vehicle.tipoVehiculoDetectado === 'moto' ? 'moto' : 'carro';

  const fuelLower = (bundle.vehicle.combustible ?? '').toLowerCase();
  const inferredPowertrain: 'combustion' | 'hibrido' | 'electrico' = fuelLower.includes('electr')
    ? 'electrico'
    : fuelLower.includes('hibrid') || fuelLower.includes('híbrid')
      ? 'hibrido'
      : 'combustion';

  const authorizedTechnicalInfo = sanitizeAuthorizedTechnicalInfo({
    organismoTransito: bundle.vehicle.organismoTransito ?? undefined,
    fechaMatricula: bundle.vehicle.fechaMatricula ?? undefined,
    numeroLicenciaTransito: bundle.vehicle.numeroLicenciaTransito ?? undefined,
    estadoVehiculo: bundle.vehicle.estadoVehiculo ?? undefined,
    maskedVin: bundle.vehicle.maskedVin ?? undefined,
    maskedNumeroMotor: bundle.vehicle.maskedNumeroMotor ?? undefined,
    maskedNumeroChasis: bundle.vehicle.maskedNumeroChasis ?? undefined,
    maskedNumeroSerie: bundle.vehicle.maskedNumeroSerie ?? undefined,
    capacidadCargaKg: bundle.vehicle.capacidadCargaKg,
    pesoBrutoKg: bundle.vehicle.pesoBrutoKg,
    pasajeros: bundle.vehicle.pasajeros,
    puertas: bundle.vehicle.puertas,
    ejes: bundle.vehicle.ejes,
    valorComercialFasecolda: bundle.fasecolda.valorComercial,
    codigoFasecolda: bundle.fasecolda.codigo ?? undefined,
    sourceProvider: 'placapi',
    verifiedAt: bundle.consultedAt,
  });

  const okSourcesCount = [
    bundle.vehicle.marca || bundle.vehicle.linea,
    bundle.soat.vigente || bundle.soat.historico.length > 0,
    bundle.rtm.vigente || bundle.rtm.historico.length > 0,
    bundle.simit.status !== null || bundle.simit.comparendos.length > 0,
    bundle.impuesto.alDia !== null || (bundle.impuesto.anios?.length ?? 0) > 0,
    bundle.fasecolda.valorComercial !== null || bundle.fasecolda.codigo !== null,
    bundle.siniestros.available,
    bundle.licencia.encontrada,
    bundle.picoYPlaca.ciudades.length > 0 || bundle.picoYPlaca.aplicaHoy !== null,
    bundle.propietarios?.available === true,
  ].filter(Boolean).length;

  const lookupSummary = [
    bundle.vehicle.marca,
    bundle.vehicle.linea,
    bundle.vehicle.modelo,
    bundle.soat.vigente ? 'SOAT verificado' : null,
    bundle.rtm.vigente ? 'RTM verificado' : null,
    bundle.fasecolda.valorComercial !== null ? 'Fasecolda' : null,
    bundle.propietarios?.available && bundle.propietarios.ownersCount !== null
      ? `${bundle.propietarios.ownersCount} propietario(s)`
      : null,
  ]
    .filter(Boolean)
    .join(' · ');

  // Map real SIMIT comparendos into FinesObligation only when SIMIT responded
  const simitResponded =
    bundle.simit.status !== null ||
    bundle.simit.comparendos.length > 0 ||
    bundle.simit.totalDeuda > 0;

  const mappedFineRecords: FineRecord[] = bundle.simit.comparendos.map((comp, idx) => ({
    id: `placapi-${comp.numero.replace(/[^A-Za-z0-9-]/g, '').slice(0, 32) || idx}`,
    comparendoNumber: comp.numero,
    date: comp.fecha ?? '',
    reason: comp.codigoInfraccion
      ? `${comp.codigoInfraccion} · ${comp.descripcion}`
      : comp.descripcion,
    amountCop: Math.max(0, Math.round(comp.valorPagar)),
    discountDeadline: null,
    status: mapSimitStatusToGarageFineStatus(comp.estado, comp.estadoCartera),
  }));

  const nextFines: FinesObligation = simitResponded
    ? {
        consultationStatus: 'verified',
        lastCheckedAt: today,
        sourceLabel: 'SIMIT vía PlacAPI',
        items: mappedFineRecords,
      }
    : current.meta.fines;

  // Map real vehicle taxes into TaxObligation only when Hacienda responded
  const taxesResponded =
    bundle.impuesto.alDia !== null ||
    (bundle.impuesto.anios && bundle.impuesto.anios.length > 0) ||
    bundle.impuesto.vigenciasPendientes.length > 0;

  let nextTaxes: TaxObligation = current.meta.taxes;
  if (taxesResponded) {
    const resolved = resolveGarageTaxStatus({ bundle, todayIso: today });
    nextTaxes = {
      consultationStatus: 'verified',
      year: resolved.year,
      status: resolved.status,
      dueDate: bundle.impuesto.fechaLimite ?? current.meta.taxes.dueDate,
      discountDueDate: bundle.impuesto.fechaDescuento ?? current.meta.taxes.discountDueDate,
      amountCop: resolved.amountCop,
      lastCheckedAt: today,
      sourceLabel: bundle.impuesto.departamento
        ? `Hacienda ${bundle.impuesto.departamento} vía PlacAPI`
        : 'Hacienda Departamental vía PlacAPI',
    };
  }

  return {
    ...current,
    profile: {
      ...current.profile,
      vehicle: {
        ...current.profile.vehicle,
        type: vehicleType,
        brand: bundle.vehicle.marca ?? current.profile.vehicle.brand,
        model: bundle.vehicle.linea ?? current.profile.vehicle.model,
        year: bundle.vehicle.modelo ?? current.profile.vehicle.year,
        displacementCc:
          bundle.vehicle.cilindraje !== null
            ? String(bundle.vehicle.cilindraje)
            : current.profile.vehicle.displacementCc,
      },
      documents: {
        ...current.profile.documents,
        soatExpiryDate:
          bundle.soat.vigente?.fechaVencimiento ?? current.profile.documents.soatExpiryDate,
        rtmExpiryDate:
          bundle.rtm.vigente?.fechaVencimiento ?? current.profile.documents.rtmExpiryDate,
      },
    },
    meta: {
      ...current.meta,
      line: bundle.vehicle.linea ?? current.meta.line,
      version:
        extractVehicleVersionHint({
          line: bundle.vehicle.linea,
          fasecoldaReferencia: bundle.fasecolda.referencia,
        }) || current.meta.version,
      color: bundle.vehicle.color ?? current.meta.color,
      vehicleClassLabel: bundle.vehicle.claseVehiculo ?? current.meta.vehicleClassLabel,
      bodywork: bundle.vehicle.carroceria ?? current.meta.bodywork,
      fuelType: bundle.vehicle.combustible ?? current.meta.fuelType,
      powertrain: inferredPowertrain,
      authorizedTechnicalInfo: authorizedTechnicalInfo ?? current.meta.authorizedTechnicalInfo,
      lookupHistory: appendVehicleLookupHistory(current.meta.lookupHistory, {
        consultedAt: bundle.consultedAt,
        provider: bundle.propietarios?.available ? 'placapi+verifik' : 'placapi',
        summary: lookupSummary || 'Consulta integral RUNT + SIMIT + Fasecolda',
        cached: false,
        sourcesCount: Math.max(1, okSourcesCount),
      }),
      serviceType:
        bundle.vehicle.tipoServicio?.toLowerCase().includes('públic') ||
        bundle.vehicle.tipoServicio?.toLowerCase().includes('public')
          ? 'publico'
          : 'particular',
      specsStatus:
        bundle.vehicle.marca || bundle.vehicle.linea ? 'verified' : current.meta.specsStatus,
      specsCheckedAt: bundle.vehicle.marca || bundle.vehicle.linea ? today : current.meta.specsCheckedAt,
      soatInsurer: bundle.soat.vigente?.aseguradora ?? current.meta.soatInsurer,
      soatCheckedAt: bundle.soat.vigente ? today : current.meta.soatCheckedAt,
      rtmCdaName: bundle.rtm.vigente?.cda ?? current.meta.rtmCdaName,
      rtmCheckedAt: bundle.rtm.vigente ? today : current.meta.rtmCheckedAt,
      fines: nextFines,
      taxes: nextTaxes,
    },
  };
}

/**
 * Pure mapper: merges real SIMIT fines from PlacApiFullBundle into FinesStoreState
 * for `/users/{uid}/fines` cloud persistence and FinesComparendosModule hydration.
 */
export function mergePlacApiBundleIntoFinesStore(params: {
  current: FinesStoreState;
  bundle: PlacApiFullBundle;
  fallbackCity: ColombianCityCode;
}): FinesStoreState | null {
  const { current, bundle, fallbackCity } = params;
  const plate = bundle.plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!plate) return null;

  const simitResponded =
    bundle.simit.status !== null ||
    bundle.simit.comparendos.length > 0 ||
    bundle.simit.totalDeuda > 0;
  if (!simitResponded) return null;

  const existing = current.byPlate[plate];
  const nowIso = bundle.consultedAt || new Date().toISOString();

  const items: DetailedFineItem[] = bundle.simit.comparendos.map((comp, idx) => ({
    id: `placapi_simit_${plate}_${comp.numero.replace(/[^A-Za-z0-9]/g, '').slice(0, 24) || idx}`,
    kind: mapSimitKind(comp.tipo),
    comparendoNumber: comp.numero,
    infractionCode: comp.codigoInfraccion ?? '',
    infractionDate: comp.fecha ?? '',
    notificationDate: null,
    cityCode: normalizeCityCodeFromText(comp.secretaria ?? comp.departamento, fallbackCity),
    location: comp.departamento ?? '',
    description: comp.descripcion,
    authorityName: comp.secretaria ?? 'SIMIT Nacional',
    originalAmountCop: Math.max(0, Math.round(comp.valorOriginal)),
    pendingAmountCop: Math.max(0, Math.round(comp.valorPagar)),
    status: mapSimitStatusToDetailedStatus(comp.estado, comp.estadoCartera),
    paymentDeadline: null,
    officialSourceLabel: 'SIMIT vía PlacAPI',
    notes: comp.estadoCartera ? `Cartera: ${comp.estadoCartera}` : undefined,
    createdAt: nowIso,
    updatedAt: nowIso,
  }));

  return {
    ...current,
    byPlate: {
      ...current.byPlate,
      [plate]: {
        plate,
        consultationStatus: 'verified',
        lastConsultedAt: nowIso.slice(0, 10),
        lastConsultedSource: 'SIMIT vía PlacAPI',
        alertConfig: existing?.alertConfig ?? {
          enabled: true,
          checkIntervalDays: 15,
          discountAlertDaysBefore: 5,
        },
        items,
        courseAppointments: existing?.courseAppointments ?? [],
      },
    },
  };
}

/**
 * Pure mapper: merges real SOAT current + historical policies from PlacApiFullBundle
 * into InsuranceStoreState for `/users/{uid}/insurancePolicies` persistence.
 */
export function mergePlacApiBundleIntoInsuranceStore(params: {
  current: InsuranceStoreState;
  bundle: PlacApiFullBundle;
}): InsuranceStoreState | null {
  const { current, bundle } = params;
  const plate = bundle.plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!plate) return null;
  if (!bundle.soat.vigente && bundle.soat.historico.length === 0) return null;

  const existing = current.byPlate[plate];
  const nowIso = bundle.consultedAt || new Date().toISOString();
  const recordedDate = nowIso.slice(0, 10);

  const existingHistory = existing?.history ?? [];
  const existingKeys = new Set(
    existingHistory.map((h) => `${h.kind}:${h.policyNumber}:${h.expiryDate ?? ''}`)
  );
  const nextHistory: InsuranceHistoryEntry[] = [...existingHistory];

  for (const [idx, item] of bundle.soat.historico.entries()) {
    const policyNumber = item.numeroPoliza ?? '';
    const key = `soat:${policyNumber}:${item.fechaVencimiento ?? ''}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);
    nextHistory.push({
      id: `placapi_soat_${plate}_${policyNumber.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || idx}`,
      kind: 'soat',
      insurer: item.aseguradora ?? 'Aseguradora RUNT',
      policyNumber,
      issueDate: item.fechaInicio ?? item.fechaExpedicion,
      expiryDate: item.fechaVencimiento,
      recordedAt: recordedDate,
      sourceLabel: 'RUNT vía PlacAPI',
      documentId: null,
      notes: item.estado ?? undefined,
    });
  }

  return {
    ...current,
    byPlate: {
      ...current.byPlate,
      [plate]: {
        plate,
        soat: bundle.soat.vigente
          ? {
              status: 'verified',
              policyNumber: bundle.soat.vigente.numeroPoliza ?? existing?.soat.policyNumber ?? '',
              insurer: bundle.soat.vigente.aseguradora ?? existing?.soat.insurer ?? '',
              issueDate:
                bundle.soat.vigente.fechaInicio ??
                bundle.soat.vigente.fechaExpedicion ??
                existing?.soat.issueDate ??
                null,
              expiryDate:
                bundle.soat.vigente.fechaVencimiento ?? existing?.soat.expiryDate ?? null,
              lastConsultedAt: recordedDate,
              sourceLabel: 'RUNT vía PlacAPI',
              documentId: existing?.soat.documentId ?? null,
            }
          : existing?.soat ?? {
              status: 'pending_query',
              policyNumber: '',
              insurer: '',
              issueDate: null,
              expiryDate: null,
              lastConsultedAt: recordedDate,
              sourceLabel: 'RUNT vía PlacAPI',
              documentId: null,
            },
        alertConfig: existing?.alertConfig ?? {
          enabled: true,
          daysBefore: [30, 15, 7, 1],
        },
        todoRiesgoPolicies: existing?.todoRiesgoPolicies ?? [],
        history: nextHistory.slice(0, 25),
        orders: existing?.orders ?? [],
        documentsMeta: existing?.documentsMeta ?? [],
      },
    },
  };
}

/**
 * Pure mapper: merges real RTM current + historical inspections from PlacApiFullBundle
 * into RtmPeritajeStoreState for `/users/{uid}/maintenances` persistence.
 */
export function mergePlacApiBundleIntoRtmStore(params: {
  current: RtmPeritajeStoreState;
  bundle: PlacApiFullBundle;
}): RtmPeritajeStoreState | null {
  const { current, bundle } = params;
  const plate = bundle.plate.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  if (!plate) return null;
  if (!bundle.rtm.vigente && bundle.rtm.historico.length === 0) return null;

  const existing = current.byPlate[plate];
  const nowIso = bundle.consultedAt || new Date().toISOString();

  const existingHist = existing?.inspectionHistory ?? [];
  const existingKeys = new Set(
    existingHist.map((h) => `${h.certificateNumber}:${h.inspectionDate}`)
  );
  const nextHist: RtmInspectionHistoryEntry[] = [...existingHist];

  for (const [idx, item] of bundle.rtm.historico.entries()) {
    const cert = item.numeroCertificado ?? '';
    const date = item.fechaExpedicion ?? '';
    const key = `${cert}:${date}`;
    if (existingKeys.has(key)) continue;
    existingKeys.add(key);

    const estadoNorm = (item.estado ?? '').toLowerCase();
    const result: RtmInspectionHistoryEntry['result'] = estadoNorm.includes('rechaz')
      ? 'rechazada'
      : estadoNorm.includes('condicion')
        ? 'condicionada'
        : 'aprobada';

    nextHist.push({
      id: `placapi_rtm_${plate}_${cert.replace(/[^A-Za-z0-9]/g, '').slice(0, 20) || idx}`,
      inspectionDate: date,
      expiryDate: item.fechaVencimiento,
      cdaName: item.cda ?? 'CDA RUNT',
      certificateNumber: cert,
      result,
      documentId: null,
      notes: item.estado ?? undefined,
    });
  }

  return {
    ...current,
    byPlate: {
      ...current.byPlate,
      [plate]: {
        plate,
        rtm: bundle.rtm.vigente
          ? {
              status: 'verified',
              certificateNumber:
                bundle.rtm.vigente.numeroCertificado ?? existing?.rtm.certificateNumber ?? '',
              cdaName: bundle.rtm.vigente.cda ?? existing?.rtm.cdaName ?? '',
              issueDate: bundle.rtm.vigente.fechaExpedicion ?? existing?.rtm.issueDate ?? null,
              expiryDate: bundle.rtm.vigente.fechaVencimiento ?? existing?.rtm.expiryDate ?? null,
              lastConsultedAt: nowIso.slice(0, 10),
              sourceLabel: 'RUNT vía PlacAPI',
              documentId: existing?.rtm.documentId ?? null,
            }
          : existing?.rtm ?? {
              status: 'pending_query',
              certificateNumber: '',
              cdaName: '',
              issueDate: null,
              expiryDate: null,
              lastConsultedAt: nowIso.slice(0, 10),
              sourceLabel: 'RUNT vía PlacAPI',
              documentId: null,
            },
        alertConfig: existing?.alertConfig ?? {
          enabled: true,
          daysBefore: [30, 15, 7, 1],
        },
        appointments: existing?.appointments ?? [],
        inspectionHistory: nextHist.slice(0, 25),
        certificatesMeta: existing?.certificatesMeta ?? [],
      },
    },
  };
}
