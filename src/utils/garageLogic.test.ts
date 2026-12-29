import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addVehicleToGarage,
  countGarageAttentionBadges,
  createEmptyVirtualGarage,
  createVehicleByPlate,
  evaluatePicoYPlacaToday,
  evaluateVehicleObligations,
  formatPlateDisplay,
  parseVirtualGarageState,
  removeGarageVehicle,
  updateGarageVehicle,
  validateColombianPlate,
} from './garageLogic';

test('validateColombianPlate accurately distinguishes cars, motorcycles, and invalid plates', () => {
  const car = validateColombianPlate(' klo-456 ');
  assert.equal(car.valid, true);
  assert.equal(car.normalized, 'KLO456');
  assert.equal(car.formatted, 'KLO·456');
  assert.equal(car.detectedType, 'carro');

  const moto = validateColombianPlate('mtr 89g');
  assert.equal(moto.valid, true);
  assert.equal(moto.normalized, 'MTR89G');
  assert.equal(moto.formatted, 'MTR·89G');
  assert.equal(moto.detectedType, 'moto');

  const legacyMoto = validateColombianPlate('abc12');
  assert.equal(legacyMoto.valid, true);
  assert.equal(legacyMoto.detectedType, 'moto');

  const invalid = validateColombianPlate('123ABC');
  assert.equal(invalid.valid, false);
  assert.ok(invalid.error);

  assert.equal(formatPlateDisplay('KLO456'), 'KLO·456');
});

test('createVehicleByPlate never fabricates unverified specs or obligation dates', () => {
  const car = createVehicleByPlate({
    plate: 'KLO456',
    type: 'carro',
    city: 'bogota',
  });

  assert.equal(car.plate, 'KLO456');
  assert.equal(car.profile.vehicle.brand, '');
  assert.equal(car.profile.vehicle.model, '');
  assert.equal(car.meta.line, '');
  assert.equal(car.profile.vehicle.year, '');
  assert.equal(car.meta.color, '');
  assert.equal(car.meta.specsStatus, 'pending');
  assert.equal(car.profile.documents.soatExpiryDate, null);
  assert.equal(car.profile.documents.rtmExpiryDate, null);
  assert.equal(car.meta.fines.consultationStatus, 'pending');
  assert.equal(car.meta.taxes.consultationStatus, 'pending');

  const evals = evaluateVehicleObligations(car, new Date(2026, 11, 3, 10, 0, 0));
  assert.equal(evals.soat.isPendingQuery, true);
  assert.equal(evals.soat.tone, 'yellow');
  assert.equal(evals.rtm.isPendingQuery, true);
  assert.equal(evals.fines.isPendingQuery, true);
  assert.equal(evals.taxes.isPendingQuery, true);
  assert.equal(evals.overall.tone, 'yellow');
});

test('evaluatePicoYPlacaToday applies Bogotá odd/even car rules, weekend exemption, and moto exemption', () => {
  // 2026-12-03 is Thursday (odd day 3): plates 1-2-3-4-5 circulate, 6-7-8-9-0 restricted
  const oddThursday = new Date(2026, 11, 3, 10, 0, 0);
  const restrictedCar = evaluatePicoYPlacaToday('KLO456', 'carro', 'bogota', oddThursday);
  assert.equal(restrictedCar.tone, 'red');
  assert.equal(restrictedCar.appliesToday, true);

  const allowedCar = evaluatePicoYPlacaToday('ABC123', 'carro', 'bogota', oddThursday);
  assert.equal(allowedCar.tone, 'green');
  assert.equal(allowedCar.appliesToday, false);

  // Even day (Friday 2026-12-04): plates 6-7-8-9-0 circulate, 1-2-3-4-5 restricted
  const evenFriday = new Date(2026, 11, 4, 10, 0, 0);
  assert.equal(evaluatePicoYPlacaToday('KLO456', 'carro', 'bogota', evenFriday).tone, 'green');
  assert.equal(evaluatePicoYPlacaToday('ABC123', 'carro', 'bogota', evenFriday).tone, 'red');

  // Motorcycle in Bogotá is exempt every day
  const moto = evaluatePicoYPlacaToday('MTR89G', 'moto', 'bogota', oddThursday);
  assert.equal(moto.tone, 'green');
  assert.equal(moto.isExempt, true);

  // Weekend in Bogotá is exempt for cars
  const saturday = new Date(2026, 11, 5, 10, 0, 0);
  assert.equal(evaluatePicoYPlacaToday('KLO456', 'carro', 'bogota', saturday).tone, 'green');

  // Rotating municipal city (Medellín on weekday) honestly marks local decree check
  const medellinCar = evaluatePicoYPlacaToday('KLO456', 'carro', 'medellin', oddThursday);
  assert.equal(medellinCar.tone, 'yellow');
  assert.equal(medellinCar.needsLocalVerification, true);
});

test('evaluateVehicleObligations rolls up red/yellow/green statuses and sorts upcoming deadlines by urgency', () => {
  const fixedNow = new Date(2026, 11, 4, 10, 0, 0); // 2026-12-04
  const car = createVehicleByPlate({
    plate: 'KLO456',
    type: 'carro',
    city: 'bogota',
    brand: 'Mazda',
    model: '3',
    line: 'Grand Touring',
    year: '2022',
    color: 'Gris Máquina',
  });

  car.profile.odometer.currentKm = 31000;
  car.profile.oilReminder = { intervalKm: 5000, lastChangeKm: 30000, lastChangeDate: '2026-10-01' };
  car.profile.documents.soatExpiryDate = '2027-06-15'; // valid -> green
  car.profile.documents.rtmExpiryDate = '2026-12-14'; // 10 days -> yellow
  car.meta.fines = {
    consultationStatus: 'verified',
    lastCheckedAt: '2026-12-04',
    sourceLabel: 'SIMIT Oficial',
    items: [
      {
        id: 'f1',
        comparendoNumber: '110010000000123',
        date: '2026-11-20',
        reason: 'C14 · Transitar en sitios restringidos',
        amountCop: 572600,
        discountDeadline: '2026-12-10',
        status: 'pendiente',
      },
    ],
  };
  car.meta.taxes = {
    consultationStatus: 'verified',
    year: 2026,
    status: 'paid',
    dueDate: null,
    discountDueDate: null,
    amountCop: 1200000,
    lastCheckedAt: '2026-05-10',
    sourceLabel: 'Secretaría de Hacienda',
  };

  const evals = evaluateVehicleObligations(car, fixedNow);
  assert.equal(evals.soat.tone, 'green');
  assert.equal(evals.rtm.tone, 'yellow');
  assert.equal(evals.fines.tone, 'red');
  assert.equal(evals.taxes.tone, 'green');
  assert.equal(evals.maintenance.tone, 'green');
  assert.equal(evals.overall.tone, 'red');
  assert.equal(evals.overall.redCount, 1);
  assert.equal(evals.overall.yellowCount, 1);
  assert.equal(evals.overall.greenCount, 3);

  // Red deadline (Comparendo) must appear first, followed by yellow (RTM), then green (SOAT / oil)
  assert.equal(evals.upcomingDeadlines[0].category, 'Comparendo');
  assert.equal(evals.upcomingDeadlines[0].tone, 'red');
  assert.equal(evals.upcomingDeadlines[1].category, 'Tecnomecánica');
  assert.equal(evals.upcomingDeadlines[1].tone, 'yellow');

  // Garage badge count includes 1 red + 1 actionable yellow (RTM) = 2
  const garage = addVehicleToGarage(createEmptyVirtualGarage(), car).next;
  const counts = countGarageAttentionBadges(garage, fixedNow);
  assert.equal(counts.redTotal, 1);
  assert.equal(counts.yellowTotal, 1);
  assert.equal(counts.urgentTotal, 2);
});

test('multi-vehicle CRUD prevents duplicates, updates cleanly, deletes safely, and round-trips serialization', () => {
  let garage = createEmptyVirtualGarage();
  const car = createVehicleByPlate({ plate: 'KLO456', type: 'carro', city: 'bogota' });
  const moto = createVehicleByPlate({ plate: 'MTR89G', type: 'moto', city: 'bogota' });

  const add1 = addVehicleToGarage(garage, car);
  assert.equal(add1.duplicate, false);
  garage = add1.next;

  const dup = addVehicleToGarage(garage, createVehicleByPlate({ plate: 'klo-456', type: 'carro', city: 'bogota' }));
  assert.equal(dup.duplicate, true);
  assert.equal(garage.vehicles.length, 1);

  const add2 = addVehicleToGarage(garage, moto);
  assert.equal(add2.duplicate, false);
  garage = add2.next;
  assert.equal(garage.vehicles.length, 2);
  assert.equal(garage.activeVehicleId, moto.id);

  garage = updateGarageVehicle(garage, car.id, (v) => ({
    ...v,
    meta: { ...v.meta, color: 'Rojo Diamante' },
  }));

  const parsed = parseVirtualGarageState(JSON.parse(JSON.stringify(garage)));
  assert.equal(parsed.vehicles.length, 2);
  assert.equal(parsed.vehicles.find((v) => v.id === car.id)?.meta.color, 'Rojo Diamante');

  garage = removeGarageVehicle(garage, moto.id);
  assert.equal(garage.vehicles.length, 1);
  assert.equal(garage.activeVehicleId, car.id);
});

test('garage stores all 15 vehicle attributes, blocks plate collisions on update, and merges cloud + local without duplicates', async () => {
  const {
    appendVehicleLookupHistory,
    deduplicateGarageVehiclesByPlate,
    hasDuplicatePlateInGarage,
    mergeCloudAndLocalGarage,
  } = await import('./garageLogic');

  let garage = createEmptyVirtualGarage();
  const car = createVehicleByPlate({
    plate: 'ABC123',
    type: 'carro',
    city: 'bogota',
    brand: 'Mazda',
    model: 'CX-30',
    line: 'Grand Touring LX',
    year: '2025',
    color: 'Gris Polimetal',
    displacementCc: '2000',
    vehicleClassLabel: 'Camioneta / SUV',
    bodywork: 'SUV',
    fuelType: 'Híbrido',
    powertrain: 'hibrido',
    sideImageStoragePath: 'users/uid_1/vehicles/veh_1/side_render/side.webp',
    authorizedTechnicalInfo: {
      organismoTransito: 'SDM Bogotá',
      fechaMatricula: '2024-08-12',
      estadoVehiculo: 'ACTIVO',
      maskedVin: '3MVDM***9812',
      valorComercialFasecolda: 132000000,
      sourceProvider: 'placapi',
    },
    lookupHistory: [
      {
        id: 'hist_1',
        consultedAt: '2026-12-01T10:00:00.000Z',
        provider: 'placapi',
        summary: 'Consulta integral RUNT + SIMIT + Fasecolda',
        cached: false,
        sourcesCount: 6,
      },
    ],
  });
  const moto = createVehicleByPlate({
    plate: 'MTR89G',
    type: 'moto',
    city: 'medellin',
    brand: 'Yamaha',
    model: 'MT-03',
    line: 'ABS',
    year: '2024',
    color: 'Azul Racing',
    displacementCc: '321',
    vehicleClassLabel: 'Motocicleta',
    bodywork: 'Naked',
    fuelType: 'Gasolina',
  });

  garage = addVehicleToGarage(garage, car).next;
  garage = addVehicleToGarage(garage, moto).next;
  assert.equal(garage.vehicles.length, 2);
  assert.equal(hasDuplicatePlateInGarage(garage, 'abc-123'), true);
  assert.equal(hasDuplicatePlateInGarage(garage, 'abc-123', car.id), false);

  // Attempting to mutate moto's plate to car's existing plate MUST keep moto's original plate
  const attemptedCollision = updateGarageVehicle(garage, moto.id, (v) => ({
    ...v,
    plate: 'ABC123',
    meta: {
      ...v.meta,
      lookupHistory: appendVehicleLookupHistory(v.meta.lookupHistory, {
        consultedAt: '2026-12-10T12:00:00.000Z',
        provider: 'placapi',
        summary: 'Consulta moto',
        cached: true,
        sourcesCount: 4,
      }),
    },
  }));
  const updatedMoto = attemptedCollision.vehicles.find((v) => v.id === moto.id)!;
  assert.equal(updatedMoto.plate, 'MTR89G');
  assert.equal(updatedMoto.profile.vehicle.plate, 'MTR89G');
  assert.ok(updatedMoto.updatedAt);
  assert.equal(updatedMoto.meta.lookupHistory?.length, 1);

  // Deduplication keeps latest updatedAt per plate
  const olderCar = { ...car, id: 'veh_old', updatedAt: '2026-01-01T00:00:00.000Z', meta: { ...car.meta, color: 'Viejo' } };
  const newerCar = { ...car, id: 'veh_new', updatedAt: '2026-12-15T00:00:00.000Z', meta: { ...car.meta, color: 'Nuevo' } };
  const deduped = deduplicateGarageVehiclesByPlate([olderCar, newerCar, moto]);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].meta.color, 'Nuevo');

  // Cloud + Local merge: cloud wins on duplicate plate, non-duplicate local vehicle preserved
  const cloudGarage = addVehicleToGarage(createEmptyVirtualGarage(), newerCar).next;
  const localGarage = addVehicleToGarage(
    addVehicleToGarage(createEmptyVirtualGarage(), olderCar).next,
    moto
  ).next;
  const merged = mergeCloudAndLocalGarage(cloudGarage, localGarage);
  assert.equal(merged.vehicles.length, 2);
  assert.equal(merged.vehicles.find((v) => v.plate === 'ABC123')?.meta.color, 'Nuevo');
  assert.equal(merged.vehicles.find((v) => v.plate === 'MTR89G')?.profile.vehicle.brand, 'Yamaha');
  assert.equal(merged.activeVehicleId, newerCar.id);
});

