import test from 'node:test';
import assert from 'node:assert/strict';
import { VehicleCatalogService } from './vehicleCatalogService.ts';
import {
  matchPlacApiToCatalog,
  validateCatalogCombination,
} from '../src/utils/vehicleCatalogData.ts';
import { createVehicleByPlate } from '../src/utils/garageLogic.ts';
import {
  buildFirestoreVehiclePayload,
  reconstructGarageFromCloudDocs,
} from '../src/utils/cloudPersistenceLogic.ts';
import { validateTroppaAddVehicleForm } from '../src/utils/troppaVehicleFormLogic.ts';

test('VehicleCatalogService exposes all 10 Colombian vehicle categories and dependent brand/line filtering', () => {
  const svc = new VehicleCatalogService();
  const categories = svc.getCategories();
  assert.equal(categories.length, 10);

  const categoryIds = categories.map((c) => c.id);
  for (const required of [
    'automovil',
    'motocicleta',
    'camioneta',
    'suv',
    'pickup',
    'electrico',
    'hibrido',
    'camion',
    'bus',
    'comercial',
  ]) {
    assert.ok(categoryIds.includes(required as typeof categoryIds[number]), `Missing category ${required}`);
  }

  // Motocicleta -> Yamaha -> MT-03 -> 2025 -> 321 cc
  const motoBrands = svc.getBrands('motocicleta');
  assert.ok(motoBrands.includes('Yamaha'));
  assert.ok(motoBrands.includes('BMW Motorrad'));
  assert.ok(!motoBrands.includes('Chevrolet'));

  const yamahaLines = svc.getLines('motocicleta', 'Yamaha').map((m) => m.line);
  assert.ok(yamahaLines.includes('MT-03'));
  assert.ok(yamahaLines.includes('MT-07'));
  assert.ok(yamahaLines.includes('NMAX 155'));

  const mt03Details = svc.getModelDetails({
    categoryId: 'motocicleta',
    brand: 'Yamaha',
    line: 'MT-03',
    year: '2025',
  });
  assert.ok(mt03Details.model);
  assert.ok(mt03Details.years.includes('2025'));
  assert.ok(mt03Details.displacementsCc.includes('321'));
  assert.ok(mt03Details.generations.some((g) => g.label.includes('2nd Gen')));

  // Automóvil -> Toyota -> Corolla -> 2024 -> XEI
  const corollaDetails = svc.getModelDetails({
    categoryId: 'automovil',
    brand: 'Toyota',
    line: 'Corolla',
    year: '2024',
    version: 'XEI',
  });
  assert.ok(corollaDetails.model);
  assert.ok(corollaDetails.versions.some((v) => v.name === 'XEI'));
  assert.ok(corollaDetails.years.includes('2024'));

  // Mazda 3 distinguishes 3rd Gen (BM/BN) vs 4th Gen (BP) by year
  const mazda3Old = svc.getModelDetails({
    categoryId: 'automovil',
    brand: 'Mazda',
    line: 'Mazda 3',
    year: '2017',
  });
  const mazda3New = svc.getModelDetails({
    categoryId: 'automovil',
    brand: 'Mazda',
    line: 'Mazda 3',
    year: '2024',
  });
  assert.ok(mazda3Old.generations.some((g) => g.label.includes('BM/BN')));
  assert.ok(mazda3New.generations.some((g) => g.label.includes('BP')));

  // BMW S 1000 RR and BYD Yuan Up (EV)
  const s1000rr = svc.getModelDetails({
    categoryId: 'motocicleta',
    brand: 'BMW Motorrad',
    line: 'S 1000 RR',
    year: '2024',
  });
  assert.ok(s1000rr.model);
  assert.ok(s1000rr.displacementsCc.includes('999'));

  const yuanUp = svc.getModelDetails({
    categoryId: 'electrico',
    brand: 'BYD',
    line: 'Yuan Up',
    year: '2025',
  });
  assert.ok(yuanUp.model);
  assert.ok(yuanUp.fuelTypes.includes('Eléctrico'));
  assert.ok(yuanUp.batteryCapacitiesKwh.some((b) => b.includes('45.1')));
  assert.ok(yuanUp.engineSpecs.some((spec) => spec.includes('130 kW')));
});

test('VehicleCatalogService smart search resolves all 10 Colombian benchmark queries accurately', async () => {
  const svc = new VehicleCatalogService();

  const cases: Array<{
    query: string;
    expectedBrand: string;
    expectedLine: string;
    expectedVersionSubstring?: string;
  }> = [
    { query: 'Mazda CX-30 Grand Touring', expectedBrand: 'Mazda', expectedLine: 'CX-30', expectedVersionSubstring: 'Grand Touring' },
    { query: 'Renault Duster Intens', expectedBrand: 'Renault', expectedLine: 'Duster', expectedVersionSubstring: 'Intens' },
    { query: 'Chevrolet Onix Turbo Premier', expectedBrand: 'Chevrolet', expectedLine: 'Onix', expectedVersionSubstring: 'Premier' },
    { query: 'Toyota Corolla Cross Hybrid', expectedBrand: 'Toyota', expectedLine: 'Corolla Cross', expectedVersionSubstring: 'Hybrid' },
    { query: 'BYD Yuan Up GS', expectedBrand: 'BYD', expectedLine: 'Yuan Up', expectedVersionSubstring: 'GS' },
    { query: 'Volkswagen Golf GTI', expectedBrand: 'Volkswagen', expectedLine: 'Golf', expectedVersionSubstring: 'GTI' },
    { query: 'BMW 320i M Sport', expectedBrand: 'BMW', expectedLine: 'Serie 3', expectedVersionSubstring: '320i M Sport' },
    { query: 'Yamaha MT-03', expectedBrand: 'Yamaha', expectedLine: 'MT-03' },
    { query: 'Bajaj Pulsar NS 200', expectedBrand: 'Bajaj', expectedLine: 'Pulsar NS 200' },
    { query: 'AKT NKD 125', expectedBrand: 'AKT', expectedLine: 'NKD 125' },
  ];

  for (const item of cases) {
    const res = await svc.searchModels(item.query);
    assert.ok(res.matches.length > 0, `Expected search results for "${item.query}"`);
    const top = res.matches[0];
    assert.equal(top.model.brand, item.expectedBrand, `Top brand mismatch for "${item.query}"`);
    assert.equal(top.model.line, item.expectedLine, `Top line mismatch for "${item.query}"`);
    if (item.expectedVersionSubstring) {
      assert.ok(
        (top.matchedVersion || '').toLowerCase().includes(item.expectedVersionSubstring.toLowerCase()),
        `Expected matchedVersion "${top.matchedVersion}" to include "${item.expectedVersionSubstring}" for "${item.query}"`,
      );
    }
  }
});

test('VehicleCatalogService blocks impossible year/version/category combinations and includes Colombian classics', () => {
  const svc = new VehicleCatalogService();

  // Mazda 3 2015 cannot have Carbon Edition (BP 2023+)
  const mazda2015Details = svc.getModelDetails({
    categoryId: 'automovil',
    brand: 'Mazda',
    line: 'Mazda 3',
    year: '2015',
  });
  assert.ok(!mazda2015Details.versions.some((v) => v.name === 'Carbon Edition'));
  const invalidMazda = validateCatalogCombination({
    categoryId: 'automovil',
    brand: 'Mazda',
    line: 'Mazda 3',
    year: '2015',
    version: 'Carbon Edition',
  });
  assert.equal(invalidMazda.valid, false);

  // Bajaj Pulsar NS 200 2015 cannot have FI ABS UG (2024+)
  const pulsar2015 = svc.getModelDetails({
    categoryId: 'motocicleta',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    year: '2015',
  });
  assert.ok(!pulsar2015.versions.some((v) => v.name.includes('UG')));
  const pulsar2025 = svc.getModelDetails({
    categoryId: 'motocicleta',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    year: '2025',
  });
  assert.ok(pulsar2025.versions.some((v) => v.name.includes('UG')));

  // Chevrolet Onix 2016 cannot have Premier Turbo Sedán (2020+)
  const invalidOnix = validateCatalogCombination({
    categoryId: 'automovil',
    brand: 'Chevrolet',
    line: 'Onix',
    year: '2016',
    version: 'Premier Turbo Sedán',
  });
  assert.equal(invalidOnix.valid, false);

  // Yamaha is not an automóvil
  const invalidMotoAsCar = validateCatalogCombination({
    categoryId: 'automovil',
    brand: 'Yamaha',
    line: 'MT-03',
    year: '2024',
  });
  assert.equal(invalidMotoAsCar.valid, false);

  // Colombian classics and national motos exist
  for (const classic of [
    { categoryId: 'automovil' as const, brand: 'Renault', line: 'Renault 4', year: '1988' },
    { categoryId: 'automovil' as const, brand: 'Chevrolet', line: 'Sprint', year: '1998' },
    { categoryId: 'automovil' as const, brand: 'Mazda', line: '323', year: '1995' },
    { categoryId: 'motocicleta' as const, brand: 'AKT', line: 'NKD 125', year: '2024' },
    { categoryId: 'motocicleta' as const, brand: 'Victory', line: 'MRX 150', year: '2024' },
  ]) {
    const details = svc.getModelDetails(classic);
    assert.ok(details.model, `Expected Colombian catalog entry for ${classic.brand} ${classic.line}`);
    assert.ok(details.years.includes(classic.year), `Expected year ${classic.year} for ${classic.brand} ${classic.line}`);
  }

  // Form validator rejects impossible combination when not manual
  const formResult = validateTroppaAddVehicleForm(
    {
      mobilityTab: 'carro_moto',
      categoryId: 'automovil',
      plate: 'MAZ304',
      city: 'bogota',
      brand: 'Mazda',
      line: 'Mazda 3',
      modelYear: '2015',
      generation: '',
      version: 'Carbon Edition',
      engineSpec: '',
      displacementCc: '',
      batteryCapacityKwh: '',
      fuelType: 'Gasolina',
      transmission: '',
      bodywork: 'Sedán',
      color: 'Rojo Alma',
      isManualLine: false,
      docType: 'CC',
      docNumber: '',
      acceptedHabeasData: true,
      confirmedOwnership: true,
    },
    [],
  );
  assert.equal(formResult.valid, false);
  assert.ok(formResult.error && formResult.error.length > 0, 'Expected validation error for impossible Mazda 3 2015 Carbon Edition');
});

test('VehicleCatalogService PlacApi mapping, provider status, and Firestore round-trip persistence work end-to-end', async () => {
  const svc = new VehicleCatalogService();

  const mapped = matchPlacApiToCatalog({
    brand: 'YAMAHA',
    line: 'MT-03',
    year: '2025',
    displacementCc: '321',
    vehicleType: 'moto',
  });
  assert.equal(mapped.categoryId, 'motocicleta');
  assert.equal(mapped.brand, 'Yamaha');
  assert.equal(mapped.line, 'MT-03');
  assert.equal(mapped.year, '2025');
  assert.equal(mapped.version, ''); // Never invents trim when PlacApi didn't specify one

  const status = svc.getStatusSnapshot();
  assert.equal(status.service, 'VehicleCatalogService');
  assert.equal(status.country, 'CO');
  assert.equal(status.totalCategories, 10);
  assert.equal(status.supportsManualRegistration, true);
  assert.equal(status.providers.troppaColombianCatalog, true);

  // Catalog vehicle Firestore round-trip
  const evVehicle = createVehicleByPlate({
    plate: 'BYD205',
    type: 'carro',
    city: 'bogota',
    catalogId: 'byd-yuan-up',
    brand: 'BYD',
    line: 'Yuan Up',
    year: '2025',
    generation: '1st Gen (2024–2026)',
    version: 'GS 380 km',
    trimLevel: 'GS 380 km',
    engineSpec: 'Eléctrico Síncrono 130 kW (174 HP)',
    batteryCapacityKwh: '45.1 kWh (Blade LFP)',
    fuelType: 'Eléctrico',
    transmission: 'Automática 1 vel. (Directa EV)',
    bodywork: 'SUV Compacto',
    color: 'Blanco',
    powertrain: 'electrico',
    catalogProvider: 'troppa_catalog_co',
    catalogValidationStatus: 'catalog_verified',
    imageVerificationStatus: 'user_confirmed',
    sideImageSource: 'carimages_api',
  });

  const payload = buildFirestoreVehiclePayload({
    uid: 'uid_test_123',
    vehicle: evVehicle,
    isPrimary: true,
  });
  assert.equal(payload.catalogId, 'byd-yuan-up');
  assert.equal(payload.batteryCapacityKwh, '45.1 kWh (Blade LFP)');
  assert.equal(payload.transmission, 'Automática 1 vel. (Directa EV)');
  assert.equal(payload.catalogValidationStatus, 'catalog_verified');
  assert.equal(payload.engineSpec, 'Eléctrico Síncrono 130 kW (174 HP)');

  const reconstructed = reconstructGarageFromCloudDocs({
    vehicleDocs: [{ id: evVehicle.id, data: payload }],
    activeVehicleId: evVehicle.id,
  });
  const restored = reconstructed.vehicles[0];
  assert.equal(restored.meta.catalogId, 'byd-yuan-up');
  assert.equal(restored.meta.batteryCapacityKwh, '45.1 kWh (Blade LFP)');
  assert.equal(restored.meta.transmission, 'Automática 1 vel. (Directa EV)');
  assert.equal(restored.meta.catalogProvider, 'troppa_catalog_co');
  assert.equal(restored.meta.catalogValidationStatus, 'catalog_verified');
  assert.equal(restored.meta.engineSpec, 'Eléctrico Síncrono 130 kW (174 HP)');

  // Manual fallback vehicle preserves pending_validation status
  const manualVehicle = createVehicleByPlate({
    plate: 'MAN999',
    type: 'carro',
    city: 'bogota',
    brand: 'Marca Especial',
    line: 'Prototipo 999',
    year: '2024',
    color: 'Gris',
    catalogProvider: 'manual',
    catalogValidationStatus: 'pending_validation',
  });
  const manualPayload = buildFirestoreVehiclePayload({
    uid: 'uid_test_123',
    vehicle: manualVehicle,
    isPrimary: false,
  });
  assert.equal(manualPayload.catalogValidationStatus, 'pending_validation');
  const restoredManual = reconstructGarageFromCloudDocs({
    vehicleDocs: [{ id: manualVehicle.id, data: manualPayload }],
    activeVehicleId: manualVehicle.id,
  }).vehicles[0];
  assert.equal(restoredManual.meta.catalogValidationStatus, 'pending_validation');
});

