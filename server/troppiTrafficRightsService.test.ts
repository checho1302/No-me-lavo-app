import assert from 'node:assert/strict';
import test from 'node:test';
import {
  addColombianBusinessDays,
  computeTrafficLegalDeadlines,
  detectProcedureIntent,
  isAllowedAttachmentMime,
  troppiTrafficRightsService,
  verifyAttachmentMagicBytes,
} from './troppiTrafficRightsService.ts';
import { troppiLegalIntelligenceService } from './troppiLegalIntelligenceService.ts';
import { sanitizeLegalProcedureDocPayload } from '../src/utils/cloudPersistenceLogic.ts';
import type {
  LegalDraftDocumentType,
  TrafficProcedureTopicId,
} from '../src/utils/troppiLegalTypes.ts';

test('TroppiLegalIntelligenceService includes Ley 1755/2015 and CPACA Ley 1437/2011 verified records', () => {
  troppiLegalIntelligenceService.ensureInitialized();
  const status = troppiLegalIntelligenceService.getKnowledgeBaseStatus();
  assert.ok(status.totalIndexedRecords >= 495, `Expected >= 495 records, got ${status.totalIndexedRecords}`);

  const ley1755 = troppiLegalIntelligenceService.getArticleById(
    'ley_1755_2015_derecho_peticion_transito'
  );
  const cpaca = troppiLegalIntelligenceService.getArticleById(
    'ley_1437_2011_cpaca_recursos_administrativos'
  );
  assert.ok(ley1755, 'Expected Ley 1755/2015 record in centralized KB');
  assert.ok(cpaca, 'Expected CPACA Ley 1437/2011 record in centralized KB');
  assert.match(ley1755.officialSourceUrl, /\.gov\.co/i);
  assert.match(cpaca.officialSourceUrl, /\.gov\.co/i);
});

test('All 8 Colombian traffic rights & procedures topics cite exclusively verified KB records and never guarantee results', () => {
  const topics: TrafficProcedureTopicId[] = [
    'verificar_procedimiento',
    'derechos_control_vial',
    'causales_inmovilizacion',
    'como_impugnar',
    'notificacion_fotomultas',
    'plazos_legales',
    'descuentos_cursos',
    'recuperar_vehiculo_inmovilizado',
  ];

  for (const topic of topics) {
    const res = troppiTrafficRightsService.getTrafficProcedureGuidance({
      topic,
      city: 'Bogotá',
      infractionDate: '2025-02-10',
    });

    assert.equal(res.topic, topic);
    assert.equal(res.zeroPaidApiCallsMade, true);
    assert.ok(res.citations.length >= 2, `Topic ${topic} should cite >= 2 official records`);
    assert.ok(res.keyRequirements.length >= 3, `Topic ${topic} should list key requirements`);
    assert.ok(res.citizenRights.length >= 3, `Topic ${topic} should list citizen rights`);
    assert.ok(res.deadlines.length >= 3, `Topic ${topic} should compute legal deadlines`);
    assert.ok(res.legalAlternatives.length >= 2, `Topic ${topic} should explain legal alternatives`);
    assert.match(res.disclaimer, /no garantiza resultados favorables/i);

    for (const cite of res.citations) {
      const kbRec = troppiLegalIntelligenceService.getArticleById(cite.recordId);
      assert.ok(kbRec, `Citation ${cite.recordId} must exist in TroppiLegalIntelligenceService`);
      assert.match(cite.officialSourceUrl, /\.gov\.co/i);
    }
  }
});

test('All 4 formal legal document drafts enforce draft_only_not_submitted and cite official legislation', () => {
  const draftTypes: LegalDraftDocumentType[] = [
    'derecho_peticion',
    'solicitud_informacion',
    'solicitud_audiencia',
    'recurso_administrativo',
  ];

  for (const draftType of draftTypes) {
    const draft = troppiTrafficRightsService.generateLegalDraft({
      draftType,
      plate: 'ABC123',
      comparendoNumber: '11001000000045678901',
      infractionCode: 'C.29',
      infractionDate: '2025-01-15',
      notificationDate: '2025-01-24',
      authorityName: 'Secretaría Distrital de Movilidad de Bogotá',
      city: 'Bogotá',
      modality: 'fotomulta_sast',
      petitionerName: 'Juan Pérez',
      petitionerEmail: 'juan@example.com',
    });

    assert.equal(draft.draftType, draftType);
    assert.equal(draft.submissionStatus, 'draft_only_not_submitted');
    assert.equal(draft.requiresExplicitUserSubmission, true);
    assert.ok(draft.bodyText.includes('ABC123'));
    assert.ok(draft.bodyText.includes('11001000000045678901'));
    assert.ok(draft.citations.length >= 3);
    assert.ok(draft.filingChecklist.length >= 3);
    assert.match(draft.formattedReply, /NUNCA radica ni presenta documentos/i);
    assert.match(draft.disclaimer, /no garantiza resultados favorables/i);
  }
});

test('Comparendo analyzer extracts key fields, checks historical fact-date law, computes deadlines, and avoids claiming illegality', async () => {
  const sampleText = [
    'ORDEN DE COMPARENDO ELECTRÓNICO - FOTODETECCIÓN SAST',
    'Secretaría Distrital de Movilidad de Bogotá',
    'Comparendo No. 11001000000099887766',
    'Fecha: 2016-05-12 08:45',
    'Placa: KLM456',
    'Código infracción: C.29 Exceso de velocidad',
    'Valor: $580.000',
  ].join('\n');

  const analysis = await troppiTrafficRightsService.analyzeComparendo({
    documentText: sampleText,
  });

  assert.equal(analysis.submissionStatus, 'orientation_only_not_submitted');
  assert.equal(analysis.zeroPaidApiCallsMade, true);
  assert.equal(analysis.extracted.comparendoNumber, '11001000000099887766');
  assert.equal(analysis.extracted.infractionDate, '2016-05-12');
  assert.equal(analysis.extracted.plate, 'KLM456');
  assert.equal(analysis.extracted.infractionCode, 'C.29');
  assert.equal(analysis.extracted.modality, 'fotomulta_sast');

  // Historical validity check: 2016 is prior to Ley 1843 de 2017
  assert.match(
    analysis.applicableLegislationOnFactDate.historicalValidityNote || '',
    /anterior a la Ley 1843 de 2017/i
  );
  assert.ok(analysis.applicableLegislationOnFactDate.citations.length >= 3);
  assert.ok(analysis.deadlines.length >= 4);
  assert.ok(analysis.legalAlternatives.length >= 3);
  assert.match(analysis.disclaimer, /ni declara automáticamente la ilegalidad/i);
});

test('Attachment validation rejects disallowed MIME types and spoofed magic bytes', async () => {
  assert.equal(isAllowedAttachmentMime('image/jpeg'), true);
  assert.equal(isAllowedAttachmentMime('image/png'), true);
  assert.equal(isAllowedAttachmentMime('image/webp'), true);
  assert.equal(isAllowedAttachmentMime('application/pdf'), true);
  assert.equal(isAllowedAttachmentMime('text/html'), false);
  assert.equal(isAllowedAttachmentMime('image/svg+xml'), false);

  const fakePng = Buffer.from('<script>alert(1)</script>', 'utf8');
  assert.equal(verifyAttachmentMagicBytes(fakePng, 'image/png'), false);

  const validPdfHeader = Buffer.from('%PDF-1.7\n1 0 obj\n', 'utf8');
  assert.equal(verifyAttachmentMagicBytes(validPdfHeader, 'application/pdf'), true);

  await assert.rejects(
    () =>
      troppiTrafficRightsService.analyzeComparendo({
        base64Data: fakePng.toString('base64'),
        mimeType: 'image/png',
        fileName: 'spoof.png',
      }),
    /contenido binario/i
  );
});

test('Business day and deadline helpers compute Colombian Art. 136 / 159 / 161 windows accurately', () => {
  // 2025-01-06 is Monday -> +5 business days = 2025-01-13
  assert.equal(addColombianBusinessDays('2025-01-06', 5), '2025-01-13');
  const deadlines = computeTrafficLegalDeadlines({
    modality: 'fotomulta_sast',
    infractionDate: '2025-01-06',
    notificationDate: '2025-01-15',
  });
  assert.ok(deadlines.some((d) => d.label.includes('50%') && d.deadlineDate === '2025-01-30'));
  assert.ok(deadlines.some((d) => d.label.includes('Caducidad') && d.deadlineDate === '2026-01-06'));
  assert.ok(deadlines.some((d) => d.label.includes('Prescripción') && d.deadlineDate === '2028-01-06'));
});

test('Intent detector routes natural Spanish traffic rights and drafting queries accurately', () => {
  assert.deepEqual(detectProcedureIntent('Genera un borrador de derecho de petición para mi fotomulta'), {
    topic: null,
    draftType: 'derecho_peticion',
    wantsSavedDocs: false,
  });
  assert.deepEqual(detectProcedureIntent('Necesito una solicitud de audiencia de impugnación'), {
    topic: null,
    draftType: 'solicitud_audiencia',
    wantsSavedDocs: false,
  });
  assert.deepEqual(detectProcedureIntent('¿Cuáles son mis derechos durante un control vial?'), {
    topic: 'derechos_control_vial',
    draftType: null,
    wantsSavedDocs: false,
  });
  assert.deepEqual(detectProcedureIntent('¿Cómo recuperar un vehículo inmovilizado en patios?'), {
    topic: 'recuperar_vehiculo_inmovilizado',
    draftType: null,
    wantsSavedDocs: false,
  });
});

test('sanitizeLegalProcedureDocPayload enforces Firestore schema bounds, .gov.co URLs, and submittedToAuthority=false', () => {
  const sanitized = sanitizeLegalProcedureDocPayload({
    uid: 'google_uid_123',
    docCategory: 'draft_document',
    draftType: 'derecho_peticion',
    title: 'Derecho de petición fotomulta',
    authorityName: 'Secretaría de Movilidad',
    city: 'Bogotá',
    plate: 'abc-123',
    comparendoNumber: '1100100000012345',
    infractionCode: 'c.29',
    infractionDate: '2025-02-01',
    summary: 'Borrador de petición sobre notificación SAST.',
    contentText: 'Contenido completo del borrador orientativo de derecho de petición.',
    citationsSummary: ['Ley 1843 de 2017 Art. 8'],
    officialSourceUrls: [
      'http://www.secretariasenado.gov.co/senado/basedoc/ley_1843_2017.html',
      'https://malicious.example.com/fake',
    ],
  });

  assert.equal(sanitized.ownerId, 'google_uid_123');
  assert.equal(sanitized.plate, 'ABC123');
  assert.equal(sanitized.infractionCode, 'C.29');
  assert.equal(sanitized.submittedToAuthority, false);
  assert.deepEqual(sanitized.officialSourceUrls, [
    'http://www.secretariasenado.gov.co/senado/basedoc/ley_1843_2017.html',
  ]);
});
