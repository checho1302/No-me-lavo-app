import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {
  VehicleImageValidationService,
  type AdvisoryGeminiVisionRunner,
} from './vehicleImageValidationService.ts';

async function createTransparentValidVehiclePng(): Promise<Buffer> {
  const width = 480;
  const height = 260;
  const rgba = Buffer.alloc(width * height * 4, 0);
  for (let y = 70; y < 195; y++) {
    for (let x = 85; x < 395; x++) {
      const idx = (y * width + x) * 4;
      rgba[idx] = 180;
      rgba[idx + 1] = 28;
      rgba[idx + 2] = 38;
      rgba[idx + 3] = 255;
    }
  }
  return sharp(rgba, { raw: { width, height, channels: 4 } }).png().toBuffer();
}

async function createOpaqueWhiteBgJpeg(): Promise<Buffer> {
  const width = 480;
  const height = 260;
  const rgb = Buffer.alloc(width * height * 3, 255);
  for (let y = 70; y < 195; y++) {
    for (let x = 85; x < 395; x++) {
      const idx = (y * width + x) * 3;
      rgb[idx] = 180;
      rgb[idx + 1] = 28;
      rgb[idx + 2] = 38;
    }
  }
  return sharp(rgb, { raw: { width, height, channels: 3 } }).jpeg().toBuffer();
}

const positiveAdvisoryRunner: AdvisoryGeminiVisionRunner = {
  async assess() {
    return {
      provider: 'gemini_vision_advisory',
      model: 'gemini-helium',
      isAdvisoryOnly: true,
      matchesVehicleType: true,
      matchesBrandModel: true,
      matchesGeneration: true,
      matchesColor: true,
      facingDirection: 'left',
      isCompleteUnclipped: true,
      isCleanIsolated: true,
      hasTextOrPeople: false,
      confidence: 0.94,
      reason: 'Silueta y color consistentes con el vehículo esperado.',
    };
  },
};

test('rejects Mazda CX-5 and Mazda 3 candidates when registered vehicle is Mazda CX-30 Grand Touring 2024 rojo', async () => {
  const svc = new VehicleImageValidationService();
  const validPng = await createTransparentValidVehiclePng();

  const expectedCx30 = {
    vehicleType: 'carro',
    vehicleClassLabel: 'Camioneta / SUV',
    brand: 'Mazda',
    line: 'CX-30 Grand Touring',
    year: '2024',
    generation: '1st Gen (DM)',
    version: 'Grand Touring',
    trimLevel: 'Grand Touring',
    bodywork: 'SUV',
    color: 'Rojo Alma',
    engineSpec: '2.0 Skyactiv-G',
  };

  const cx5Res = await svc.validateVehicleImage({
    expectedVehicle: expectedCx30,
    candidateMetadata: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-5',
      year: '2024',
      color: 'red',
    },
    imageBuffer: validPng,
    sourceProvider: 'carimages_api',
    advisoryVisionRunner: null,
  });
  assert.equal(cx5Res.approvedForDisplay, false);
  assert.equal(cx5Res.checks.lineMatch, 'fail');

  const mazda3Res = await svc.validateVehicleImage({
    expectedVehicle: expectedCx30,
    candidateMetadata: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'Mazda 3',
      year: '2024',
      color: 'red',
    },
    imageBuffer: validPng,
    sourceProvider: 'carimages_api',
    advisoryVisionRunner: null,
  });
  assert.equal(mazda3Res.approvedForDisplay, false);
  assert.equal(mazda3Res.checks.lineMatch, 'fail');
});

test('rejects Bajaj Pulsar NS 160 and RS 200 when registered vehicle is Bajaj Pulsar NS 200', async () => {
  const svc = new VehicleImageValidationService();
  const validPng = await createTransparentValidVehiclePng();

  const expectedNs200 = {
    vehicleType: 'moto',
    vehicleClassLabel: 'Motocicleta',
    brand: 'Bajaj',
    line: 'Pulsar NS 200',
    year: '2024',
    displacementCc: '200',
    color: 'Negro',
  };

  const ns160Res = await svc.validateVehicleImage({
    expectedVehicle: expectedNs200,
    candidateMetadata: {
      vehicleType: 'moto',
      brand: 'Bajaj',
      line: 'Pulsar NS 160',
      year: '2024',
      displacementCc: '160',
    },
    imageBuffer: validPng,
    sourceProvider: 'carimages_api',
    advisoryVisionRunner: null,
  });
  assert.equal(ns160Res.approvedForDisplay, false);
  assert.equal(ns160Res.checks.lineMatch, 'fail');

  const rs200Res = await svc.validateVehicleImage({
    expectedVehicle: expectedNs200,
    candidateMetadata: {
      vehicleType: 'moto',
      brand: 'Bajaj',
      line: 'Pulsar RS 200',
      year: '2024',
      displacementCc: '200',
    },
    imageBuffer: validPng,
    sourceProvider: 'carimages_api',
    advisoryVisionRunner: null,
  });
  assert.equal(rs200Res.approvedForDisplay, false);
  assert.equal(rs200Res.checks.lineMatch, 'fail');
});

test('rejects non-transparent JPEG / visible white background even when metadata matches', async () => {
  const svc = new VehicleImageValidationService();
  const whiteJpeg = await createOpaqueWhiteBgJpeg();

  const res = await svc.validateVehicleImage({
    expectedVehicle: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      color: 'Rojo',
    },
    candidateMetadata: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      color: 'red',
    },
    imageBuffer: whiteJpeg,
    sourceProvider: 'authorized_catalog',
    advisoryVisionRunner: null,
  });
  assert.equal(res.approvedForDisplay, false);
  assert.equal(res.checks.realTransparency, 'fail');
  assert.equal(res.checks.cleanBackground, 'fail');
});

test('treats Gemini Vision strictly as advisory and requires user confirmation when exact trim/version is not proven by metadata', async () => {
  const svc = new VehicleImageValidationService();
  const validPng = await createTransparentValidVehiclePng();

  const res = await svc.validateVehicleImage({
    expectedVehicle: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30 Grand Touring',
      year: '2024',
      generation: '1st Gen (DM)',
      version: 'Grand Touring',
      trimLevel: 'Grand Touring',
      color: 'Rojo',
    },
    candidateMetadata: {
      // CarImages API returns make/model/year/color without guaranteeing Grand Touring trim
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      color: 'red',
    },
    imageBuffer: validPng,
    sourceProvider: 'carimages_api',
    advisoryVisionRunner: positiveAdvisoryRunner,
  });

  assert.equal(res.approvedForDisplay, true);
  assert.equal(res.aiValidationIsAdvisory, true);
  // Even though advisory AI returned confidence 0.94, exact trim is unverified -> MUST require user confirmation
  assert.equal(res.definitiveExactMatch, false);
  assert.equal(res.requiresUserConfirmation, true);
  assert.equal(res.recommendedVerificationStatus, 'representative_unverified');
  assert.ok(res.confirmationReason);
});

test('marks Gemini representative fallback as requiring user confirmation even when transparent and visually clean', async () => {
  const svc = new VehicleImageValidationService();
  const validPng = await createTransparentValidVehiclePng();

  const res = await svc.validateVehicleImage({
    expectedVehicle: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      color: 'Rojo',
    },
    candidateMetadata: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      color: 'Rojo',
    },
    imageBuffer: validPng,
    sourceProvider: 'gemini_representative',
    advisoryVisionRunner: positiveAdvisoryRunner,
  });

  assert.equal(res.approvedForDisplay, true);
  assert.equal(res.definitiveExactMatch, false);
  assert.equal(res.requiresUserConfirmation, true);
  assert.equal(res.recommendedVerificationStatus, 'representative_unverified');
});

test('approves exact verified transparent official image with definitiveExactMatch true when all attributes match', async () => {
  const svc = new VehicleImageValidationService();
  const validPng = await createTransparentValidVehiclePng();

  const res = await svc.validateVehicleImage({
    expectedVehicle: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      generation: '1st Gen (DM)',
      version: 'Grand Touring',
      trimLevel: 'Grand Touring',
      color: 'Rojo',
    },
    candidateMetadata: {
      vehicleType: 'carro',
      brand: 'Mazda',
      line: 'CX-30',
      year: '2024',
      generation: '1st Gen (DM)',
      version: 'Grand Touring',
      trimLevel: 'Grand Touring',
      color: 'red',
    },
    imageBuffer: validPng,
    sourceProvider: 'manufacturer_official',
    advisoryVisionRunner: positiveAdvisoryRunner,
  });

  assert.equal(res.approvedForDisplay, true);
  assert.equal(res.definitiveExactMatch, true);
  assert.equal(res.requiresUserConfirmation, false);
  assert.equal(res.recommendedVerificationStatus, 'verified');
});
