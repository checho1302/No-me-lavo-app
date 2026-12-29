import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  TroppiLegalIntelligenceService,
  detectCityFromQuery,
  extractReferenceYearOrDate,
} from './troppiLegalIntelligenceService.ts';
import {
  LegalKnowledgeUpdater,
  assertAllowedOfficialLegalUrl,
  type OfficialMonitoredSource,
} from './legalKnowledgeUpdater.ts';
import { OFFICIAL_COLOMBIAN_LEGAL_DOMAINS } from '../src/utils/troppiLegalTypes.ts';

process.env.TROPPI_DISABLE_LIVE_LLM = '1';

const service = new TroppiLegalIntelligenceService();

test('Centralized KB indexes 100% of Ley 769 de 2002 (all 170 numeric articles + additions) from official .gov.co sources', () => {
  const status = service.getKnowledgeBaseStatus();
  assert.equal(status.ley769Complete, true, 'Ley 769 de 2002 must have 0 missing articles 1..170');
  assert.equal(status.ley769MissingNumericCount, 0);
  assert.ok(status.ley769ArticleCount >= 170, `Expected >=170 Ley 769 articles, got ${status.ley769ArticleCount}`);
  assert.ok(status.totalIndexedRecords >= 480, `Expected >=480 total indexed legal records, got ${status.totalIndexedRecords}`);
  assert.ok(status.citiesSupported.includes('Bogotá'));
  assert.ok(status.citiesSupported.includes('Medellín'));
  assert.ok(status.citiesSupported.includes('Cali'));
  assert.ok(status.citiesSupported.includes('Barranquilla'));
  assert.ok(status.citiesSupported.includes('Cartagena'));
  assert.ok(status.citiesSupported.includes('Bucaramanga'));
  assert.ok(status.citiesSupported.includes('Pereira'));
  assert.ok(status.citiesSupported.includes('Manizales'));
  assert.ok(status.citiesSupported.includes('Ibagué'));
  assert.ok(status.citiesSupported.includes('Villavicencio'));

  // Spot-check critical articles across all 5 pages of Ley 769 de 2002 (including former boundary articles 85, 125, 161, 170)
  for (const artNum of ['1', '17', '42', '50', '52', '85', '94', '106', '125', '127', '131', '135', '136', '143', '152', '159', '161', '170']) {
    const rec = service.findExactArticle('769', artNum);
    assert.ok(rec, `Ley 769 de 2002 Artículo ${artNum} must exist intact`);
    assert.ok(rec.fullText.length >= 40, `Artículo ${artNum} must retain full context`);
    const urlObj = new URL(rec.officialSourceUrl);
    const allowed = OFFICIAL_COLOMBIAN_LEGAL_DOMAINS.some(
      (d) => urlObj.hostname === d || urlObj.hostname.endsWith(`.${d}`)
    );
    assert.equal(allowed, true, `Source URL must be an official .gov.co domain: ${rec.officialSourceUrl}`);
  }
});

test('Accurate legal responses across core Colombian traffic law scenarios with structured 9-part citations', async () => {
  const scenarios: Array<{
    name: string;
    question: string;
    mustMatchCitation: RegExp;
    mustContainReply: RegExp;
  }> = [
    {
      name: 'Multas y códigos de infracción (Art. 131)',
      question: '¿Qué dice el artículo 131 de la Ley 769 sobre las multas e infracciones?',
      mustMatchCitation: /769.*131|131/,
      mustContainReply: /131/,
    },
    {
      name: 'Descuentos del 50% y 25% con curso pedagógico (Art. 136)',
      question: '¿Cuáles son los plazos de descuento del 50% y 25% con curso pedagógico para un comparendo según el artículo 136?',
      mustMatchCitation: /769|136|019/,
      mustContainReply: /136|curso|descuento/i,
    },
    {
      name: 'Fotomultas y no solidaridad automática (Ley 1843 + Sentencia C-038/2020)',
      question: '¿El propietario del carro responde automáticamente por una fotomulta si no iba manejando? Sentencia C-038 de 2020',
      mustMatchCitation: /C-038|1843/i,
      mustContainReply: /C-038|propietario|inexequible|solidar/i,
    },
    {
      name: 'Prescripción (3 años) y caducidad (1 año)',
      question: '¿Cuándo prescribe una multa de tránsito y cuál es la diferencia con la caducidad del comparendo?',
      mustMatchCitation: /159|161|Consejo de Estado/i,
      mustContainReply: /prescrip|caduc|3 a[ñn]os|1 a[ñn]o/i,
    },
    {
      name: 'Inmovilización, grúas y 60 minutos para subsanar (Art. 125)',
      question: '¿Cuántos minutos tengo para subsanar una infracción antes de que la grúa inmovilice mi vehículo según el artículo 125?',
      mustMatchCitation: /125|C-530/i,
      mustContainReply: /125|60|sesenta|subsan/i,
    },
    {
      name: 'Choques simples / solo daños materiales (Art. 143 / Ley 2161 / Ley 2251)',
      question: '¿Qué debo hacer en un choque simple de solo latas o daños materiales según la Ley 2251 y el artículo 143?',
      mustMatchCitation: /143|2251|2161/i,
      mustContainReply: /da[ñn]os materiales|retir|143|2251|2161/i,
    },
    {
      name: 'Primera revisión técnico-mecánica (5 años carros / 2 años motos)',
      question: '¿Cuándo debo hacer la primera revisión técnico-mecánica de un carro nuevo o moto nueva según la Ley 2294?',
      mustMatchCitation: /2294|52|019/i,
      mustContainReply: /5 a[ñn]os|quinto|2 a[ñn]os|t[eé]cnico/i,
    },
    {
      name: 'Alcoholemia y guía técnica INMLCF (Art. 152 + Res. 1844)',
      question: '¿Cuáles son las garantías, calibración del alcohosensor y sanciones por renuencia en la prueba de alcoholemia?',
      mustMatchCitation: /1844|152|1696|C-633/i,
      mustContainReply: /alcoholemia|calibraci[oó]n|renuencia|1844|152/i,
    },
    {
      name: 'Uso obligatorio del casco protector (Resolución 23385 de 2020)',
      question: '¿Cuáles son las 3 condiciones obligatorias para usar el casco en moto según la Resolución 23385?',
      mustMatchCitation: /23385|94/i,
      mustContainReply: /23385|casco|abatible|mand[ií]bula/i,
    },
    {
      name: 'Límites de velocidad urbana y escolar (Ley 2251 / Art. 106)',
      question: '¿Cuál es el límite máximo de velocidad en vías urbanas y zonas escolares según el artículo 106 y la Ley 2251?',
      mustMatchCitation: /106|2251/i,
      mustContainReply: /50|30|velocidad/i,
    },
    {
      name: 'Licencias de conducción y categorías A1/A2/B1/C1',
      question: '¿Qué categoría de licencia necesito para conducir una moto de más de 125 cc y si sirve mostrar el RUNT virtual?',
      mustMatchCitation: /20223040045295|17|22/i,
      mustContainReply: /A2|RUNT|licencia/i,
    },
    {
      name: 'Manual de Señalización Vial 2024',
      question: '¿Cuál es la prelación de las señales de tránsito reglamentarias, preventivas y semáforos en el Manual de Señalización Vial?',
      mustMatchCitation: /20243040045005|111/i,
      mustContainReply: /prelaci[oó]n|reglamentaria|se[ñn]al/i,
    },
    {
      name: 'Vehículos eléctricos livianos / patinetas (Ley 2486 de 2025 / Ley 1964)',
      question: '¿Qué regula la Ley 2486 de 2025 sobre vehículos eléctricos livianos de movilidad personal y patinetas?',
      mustMatchCitation: /2486|1964/i,
      mustContainReply: /2486|el[eé]ctric|movilidad personal/i,
    },
    {
      name: 'Derechos de ciclistas (Ley 1811 de 2016)',
      question: '¿Qué derechos y normas establece la Ley 1811 de 2016 para los ciclistas en Colombia?',
      mustMatchCitation: /1811|94/i,
      mustContainReply: /1811|ciclista|bicicleta/i,
    },
  ];

  for (const s of scenarios) {
    const res = await service.answerLegalQuestion({ question: s.question, preferGemini: false });
    assert.equal(res.sufficientVerifiedInfo, true, `${s.name}: should have sufficient verified info`);
    assert.equal(res.zeroPaidApiCallsMade, true, `${s.name}: must never trigger paid API calls`);
    assert.ok(res.citations.length >= 1, `${s.name}: must include official citations`);
    const citationBlob = res.citations.map((c) => `${c.normCitation} ${c.articleNumber}`).join(' | ');
    assert.match(citationBlob, s.mustMatchCitation, `${s.name}: unexpected citations: ${citationBlob}`);
    assert.match(res.formattedReply, s.mustContainReply, `${s.name}: reply missing expected legal content`);
    assert.match(res.formattedReply, /1\. Respuesta directa/);
    assert.match(res.formattedReply, /8\. Fuentes oficiales verificadas/);
    assert.match(res.formattedReply, /\.gov\.co/);
    assert.match(res.formattedReply, /fines informativos/);
  }
});

test('Strict territorial isolation: Medellín query cites Medellín and NEVER Bogotá; missing city triggers cityClarificationNeeded', async () => {
  // 1) Explicit Medellín Pico y Placa query
  const medRes = await service.answerLegalQuestion({
    question: '¿Cómo funciona el Pico y Placa para carros y motos en Medellín?',
    preferGemini: false,
  });
  assert.equal(medRes.jurisdictionApplied, 'Medellín');
  assert.equal(medRes.cityClarificationNeeded, false);
  assert.equal(medRes.sufficientVerifiedInfo, true);
  assert.equal(
    medRes.citations.some((c) => c.jurisdictionCity === 'Bogotá'),
    false,
    'Bogotá rules must NEVER leak into Medellín queries'
  );
  assert.equal(
    medRes.citations.some((c) => c.jurisdictionCity === 'Medellín'),
    true,
    'Medellín local mobility rule must be cited'
  );
  assert.match(medRes.formattedReply, /Medellín|primer dígito/i);

  // 2) Territorial question WITHOUT city anywhere (neither query nor vehicle)
  const unknownCityRes = await service.answerLegalQuestion({
    question: '¿Cómo funciona el Pico y Placa hoy para mi carro?',
    vehicleContext: null,
    preferGemini: false,
  });
  assert.equal(unknownCityRes.cityClarificationNeeded, true);
  assert.equal(
    unknownCityRes.citations.some((c) => c.jurisdictionCity === 'Bogotá'),
    false,
    'Must NOT default to Bogotá rules when user city is unknown'
  );
  assert.match(unknownCityRes.formattedReply, /en qué ciudad/i);

  // 3) Helper sanity check
  assert.equal(detectCityFromQuery('Tengo pico y placa en Cali?').city, 'Cali');
  assert.equal(detectCityFromQuery('¿Puedo circular hoy?', 'Bucaramanga').city, 'Bucaramanga');
});

test('Historical-date validity: detects reference year and surfaces historical version context', async () => {
  const parsed = extractReferenceYearOrDate('¿Cuál era el plazo de primera revisión técnico-mecánica en 2018?');
  assert.equal(parsed.year, 2018);

  const histRes = await service.answerLegalQuestion({
    question: '¿Cuál era el plazo de primera revisión técnico-mecánica para carros nuevos en 2018 según la Ley 2294 o Decreto 019?',
    preferGemini: false,
  });
  assert.equal(histRes.sufficientVerifiedInfo, true);
  assert.ok(histRes.structured.historicalValidityNote, 'Must include historicalValidityNote');
  assert.match(histRes.structured.historicalValidityNote!, /2018|6 años|2023/i);
});

test('Vehicle context personalization uses ONLY stored vehicle snapshot with zero paid external API calls', async () => {
  const res = await service.answerLegalQuestion({
    question: '¿Qué sanción legal tengo si circulo sin SOAT vigente?',
    vehicleContext: {
      vehicleId: 'veh_moto_01',
      vehicleType: 'moto',
      plate: 'XYZ45E',
      brand: 'Yamaha',
      line: 'MT-03',
      modelYear: 2023,
      displacementCc: 321,
      city: 'Medellín',
      soatStatus: 'expired',
      soatExpiryDate: '2026-01-15',
      finesCount: 1,
      finesTotalCop: 650000,
    },
    preferGemini: false,
  });

  assert.equal(res.zeroPaidApiCallsMade, true);
  assert.equal(res.sufficientVerifiedInfo, true);
  assert.ok(res.structured.vehiclePersonalizedNote);
  assert.match(res.structured.vehiclePersonalizedNote!, /XYZ45E/);
  assert.match(res.structured.vehiclePersonalizedNote!, /SOAT VENCIDO|D\.02/i);
});

test('Zero hallucination gate refuses to fabricate articles for unrelated or nonsensical queries', async () => {
  const res = await service.answerLegalQuestion({
    question: 'xyzqwerty plorbus marcopolo intergaláctico 998877',
    preferGemini: false,
  });
  assert.equal(res.sufficientVerifiedInfo, false);
  assert.equal(res.citations.length, 0);
  assert.match(res.formattedReply, /No cuento con información normativa oficial verificada suficiente/i);
});

test('LegalKnowledgeUpdater enforces strict .gov.co SSRF allowlist, preserves verified version on failure, and flags upstream changes without auto-overwriting', async () => {
  // 1) SSRF allowlist blocks non-official domains, localhost, and private/metadata IPs
  for (const blocked of [
    'https://evil.example.com/ley_769.html',
    'http://127.0.0.1:3000/api/health',
    'http://localhost/admin',
    'http://169.254.169.254/latest/meta-data/',
    'ftp://www.secretariasenado.gov.co/ley.html',
  ]) {
    assert.throws(() => assertAllowedOfficialLegalUrl(blocked), `Must block non-official URL: ${blocked}`);
  }
  assert.doesNotThrow(() =>
    assertAllowedOfficialLegalUrl('http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html')
  );
  assert.doesNotThrow(() =>
    assertAllowedOfficialLegalUrl('https://www.corteconstitucional.gov.co/relatoria/2020/C-038-20.htm')
  );

  // 2) Deterministic updater lifecycle: initial verify -> upstream change flagged -> unreachable preserves last verified + warning
  const tmpState = path.join(os.tmpdir(), `troppa-legal-updater-${Date.now()}.json`);
  const testSource: OfficialMonitoredSource = {
    id: 'test_senado_769',
    label: 'Ley 769 Test',
    url: 'http://www.secretariasenado.gov.co/senado/basedoc/ley_0769_2002.html',
    jurisdictionCity: 'Nacional',
  };

  let mode: 'v1' | 'v2' | 'down' = 'v1';
  const mockFetch = (async () => {
    if (mode === 'down') {
      throw new Error('ECONNREFUSED');
    }
    return new Response(null, {
      status: 200,
      headers: {
        etag: mode === 'v1' ? '"etag-v1"' : '"etag-v2"',
        'last-modified': mode === 'v1' ? 'Thu, 10 Dec 2026 00:00:00 GMT' : 'Fri, 18 Dec 2026 00:00:00 GMT',
      },
    });
  }) as unknown as typeof fetch;

  const updater = new LegalKnowledgeUpdater({ statePath: tmpState, fetchImpl: mockFetch });

  // Run 1: baseline
  const r1 = await updater.checkOfficialSources([testSource]);
  assert.equal(r1.results[0].status, 'unchanged');
  assert.equal(r1.results[0].pendingHumanVerification, false);

  // Run 2: upstream ETag changed -> flagged pendingHumanVerification, NOT auto-overwritten
  mode = 'v2';
  const r2 = await updater.checkOfficialSources([testSource]);
  assert.equal(r2.results[0].status, 'changed_pending_verification');
  assert.equal(r2.results[0].changeDetected, true);
  assert.equal(r2.results[0].pendingHumanVerification, true);
  assert.equal(r2.summary.pendingVerificationCount, 1);

  // Run 3: upstream unreachable -> preserves last verified ETag and emits staleSourceWarning
  mode = 'down';
  const r3 = await updater.checkOfficialSources([testSource]);
  assert.equal(r3.results[0].status, 'unreachable');
  assert.equal(r3.results[0].etag, '"etag-v2"', 'Must preserve last verified metadata on failure');
  assert.ok(r3.summary.staleSourceWarning, 'Must emit explicit warning when official source is unreachable');

  try {
    fs.unlinkSync(tmpState);
  } catch {
    // ignore cleanup
  }
});
