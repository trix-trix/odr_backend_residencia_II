import {
  AcceptAgreementResponse,
  AgreementResponse,
  StartSignedDocumentUploadResponse,
} from '@residencia/contracts';
import forge from 'node-forge';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { signInConsumer, signInEmployee } from './support/admin';
import { insertCategory, insertCompany, insertEmployee, insertSector } from './support/fixtures';
import { Browser, type Harness, startHarness } from './support/harness';

/**
 * Generates a real ephemeral X.509 certificate + RSA keypair and embeds a valid
 * PAdES / PKCS#7 (CMS SignedData) signature with `/ByteRange` and `/Contents`
 * into the given PDF buffer.
 */
function signPdfWithPades(
  basePdf: Buffer,
  opts: { commonName: string; issuerName: string; signingTime?: Date },
): Buffer {
  const keys = forge.pki.rsa.generateKeyPair(2048);
  const cert = forge.pki.createCertificate();
  cert.publicKey = keys.publicKey;
  cert.serialNumber = '01A2B3C4';
  cert.validity.notBefore = new Date(Date.now() - 60_000);
  cert.validity.notAfter = new Date(Date.now() + 86_400_000);
  cert.setSubject([{ name: 'commonName', value: opts.commonName }]);
  cert.setIssuer([{ name: 'commonName', value: opts.issuerName }]);
  cert.sign(keys.privateKey, forge.md.sha256.create());

  const PLACEHOLDER_HEX_LEN = 8192;
  const placeholder = '0'.repeat(PLACEHOLDER_HEX_LEN);
  const brPlaceholder = '[0 0000000000 0000000000 0000000000]';

  const prefix = Buffer.concat([
    basePdf,
    Buffer.from(
      `\n99 0 obj\n<< /Type /Sig /Filter /Adobe.PPKLite /SubFilter /adbe.pkcs7.detached /ByteRange ${brPlaceholder} /Contents <`,
      'latin1',
    ),
  ]);
  const contentsStart = prefix.length - 1; // index of '<'
  const suffix = Buffer.from(`> >>\nendobj\n%%EOF\n`, 'latin1');
  const contentsEnd = prefix.length + PLACEHOLDER_HEX_LEN + 1; // index right after '>'

  const totalLen = prefix.length + PLACEHOLDER_HEX_LEN + suffix.length;
  const a = 0;
  const b = contentsStart;
  const c = contentsEnd;
  const d = totalLen - contentsEnd;
  const actualBr = `[${a} ${b} ${c} ${d}]`.padEnd(brPlaceholder.length, ' ');

  const assembled = Buffer.concat([prefix, Buffer.from(placeholder, 'latin1'), suffix]);
  const brIdx = assembled.indexOf(brPlaceholder, 0, 'latin1');
  assembled.write(actualBr, brIdx, 'latin1');

  const signedContent = Buffer.concat([assembled.subarray(a, a + b), assembled.subarray(c, c + d)]);

  const p7 = forge.pkcs7.createSignedData();
  p7.content = forge.util.createBuffer(signedContent.toString('binary'));
  p7.addCertificate(cert);
  p7.addSigner({
    key: keys.privateKey,
    certificate: cert,
    digestAlgorithm: '2.16.840.1.101.3.4.2.1',
    authenticatedAttributes: [
      {
        type: '1.2.840.113549.1.9.3',
        value: '1.2.840.113549.1.7.1',
      },
      {
        type: '1.2.840.113549.1.9.4',
      },
      {
        type: '1.2.840.113549.1.9.5',
        value: (opts.signingTime ?? new Date()).toISOString(),
      },
    ],
  });
  p7.sign({ detached: true });

  const derBytes = forge.asn1.toDer(p7.toAsn1()).getBytes();
  const hexSig = Buffer.from(derBytes, 'binary').toString('hex');
  if (hexSig.length > PLACEHOLDER_HEX_LEN) {
    throw new Error('Signature exceeds placeholder');
  }
  const paddedHex = hexSig.padEnd(PLACEHOLDER_HEX_LEN, '0');
  assembled.write(paddedHex, prefix.length, 'latin1');
  return assembled;
}

describe('PAdES / PKCS#7 signed PDF agreement flow', () => {
  let harness: Harness;

  beforeAll(async () => {
    harness = await startHarness();
  });

  beforeEach(async () => {
    await harness.reset();
  });

  afterAll(async () => {
    await harness.close();
  });

  async function setupPendingAgreement(deadlineOffsetMs = 86_400_000) {
    const sector = await insertSector(harness.db, harness.company.id, 'Mediação');
    const category = await insertCategory(harness.db, harness.company.id, 'Cobrança');
    const mediatorRow = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '40000000001',
      code: 'MEDIATOR',
      sectorId: sector.id,
    });
    const adminRow = await insertEmployee(harness.db, {
      companyId: harness.company.id,
      cpf: '40000000002',
      code: 'ADMIN',
      sectorId: sector.id,
    });

    const consumer = await signInConsumer(harness);
    const mediator = await signInEmployee(harness, mediatorRow.id);
    const admin = await signInEmployee(harness, adminRow.id);

    const createdTicket = await consumer.post('/api/tickets', {
      type: 'RECLAMACAO',
      categoryId: category.id,
      problem: 'Cobrança indevida no cartão de crédito.',
    });
    expect(createdTicket.statusCode).toBe(201);
    const ticketId = createdTicket.json<{ ticket: { id: string } }>().ticket.id;

    expect(
      (await admin.post(`/api/tickets/${ticketId}/route`, { sectorId: sector.id })).statusCode,
    ).toBe(200);
    expect(
      (await admin.post(`/api/tickets/${ticketId}/assign`, { assigneeId: mediatorRow.id }))
        .statusCode,
    ).toBe(200);

    const createdAgreement = await mediator.post(`/api/tickets/${ticketId}/agreements`, {
      terms: 'Devolução de R$ 300,00 em até 3 dias úteis via PIX.',
      acceptanceDeadlineAt: new Date(Date.now() + deadlineOffsetMs).toISOString(),
    });
    expect(createdAgreement.statusCode).toBe(201);
    const agreement = AgreementResponse.parse(createdAgreement.json());
    return { consumer, mediator, ticketId, agreement };
  }

  async function putToLocalStorage(
    upload: StartSignedDocumentUploadResponse['upload'],
    body: Buffer,
  ) {
    const url = new URL(upload.url, 'http://localhost');
    return harness.app.inject({
      method: upload.method,
      url: `${url.pathname}${url.search}`,
      headers: upload.headers,
      payload: body,
    });
  }

  it('completes a hybrid agreement: consumer signs via PAdES/Gov.br PDF and company signs internally', async () => {
    const { consumer, mediator, ticketId, agreement } = await setupPendingAgreement();

    // 1. Consumer downloads official PDF generated by the API.
    const pdfRes = await consumer.get(`/api/agreements/${agreement.id}/pdf`);
    expect(pdfRes.statusCode).toBe(200);
    const officialPdf = pdfRes.rawPayload;
    expect(officialPdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');

    // 2. Consumer signs the PDF externally with a Gov.br-like certificate containing CPF in CN.
    const certTime = new Date('2026-10-01T14:30:00.000Z');
    const signedPdf = signPdfWithPades(officialPdf, {
      commonName: 'MARIA DA SILVA:12345678901',
      issuerName: 'AC Gov.br',
      signingTime: certTime,
    });

    // 3. Reserve presigned upload URL.
    const startRes = await consumer.post(`/api/agreements/${agreement.id}/signed-document`, {
      filename: 'acordo-govbr.pdf',
      contentType: 'application/pdf',
      size: signedPdf.length,
    });
    expect(startRes.statusCode).toBe(201);
    const started = StartSignedDocumentUploadResponse.parse(startRes.json());
    expect(started.party).toBe('CONSUMER');

    // 4. PUT signed PDF directly to storage.
    const putRes = await putToLocalStorage(started.upload, signedPdf);
    expect(putRes.statusCode).toBe(200);

    // 5. Complete upload -> server verifies PAdES/PKCS#7 cryptographically and masks CPF (LGPD).
    const completeRes = await consumer.post(
      `/api/agreements/${agreement.id}/signed-document/${started.documentId}/complete`,
      { termsHash: agreement.termsHash, consentConfirmed: true },
    );
    expect(completeRes.statusCode).toBe(200);
    const completed = AcceptAgreementResponse.parse(completeRes.json());
    expect(completed.agreementStatus).toBe('PENDING');
    expect(completed.pendingParties).toEqual(['COMPANY']);
    expect(completed.signature).toMatchObject({
      method: 'EXTERNAL_PDF',
      provider: 'GOVBR',
      signerName: 'MARIA DA SILVA',
      signerIdentifier: '***.456.789-**',
      externalSignatureId: '01A2B3C4',
    });
    // Raw CPF must never leak in signerName or signerCommonName.
    expect(JSON.stringify(completed)).not.toContain('12345678901');
    expect(completed.signature?.signedDocument).toMatchObject({
      id: started.documentId,
      signerCommonName: 'MARIA DA SILVA',
      issuerCommonName: 'AC Gov.br',
      digestAlgorithm: 'SHA-256',
      certificateSigningTime: certTime.toISOString(),
    });

    // 6. Company signs via internal electronic acceptance -> agreement becomes EFFECTIVE.
    const companyAccept = await mediator.post(`/api/agreements/${agreement.id}/accept`, {
      accepted: true,
      termsHash: agreement.termsHash,
      signerName: 'Mediador Teste',
      consentConfirmed: true,
    });
    expect(companyAccept.statusCode).toBe(200);
    expect(AcceptAgreementResponse.parse(companyAccept.json()).agreementStatus).toBe('EFFECTIVE');

    // 7. Download endpoint redirects 302 to presigned storage URL.
    const downloadRes = await mediator.get(
      `/api/agreements/${agreement.id}/signed-documents/${started.documentId}/content`,
    );
    expect(downloadRes.statusCode).toBe(302);
    expect(downloadRes.headers.location).toBeTruthy();

    // 8. Agreement list exposes both signatures cleanly.
    const listRes = await consumer.get(`/api/tickets/${ticketId}/agreements`);
    expect(listRes.statusCode).toBe(200);
    const listed = listRes.json<AgreementResponse[]>();
    expect(listed[0]?.status).toBe('EFFECTIVE');
    const consumerAcc = listed[0]?.acceptances.find((a) => a.party === 'CONSUMER');
    expect(consumerAcc?.signature?.method).toBe('EXTERNAL_PDF');
    expect(consumerAcc?.signature?.signedDocument?.id).toBe(started.documentId);
  });

  it('rejects renamed non-PDF files (415), unsigned PDFs (422), and tampered PAdES PDFs (422)', async () => {
    const { consumer, agreement } = await setupPendingAgreement();
    const officialPdf = (await consumer.get(`/api/agreements/${agreement.id}/pdf`)).rawPayload;

    // A) Renamed JPEG uploaded as application/pdf -> 415 Unsupported Media Type.
    const fakePdf = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...Buffer.from('not a pdf at all')]);
    const startFake = StartSignedDocumentUploadResponse.parse(
      (
        await consumer.post(`/api/agreements/${agreement.id}/signed-document`, {
          filename: 'falso.pdf',
          contentType: 'application/pdf',
          size: fakePdf.length,
        })
      ).json(),
    );
    expect((await putToLocalStorage(startFake.upload, fakePdf)).statusCode).toBe(200);
    const completeFake = await consumer.post(
      `/api/agreements/${agreement.id}/signed-document/${startFake.documentId}/complete`,
      { termsHash: agreement.termsHash },
    );
    expect(completeFake.statusCode).toBe(415);

    // B) Valid PDF without PAdES /ByteRange -> 422 Unprocessable Entity.
    const startUnsigned = StartSignedDocumentUploadResponse.parse(
      (
        await consumer.post(`/api/agreements/${agreement.id}/signed-document`, {
          filename: 'sem-assinatura.pdf',
          contentType: 'application/pdf',
          size: officialPdf.length,
        })
      ).json(),
    );
    expect((await putToLocalStorage(startUnsigned.upload, officialPdf)).statusCode).toBe(200);
    const completeUnsigned = await consumer.post(
      `/api/agreements/${agreement.id}/signed-document/${startUnsigned.documentId}/complete`,
      { termsHash: agreement.termsHash },
    );
    expect(completeUnsigned.statusCode).toBe(422);

    // C) Signed PAdES PDF tampered by 1 byte -> 422 Unprocessable Entity.
    const tampered = Buffer.from(
      signPdfWithPades(officialPdf, {
        commonName: 'JOAO TESTE',
        issuerName: 'AC Gov.br',
      }),
    );
    tampered[20] = (tampered[20]! + 1) & 0xff;
    const startTampered = StartSignedDocumentUploadResponse.parse(
      (
        await consumer.post(`/api/agreements/${agreement.id}/signed-document`, {
          filename: 'adulterado.pdf',
          contentType: 'application/pdf',
          size: tampered.length,
        })
      ).json(),
    );
    expect((await putToLocalStorage(startTampered.upload, tampered)).statusCode).toBe(200);
    const completeTampered = await consumer.post(
      `/api/agreements/${agreement.id}/signed-document/${startTampered.documentId}/complete`,
      { termsHash: agreement.termsHash },
    );
    expect(completeTampered.statusCode).toBe(422);
  });

  it('enforces multi-tenant RLS isolation on signed agreement documents', async () => {
    const { consumer, agreement } = await setupPendingAgreement();
    const officialPdf = (await consumer.get(`/api/agreements/${agreement.id}/pdf`)).rawPayload;
    const signedPdf = signPdfWithPades(officialPdf, {
      commonName: 'ANA TENANT A',
      issuerName: 'AC Gov.br',
    });

    const startRes = StartSignedDocumentUploadResponse.parse(
      (
        await consumer.post(`/api/agreements/${agreement.id}/signed-document`, {
          filename: 'tenant-a.pdf',
          contentType: 'application/pdf',
          size: signedPdf.length,
        })
      ).json(),
    );
    expect((await putToLocalStorage(startRes.upload, signedPdf)).statusCode).toBe(200);
    expect(
      (
        await consumer.post(
          `/api/agreements/${agreement.id}/signed-document/${startRes.documentId}/complete`,
          { termsHash: agreement.termsHash },
        )
      ).statusCode,
    ).toBe(200);

    // Tenant B consumer cannot see or download Tenant A's signed document.
    const otherCompany = await insertCompany(harness.db, 'other-co');
    const otherConsumer = new Browser(harness.app, otherCompany.slug);
    await otherConsumer.csrf();
    expect((await otherConsumer.post('/api/auth/anonymous')).statusCode).toBe(201);
    const crossDownload = await otherConsumer.get(
      `/api/agreements/${agreement.id}/signed-documents/${startRes.documentId}/content`,
    );
    expect(crossDownload.statusCode).toBe(404);
  });
});
