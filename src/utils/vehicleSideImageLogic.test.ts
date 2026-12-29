import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildVehicleVisualRenderKey,
  classifyVehicleBodyArchetype,
  extractTransparentStudioCutoutWithShadow,
  extractVehicleVersionHint,
  extractVehicleVisualSpecFromGarage,
  extractVehicleVisualSpecFromPlacApi,
  isSavedSideRenderCurrent,
  recolorStudioVehiclePixels,
  resolveVehiclePaintTarget,
  resolveVehicleStudioPlan,
  type VehicleVisualSpec,
} from './vehicleSideImageLogic.ts';
import { createVehicleByPlate } from './garageLogic.ts';
import type { PlacApiFullBundle } from './placapiFullTypes.ts';

function makeSpec(partial: Partial<VehicleVisualSpec>): VehicleVisualSpec {
  return {
    vehicleType: 'carro',
    brand: '',
    line: '',
    model: '',
    year: '',
    color: '',
    bodywork: '',
    version: '',
    vehicleClassLabel: '',
    displacementCc: '',
    ...partial,
  };
}

test('classifies all 8 Colombian car and motorcycle body archetypes accurately', () => {
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'carro', brand: 'MAZDA', line: 'CX-30', bodywork: 'WAGON' })
    ),
    'suv'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'carro', brand: 'TOYOTA', line: 'HILUX', bodywork: 'DOBLE CABINA' })
    ),
    'pickup'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'carro', brand: 'KIA', line: 'PICANTO', bodywork: 'HATCHBACK' })
    ),
    'hatchback'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'carro', brand: 'MAZDA', line: 'MAZDA 3', bodywork: 'SEDAN' })
    ),
    'sedan'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'moto', brand: 'YAMAHA', line: 'NMAX 155', bodywork: 'SCOOTER' })
    ),
    'moto_scooter'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'moto', brand: 'BMW', line: 'R 1250 GS ADVENTURE' })
    ),
    'moto_adventure'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'moto', brand: 'YAMAHA', line: 'YZF-R3', bodywork: 'DEPORTIVA' })
    ),
    'moto_sport'
  );
  assert.equal(
    classifyVehicleBodyArchetype(
      makeSpec({ vehicleType: 'moto', brand: 'BAJAJ', line: 'PULSAR NS 200' })
    ),
    'moto_naked'
  );
});

test('resolves Colombian RUNT and PlacApi paint color names including dual-tone shades', () => {
  assert.equal(resolveVehiclePaintTarget('BLANCO PERLADO').mode, 'white');
  assert.equal(resolveVehiclePaintTarget('NEGRO NEBULOSA').mode, 'black');
  assert.equal(resolveVehiclePaintTarget('GRIS MAQUINA').mode, 'gray');
  assert.equal(resolveVehiclePaintTarget('PLATA METALICO').mode, 'silver');
  assert.equal(resolveVehiclePaintTarget('ROJO ALMA / NEGRO').colorKey, 'rojo');
  assert.equal(resolveVehiclePaintTarget('VINOTINTO METALICO').colorKey, 'vinotinto');
  assert.equal(resolveVehiclePaintTarget('AZUL MARINO OSCURO').colorKey, 'azul_marino');
  assert.equal(resolveVehiclePaintTarget('AZUL CELESTE').colorKey, 'azul_celeste');
  assert.equal(resolveVehiclePaintTarget('VERDE MILITAR').colorKey, 'verde_oliva');
  assert.equal(resolveVehiclePaintTarget('AMARILLO TAXI').colorKey, 'amarillo');
  assert.equal(resolveVehiclePaintTarget('').mode, 'silver');
});

test('extracts PlacApi visual spec including brand, line, year, color, bodywork, and Fasecolda version', () => {
  const bundle = {
    consultedAt: '2026-12-15T12:00:00.000Z',
    plate: 'KLM456',
    vehicle: {
      plate: 'KLM456',
      marca: 'MAZDA',
      linea: 'CX-30',
      modelo: '2024',
      color: 'ROJO ALMA CRISTAL',
      claseVehiculo: 'CAMIONETA',
      tipoVehiculoDetectado: 'carro',
      tipoServicio: 'PARTICULAR',
      carroceria: 'WAGON',
      cilindraje: 2000,
      combustible: 'GASOLINA',
    },
    fasecolda: {
      codigo: '05606024',
      valorComercial: 118000000,
      referencia: 'CX-30 GRAND TOURING LX 2.0',
      origen: 'JAPON',
      vigencia: '2026',
      fichaTecnica: [],
    },
  } as unknown as PlacApiFullBundle;

  const spec = extractVehicleVisualSpecFromPlacApi(bundle);
  assert.equal(spec.vehicleType, 'carro');
  assert.equal(spec.brand, 'MAZDA');
  assert.equal(spec.line, 'CX-30');
  assert.equal(spec.year, '2024');
  assert.equal(spec.color, 'ROJO ALMA CRISTAL');
  assert.equal(spec.bodywork, 'WAGON');
  assert.equal(spec.version, 'GRAND TOURING LX 2.0');

  const plan = resolveVehicleStudioPlan(spec);
  assert.equal(plan.archetype, 'suv');
  assert.equal(plan.facingDirection, 'left');
  assert.equal(plan.assetPath, '/assets/vehicles/suv.jpg');
  assert.equal(plan.paint.colorKey, 'rojo');
});

test('extractVehicleVersionHint extracts trims from line strings when Fasecolda is absent', () => {
  assert.equal(
    extractVehicleVersionHint({ line: 'ONIX TURBO RS' }),
    'TURBO'
  );
  assert.equal(
    extractVehicleVersionHint({ line: 'COROLLA CROSS', fasecoldaReferencia: 'COROLLA CROSS SEG HYBRID' }),
    'SEG HYBRID'
  );
});

test('recolorStudioVehiclePixels selectively recolors cobalt bodywork while keeping tires, rims, and taillights untouched', () => {
  // 4-pixel test strip: [cobalt bodywork, black tire, silver alloy rim, red taillight]
  const basePixels = new Uint8ClampedArray([
    0, 119, 255, 255, // cobalt blue paint
    22, 22, 24, 255, // matte black tire
    195, 198, 202, 255, // silver alloy rim
    210, 28, 28, 255, // red taillight
  ]);

  // 1. Crimson red transfer
  const redBuf = new Uint8ClampedArray(basePixels);
  const redRes = recolorStudioVehiclePixels(redBuf, 4, 1, resolveVehiclePaintTarget('ROJO ALMA'));
  assert.equal(redRes.recoloredPixels, 1);
  assert.ok(redBuf[0] > 170 && redBuf[0] > redBuf[2] + 80, 'Cobalt paint shifts cleanly to crimson red');
  // Tire, rim, taillight unchanged
  assert.deepEqual(Array.from(redBuf.slice(4, 16)), Array.from(basePixels.slice(4, 16)));

  // 2. Pearlescent white transfer
  const whiteBuf = new Uint8ClampedArray(basePixels);
  recolorStudioVehiclePixels(whiteBuf, 4, 1, resolveVehiclePaintTarget('BLANCO PERLADO'));
  assert.ok(whiteBuf[0] > 200 && whiteBuf[1] > 200 && whiteBuf[2] > 200, 'Cobalt paint shifts to bright white');
  assert.deepEqual(Array.from(whiteBuf.slice(4, 16)), Array.from(basePixels.slice(4, 16)));

  // 3. Obsidian black transfer
  const blackBuf = new Uint8ClampedArray(basePixels);
  recolorStudioVehiclePixels(blackBuf, 4, 1, resolveVehiclePaintTarget('NEGRO NEBULOSA'));
  assert.ok(blackBuf[0] < 75 && blackBuf[1] < 75 && blackBuf[2] < 85, 'Cobalt paint shifts to glossy obsidian black');
  assert.deepEqual(Array.from(blackBuf.slice(4, 16)), Array.from(basePixels.slice(4, 16)));
});

test('extractTransparentStudioCutoutWithShadow strips white studio backdrop and preserves soft bottom contact shadow', () => {
  const w = 12;
  const h = 12;
  const rgba = new Uint8ClampedArray(w * h * 4);

  // Fill with pure white #FFFFFF studio background
  for (let i = 0; i < w * h; i++) {
    rgba[i * 4] = 255;
    rgba[i * 4 + 1] = 255;
    rgba[i * 4 + 2] = 255;
    rgba[i * 4 + 3] = 255;
  }

  // Opaque blue vehicle body in center rows (y = 3..7, x = 3..8)
  for (let y = 3; y <= 7; y++) {
    for (let x = 3; x <= 8; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 0;
      rgba[idx + 1] = 119;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = 255;
    }
  }

  // Soft neutral contact shadow under tires in bottom band (y = 9..10, x = 3..8)
  for (let y = 9; y <= 10; y++) {
    for (let x = 3; x <= 8; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 190;
      rgba[idx + 1] = 190;
      rgba[idx + 2] = 190;
      rgba[idx + 3] = 255;
    }
  }

  const res = extractTransparentStudioCutoutWithShadow(rgba, w, h);
  assert.equal(res.hasTransparency, true);
  assert.ok(res.transparentPixels > 40);
  assert.ok(res.shadowPixels >= 6);

  // Outer white corner must be 100% transparent
  assert.equal(rgba[3], 0);
  // Center vehicle body pixel must remain 100% opaque blue
  const bodyIdx = (5 * w + 5) * 4;
  assert.equal(rgba[bodyIdx + 3], 255);
  assert.equal(rgba[bodyIdx + 2], 255);
  // Bottom shadow pixel must be semi-transparent dark shadow
  const shadowIdx = (9 * w + 5) * 4;
  assert.ok(rgba[shadowIdx + 3] > 20 && rgba[shadowIdx + 3] < 165);
  assert.ok(rgba[shadowIdx] < 40);
});

test('renderKey is deterministic and isSavedSideRenderCurrent prevents unnecessary regeneration', () => {
  const veh = createVehicleByPlate({
    plate: 'ABC123',
    type: 'carro',
    brand: 'MAZDA',
    model: 'CX-30',
    line: 'CX-30',
    year: '2024',
    color: 'Rojo Alma',
    bodywork: 'SUV',
    city: 'bogota',
  });
  assert.ok(veh);

  const spec = extractVehicleVisualSpecFromGarage(veh);
  const key1 = buildVehicleVisualRenderKey(spec);
  const key2 = buildVehicleVisualRenderKey(spec);
  assert.equal(key1, key2);

  const savedPath = `users/uid_123/vehicles/${veh.id}/side-renders/${key1}.webp`;
  assert.equal(isSavedSideRenderCurrent(savedPath, key1), true);

  // Changing color produces a different renderKey so PlacApi updates refresh once
  const blueKey = buildVehicleVisualRenderKey({ ...spec, color: 'Azul Profundo' });
  assert.notEqual(blueKey, key1);
  assert.equal(isSavedSideRenderCurrent(savedPath, blueKey), false);
});

test('VEHICLE_IMAGE_PRIORITY_ORDER matches exact 5-tier waterfall and distinguishes representative vs real photos', async () => {
  const {
    VEHICLE_IMAGE_PRIORITY_ORDER,
    describeVehicleImageSource,
    isUserProvidedVehiclePhoto,
  } = await import('./vehicleSideImageLogic.ts');

  assert.deepEqual(VEHICLE_IMAGE_PRIORITY_ORDER, [
    'user_photo',
    'manufacturer_official',
    'authorized_catalog',
    'gemini_representative',
    'generic_silhouette',
  ]);

  const t1 = describeVehicleImageSource('user_photo');
  assert.equal(t1.priorityTier, 1);
  assert.equal(t1.isRepresentative, false);

  const t2 = describeVehicleImageSource('manufacturer_official');
  assert.equal(t2.priorityTier, 2);
  assert.equal(t2.isRepresentative, false);

  const t3 = describeVehicleImageSource('authorized_catalog');
  assert.equal(t3.priorityTier, 3);
  assert.equal(t3.isRepresentative, true);

  const t4 = describeVehicleImageSource('gemini_representative');
  assert.equal(t4.priorityTier, 4);
  assert.equal(t4.isRepresentative, true);
  assert.match(t4.notice, /No es una fotografía real/i);

  const t5 = describeVehicleImageSource('generic_silhouette');
  assert.equal(t5.priorityTier, 5);
  assert.equal(t5.isRepresentative, true);

  assert.equal(isUserProvidedVehiclePhoto('user_photo', null), true);
  assert.equal(
    isUserProvidedVehiclePhoto('generic_silhouette', 'users/u1/vehicles/v1/photos/real.webp'),
    true
  );
  assert.equal(
    isUserProvidedVehiclePhoto('gemini_representative', 'users/u1/vehicles/v1/side-renders/abc.webp'),
    false
  );
});

test('buildVehicleImageGenerationPrompt builds exact catalog prompt using exclusively available data without inventing unknown fields', async () => {
  const {
    buildVehicleImageGenerationPrompt,
    hasSufficientSpecsForGemini,
    inferVehicleGeneration,
  } = await import('./vehicleSideImageLogic.ts');

  const fullPrompt = buildVehicleImageGenerationPrompt(
    makeSpec({
      vehicleType: 'carro',
      year: '2024',
      brand: 'Mazda',
      model: 'CX-30',
      version: 'Grand Touring LX',
      color: 'Rojo Alma',
    })
  );
  assert.equal(
    fullPrompt,
    'Create a highly accurate photorealistic automotive catalog image of a 2024 Mazda CX-30 Grand Touring LX 1st Gen (DM) in Rojo Alma. Exact manufacturer body design, realistic proportions, accurate headlights, wheels, mirrors and original components. Perfect full side profile facing left. Entire vehicle visible. Isolated vehicle with a completely transparent background and real alpha channel. No scenery, no floor, no people, no text, no watermark. Professional automotive product photography.'
  );

  // Missing version and color: omits cleanly without fabricating trim or color
  const minimalPrompt = buildVehicleImageGenerationPrompt(
    makeSpec({
      vehicleType: 'moto',
      year: '2023',
      brand: 'Yamaha',
      model: 'NMAX 155',
    })
  );
  assert.equal(
    minimalPrompt,
    'Create a highly accurate photorealistic automotive catalog image of a 2023 Yamaha NMAX 155 2nd Gen. Exact manufacturer body design, realistic proportions, accurate headlights, wheels, mirrors and original components. Perfect full side profile facing left. Entire vehicle visible. Isolated vehicle with a completely transparent background and real alpha channel. No scenery, no floor, no people, no text, no watermark. Professional automotive product photography.'
  );

  // Unknown brand/model never invents a generation
  assert.equal(
    inferVehicleGeneration({ brand: 'AKT', model: 'CR4 125', year: '2025' }),
    ''
  );
  const unknownGenPrompt = buildVehicleImageGenerationPrompt(
    makeSpec({
      vehicleType: 'moto',
      year: '2025',
      brand: 'AKT',
      model: 'CR4 125',
      color: 'Negro',
    })
  );
  assert.ok(unknownGenPrompt.includes('of a 2025 AKT CR4 125 in Negro.'));
  assert.ok(!unknownGenPrompt.includes('Gen'));

  // Deduplicates brand inside model ("Mazda" + "Mazda 3" -> "Mazda 3")
  const dedupPrompt = buildVehicleImageGenerationPrompt(
    makeSpec({
      vehicleType: 'carro',
      year: '2022',
      brand: 'Mazda',
      model: 'Mazda 3',
      color: 'Gris Máquina',
    })
  );
  assert.ok(dedupPrompt.includes('of a 2022 Mazda 3 4th Gen (BP) in Gris Máquina.'));
  assert.ok(!dedupPrompt.includes('Mazda Mazda'));

  // Insufficient specs guard prevents hallucinating vehicles when brand or model is missing
  assert.equal(hasSufficientSpecsForGemini(makeSpec({ vehicleType: 'carro' })), false);
  assert.equal(hasSufficientSpecsForGemini(makeSpec({ vehicleType: 'carro', brand: 'Mazda' })), false);
  assert.equal(
    hasSufficientSpecsForGemini(makeSpec({ vehicleType: 'carro', brand: 'Mazda', model: 'CX-30' })),
    true
  );
});

test('strictly isolates Yamaha MT-03 2025 Negro from Yamaha MT-07 2025 Negro and covers cars, pickups, SUVs, and EVs', async () => {
  const { buildVehicleImageGenerationPrompt, inferVehiclePowertrain } = await import(
    './vehicleSideImageLogic.ts'
  );

  const mt03 = makeSpec({
    vehicleType: 'moto',
    brand: 'Yamaha',
    model: 'MT-03',
    line: 'MT-03',
    year: '2025',
    color: 'Negro',
    bodywork: 'Naked',
  });
  const mt07 = makeSpec({
    vehicleType: 'moto',
    brand: 'Yamaha',
    model: 'MT-07',
    line: 'MT-07',
    year: '2025',
    color: 'Negro',
    bodywork: 'Naked',
  });

  const mt03Key = buildVehicleVisualRenderKey(mt03);
  const mt07Key = buildVehicleVisualRenderKey(mt07);
  assert.notEqual(mt03Key, mt07Key, 'MT-03 and MT-07 must NEVER share a renderKey');
  assert.ok(mt03Key.includes('mt_03'));
  assert.ok(mt07Key.includes('mt_07'));

  const mt03Prompt = buildVehicleImageGenerationPrompt(mt03);
  const mt07Prompt = buildVehicleImageGenerationPrompt(mt07);
  assert.ok(mt03Prompt.includes('2025 Yamaha MT-03 2nd Gen in Negro.'));
  assert.ok(!mt03Prompt.includes('MT-07'));
  assert.ok(mt07Prompt.includes('2025 Yamaha MT-07 3rd Gen in Negro.'));
  assert.ok(!mt07Prompt.includes('MT-03'));

  // Pickups, SUVs, and Electric Vehicles
  const hilux = makeSpec({
    vehicleType: 'carro',
    brand: 'Toyota',
    model: 'Hilux',
    line: 'Hilux',
    year: '2025',
    color: 'Blanco Perlado',
    bodywork: 'Doble Cabina',
  });
  const bydYuan = makeSpec({
    vehicleType: 'carro',
    brand: 'BYD',
    model: 'Yuan Plus',
    line: 'Yuan Plus EV',
    year: '2025',
    color: 'Azul',
    bodywork: 'SUV',
    powertrain: inferVehiclePowertrain({ fuelType: 'Eléctrico', model: 'Yuan Plus' }),
  });
  const tesla3 = makeSpec({
    vehicleType: 'carro',
    brand: 'Tesla',
    model: 'Model 3',
    line: 'Model 3',
    year: '2025',
    color: 'Negro',
    bodywork: 'Sedán',
    powertrain: inferVehiclePowertrain({ fuelType: 'Eléctrico', model: 'Model 3' }),
  });
  const kwidEv = makeSpec({
    vehicleType: 'carro',
    brand: 'Renault',
    model: 'Kwid E-Tech',
    line: 'Kwid E-Tech',
    year: '2024',
    color: 'Blanco',
    bodywork: 'Hatchback',
    powertrain: inferVehiclePowertrain({ fuelType: 'Eléctrico', model: 'Kwid E-Tech' }),
  });

  assert.equal(classifyVehicleBodyArchetype(hilux), 'pickup');
  assert.equal(classifyVehicleBodyArchetype(bydYuan), 'suv');
  assert.equal(classifyVehicleBodyArchetype(tesla3), 'sedan');
  assert.equal(classifyVehicleBodyArchetype(kwidEv), 'hatchback');

  assert.equal(bydYuan.powertrain, 'electrico');
  assert.equal(tesla3.powertrain, 'electrico');
  assert.equal(kwidEv.powertrain, 'electrico');

  const keys = new Set([
    mt03Key,
    mt07Key,
    buildVehicleVisualRenderKey(hilux),
    buildVehicleVisualRenderKey(bydYuan),
    buildVehicleVisualRenderKey(tesla3),
    buildVehicleVisualRenderKey(kwidEv),
  ]);
  assert.equal(keys.size, 6, 'Every distinct car, moto, pickup, SUV, and EV must have a unique renderKey');
  assert.ok(buildVehicleVisualRenderKey(bydYuan).endsWith('_ev'));
  assert.ok(buildVehicleImageGenerationPrompt(tesla3).includes('Highland Refresh'));
});


