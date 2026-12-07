import { X509Certificate, createHash, createVerify, timingSafeEqual } from 'node:crypto';

import forge from 'node-forge';

import { hashDocument, maskDocument } from './index';

export class PadesValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PadesValidationError';
  }
}

export interface VerifiedPadesSignature {
  /** LGPD-safe signer name (any embedded CPF/CNPJ in CN is stripped/masked). */
  signerCommonName: string;
  /** Masked CPF/CNPJ extracted from the certificate CN, if present. */
  signerIdentifier: string | null;
  /** SHA-256 hash of the extracted CPF/CNPJ, if present. */
  signerDocumentHash: string | null;
  issuerCommonName: string | null;
  certificateSerial: string | null;
  /** Signing time declared inside PKCS#7 signed attributes (not server clock). */
  certificateSigningTime: Date | null;
  digestAlgorithm: string;
  /** True when issuer metadata indicates Gov.br / ITI / ICP-Brasil. */
  isGovBrOrIcpBrasil: boolean;
}

const OID_SIGNED_DATA = '1.2.840.113549.1.7.2';
const OID_MESSAGE_DIGEST = '1.2.840.113549.1.9.4';
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5';

const DIGEST_OIDS: Record<string, { nodeAlg: string; label: string }> = {
  '1.3.14.3.2.26': { nodeAlg: 'sha1', label: 'SHA-1' },
  '2.16.840.1.101.3.4.2.1': { nodeAlg: 'sha256', label: 'SHA-256' },
  '2.16.840.1.101.3.4.2.2': { nodeAlg: 'sha384', label: 'SHA-384' },
  '2.16.840.1.101.3.4.2.3': { nodeAlg: 'sha512', label: 'SHA-512' },
};

interface ByteRangeMatch {
  a: number;
  b: number;
  c: number;
  d: number;
}

function findByteRanges(pdf: Buffer): ByteRangeMatch[] {
  const text = pdf.toString('latin1');
  const regex = /\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g;
  const matches: ByteRangeMatch[] = [];
  for (const m of text.matchAll(regex)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    const c = Number(m[3]);
    const d = Number(m[4]);
    if (Number.isSafeInteger(a) && Number.isSafeInteger(b) && Number.isSafeInteger(c) && Number.isSafeInteger(d)) {
      matches.push({ a, b, c, d });
    }
  }
  return matches;
}

/** Strips PDF hex-padding zeros after the outer ASN.1 SEQUENCE TLV length. */
function trimDerPadding(raw: Buffer): Buffer {
  if (raw.length < 2 || raw[0] !== 0x30) {
    throw new PadesValidationError('Bloco PKCS#7/CMS da assinatura PAdES está corrompido.');
  }
  const lenByte = raw[1];
  if (lenByte === undefined) {
    throw new PadesValidationError('Bloco PKCS#7/CMS da assinatura PAdES está corrompido.');
  }
  let headerLen = 2;
  let contentLen = 0;
  if ((lenByte & 0x80) === 0) {
    contentLen = lenByte;
  } else {
    const numOctets = lenByte & 0x7f;
    if (numOctets === 0 || numOctets > 4 || raw.length < 2 + numOctets) {
      throw new PadesValidationError('Estrutura ASN.1 DER da assinatura PAdES inválida.');
    }
    headerLen = 2 + numOctets;
    for (let i = 0; i < numOctets; i++) {
      const octet = raw[2 + i];
      if (octet === undefined) {
        throw new PadesValidationError('Estrutura ASN.1 DER da assinatura PAdES inválida.');
      }
      contentLen = (contentLen << 8) | octet;
    }
  }
  const total = headerLen + contentLen;
  if (total > raw.length || total < 4) {
    throw new PadesValidationError('Bloco PKCS#7/CMS truncado ou inválido.');
  }
  return raw.subarray(0, total);
}

function isAsn1Array(val: forge.asn1.Asn1['value']): val is forge.asn1.Asn1[] {
  return Array.isArray(val);
}

function asAsn1Array(node: forge.asn1.Asn1, label: string): forge.asn1.Asn1[] {
  if (!isAsn1Array(node.value)) {
    throw new PadesValidationError(`Estrutura ASN.1 inválida em ${label}.`);
  }
  return node.value;
}

function parseAsn1Time(node: forge.asn1.Asn1): Date | null {
  if (typeof node.value !== 'string') return null;
  try {
    if (node.type === forge.asn1.Type.UTCTIME) {
      return forge.asn1.utcTimeToDate(node.value);
    }
    if (node.type === forge.asn1.Type.GENERALIZEDTIME) {
      return forge.asn1.generalizedTimeToDate(node.value);
    }
  } catch {
    return null;
  }
  return null;
}

function extractCn(distinguishedName: string): string | null {
  for (const line of distinguishedName.split('\n')) {
    const trimmed = line.trim();
    if (trimmed.startsWith('CN=')) {
      const value = trimmed.slice(3).trim();
      if (value !== '') return value;
    }
  }
  return null;
}

/**
 * Strips any raw CPF/CNPJ embedded in ICP-Brasil / Gov.br Common Names
 * (e.g. "MARIA DA SILVA:12345678901") and returns masked/hashed versions for LGPD safety.
 */
function sanitizeCertificateSubject(rawCn: string): {
  signerCommonName: string;
  signerIdentifier: string | null;
  signerDocumentHash: string | null;
} {
  let docDigits: string | null = null;
  const colonIdx = rawCn.lastIndexOf(':');
  let namePart = rawCn;
  if (colonIdx > 0) {
    const after = rawCn.slice(colonIdx + 1).replace(/\D/g, '');
    if (after.length === 11 || after.length === 14) {
      docDigits = after;
      namePart = rawCn.slice(0, colonIdx).trim();
    }
  }
  if (!docDigits) {
    const inlineMatch = rawCn.match(/\b(\d{14}|\d{11}|\d{3}\.\d{3}\.\d{3}-\d{2}|\d{2}\.\d{3}\.\d{3}\/\d{4}-\d{2})\b/);
    if (inlineMatch?.[1]) {
      const digits = inlineMatch[1].replace(/\D/g, '');
      if (digits.length === 11 || digits.length === 14) {
        docDigits = digits;
        namePart = rawCn.replace(inlineMatch[1], '').replace(/[:\-–\s]+$/, '').trim();
      }
    }
  }
  const cleanName = (namePart || 'Signatário Certificado').slice(0, 160);
  return {
    signerCommonName: cleanName,
    signerIdentifier: docDigits ? maskDocument(docDigits) : null,
    signerDocumentHash: docDigits ? hashDocument(docDigits) : null,
  };
}

/**
 * Strictly verifies a PAdES / PKCS#7 digital signature embedded in a PDF buffer.
 * Checks:
 *  1. Valid `%PDF-` header and `/ByteRange` covering the entire file (no unsigned trailing content).
 *  2. Valid ASN.1 DER CMS/PKCS#7 `SignedData` in `/Contents` within the ByteRange gap.
 *  3. Digest integrity over the exact signed byte slices (`messageDigest` matches recalculated hash).
 *  4. Cryptographic signature verification (RSA or ECDSA via Node `crypto`) against an embedded X.509 certificate.
 */
export function verifyPadesSignature(pdfBuffer: Buffer): VerifiedPadesSignature {
  if (pdfBuffer.length < 64 || !pdfBuffer.subarray(0, 5).equals(Buffer.from('%PDF-', 'latin1'))) {
    throw new PadesValidationError('O arquivo não possui cabeçalho PDF válido.');
  }

  const byteRanges = findByteRanges(pdfBuffer);
  if (byteRanges.length === 0) {
    throw new PadesValidationError(
      'O PDF enviado não contém assinatura digital PAdES (/ByteRange ausente). Assine o termo no Assinador Gov.br ou com certificado digital antes de enviar.',
    );
  }

  // Pick the signature covering the furthest end of the file (last signature in multi-signed PDFs).
  const br = byteRanges.reduce((best, curr) => (curr.c + curr.d >= best.c + best.d ? curr : best));
  const { a, b, c, d } = br;

  if (a !== 0 || b <= 0 || c <= b || d <= 0 || c + d > pdfBuffer.length) {
    throw new PadesValidationError('Intervalo /ByteRange da assinatura PAdES é inválido.');
  }

  // Reject unsigned trailing content appended after the signature's covered range.
  const trailing = pdfBuffer.subarray(c + d);
  if (trailing.length > 64 || !/^[\r\n\t \0]*$/.test(trailing.toString('latin1'))) {
    throw new PadesValidationError(
      'O PDF contém dados não cobertos pela assinatura digital. Envie o arquivo original assinado sem alterações.',
    );
  }

  // Extract hex PKCS#7 contents strictly from the excluded ByteRange gap [b, c].
  const gapText = pdfBuffer.subarray(b, c).toString('latin1');
  const hexMatch = gapText.match(/<([0-9a-fA-F\s]+)>/);
  if (!hexMatch?.[1]) {
    throw new PadesValidationError(
      'O PDF não contém bloco criptográfico /Contents válido dentro do intervalo da assinatura.',
    );
  }
  const cleanHex = hexMatch[1].replace(/\s+/g, '');
  if (cleanHex.length < 32 || cleanHex.length % 2 !== 0) {
    throw new PadesValidationError('Bloco /Contents da assinatura PAdES está malformado.');
  }

  const derBuf = trimDerPadding(Buffer.from(cleanHex, 'hex'));

  let contentInfo: forge.asn1.Asn1;
  try {
    contentInfo = forge.asn1.fromDer(forge.util.createBuffer(derBuf.toString('binary')));
  } catch {
    throw new PadesValidationError('Não foi possível decodificar a estrutura PKCS#7/CMS da assinatura.');
  }

  const ciFields = asAsn1Array(contentInfo, 'ContentInfo');
  if (ciFields.length < 2 || typeof ciFields[0]?.value !== 'string') {
    throw new PadesValidationError('Estrutura ContentInfo PKCS#7 inválida.');
  }
  const contentTypeOid = forge.asn1.derToOid(ciFields[0].value);
  if (contentTypeOid !== OID_SIGNED_DATA) {
    throw new PadesValidationError('A assinatura embutida não é um CMS SignedData válido.');
  }

  const ciContent = ciFields[1];
  if (!ciContent) {
    throw new PadesValidationError('Estrutura SignedData ausente no ContentInfo PKCS#7.');
  }
  const signedDataWrapper = asAsn1Array(ciContent, 'SignedData wrapper');
  const signedDataNode = signedDataWrapper[0];
  if (!signedDataNode) {
    throw new PadesValidationError('Bloco SignedData ausente na assinatura PKCS#7.');
  }
  const signedDataFields = asAsn1Array(signedDataNode, 'SignedData');

  // Extract embedded X.509 certificates ([0] IMPLICIT) and SignerInfos (last SET in SignedData).
  const certificates: X509Certificate[] = [];
  let signerInfosNode: forge.asn1.Asn1 | null = null;

  for (const field of signedDataFields) {
    if (
      field.tagClass === forge.asn1.Class.CONTEXT_SPECIFIC &&
      field.type === forge.asn1.Type.NONE &&
      isAsn1Array(field.value)
    ) {
      for (const certAsn1 of field.value) {
        try {
          const certDer = Buffer.from(forge.asn1.toDer(certAsn1).getBytes(), 'binary');
          certificates.push(new X509Certificate(certDer));
        } catch {
          // Skip unparseable auxiliary certs; signer cert must still parse and verify.
        }
      }
    } else if (field.tagClass === forge.asn1.Class.UNIVERSAL && field.type === forge.asn1.Type.SET) {
      // SignedData has digestAlgorithms (first SET) and signerInfos (last SET).
      signerInfosNode = field;
    }
  }

  if (certificates.length === 0) {
    throw new PadesValidationError('Nenhum certificado X.509 encontrado na assinatura do PDF.');
  }
  if (!signerInfosNode || !isAsn1Array(signerInfosNode.value) || signerInfosNode.value.length === 0) {
    throw new PadesValidationError('Nenhuma informação de signatário (SignerInfo) encontrada no PKCS#7.');
  }

  const firstSignerInfo = signerInfosNode.value[0];
  if (!firstSignerInfo) {
    throw new PadesValidationError('Nenhuma informação de signatário (SignerInfo) encontrada no PKCS#7.');
  }
  const signerInfoFields = asAsn1Array(firstSignerInfo, 'SignerInfo');
  if (signerInfoFields.length < 5) {
    throw new PadesValidationError('Estrutura SignerInfo incompleta.');
  }

  // SignerInfo: [0] version, [1] sid, [2] digestAlgorithm, [optional [0] signedAttrs], signatureAlgorithm, signature
  const digestAlgField = signerInfoFields[2];
  if (!digestAlgField) {
    throw new PadesValidationError('Algoritmo de hash da assinatura ausente.');
  }
  const digestAlgSeq = asAsn1Array(digestAlgField, 'digestAlgorithm');
  if (typeof digestAlgSeq[0]?.value !== 'string') {
    throw new PadesValidationError('Algoritmo de hash da assinatura não identificado.');
  }
  const digestOid = forge.asn1.derToOid(digestAlgSeq[0].value);
  const digestSpec = DIGEST_OIDS[digestOid];
  if (!digestSpec) {
    throw new PadesValidationError(`Algoritmo de digest não suportado (${digestOid}).`);
  }

  let idx = 3;
  let signedAttrsNode: forge.asn1.Asn1 | null = null;
  const maybeSignedAttrs = signerInfoFields[idx];
  if (
    maybeSignedAttrs &&
    maybeSignedAttrs.tagClass === forge.asn1.Class.CONTEXT_SPECIFIC &&
    maybeSignedAttrs.type === forge.asn1.Type.NONE
  ) {
    signedAttrsNode = maybeSignedAttrs;
    idx += 1;
  }

  // signatureAlgorithm at idx, signature OCTET STRING at idx + 1
  const signatureNode = signerInfoFields[idx + 1];
  if (!signatureNode || typeof signatureNode.value !== 'string') {
    throw new PadesValidationError('Valor criptográfico da assinatura ausente no SignerInfo.');
  }
  const signatureBytes = Buffer.from(signatureNode.value, 'binary');

  const slice1 = pdfBuffer.subarray(a, a + b);
  const slice2 = pdfBuffer.subarray(c, c + d);

  let dataToVerify: Buffer;
  let certificateSigningTime: Date | null = null;

  if (signedAttrsNode) {
    const attrs = asAsn1Array(signedAttrsNode, 'signedAttrs');
    let messageDigestBytes: Buffer | null = null;

    for (const attr of attrs) {
      const attrFields = asAsn1Array(attr, 'Attribute');
      const attrOidNode = attrFields[0];
      const attrValuesNode = attrFields[1];
      if (!attrOidNode || !attrValuesNode || typeof attrOidNode.value !== 'string') continue;
      const oid = forge.asn1.derToOid(attrOidNode.value);
      const valuesSet = asAsn1Array(attrValuesNode, 'Attribute values');
      const firstVal = valuesSet[0];
      if (!firstVal) continue;

      if (oid === OID_MESSAGE_DIGEST && typeof firstVal.value === 'string') {
        messageDigestBytes = Buffer.from(firstVal.value, 'binary');
      } else if (oid === OID_SIGNING_TIME) {
        certificateSigningTime = parseAsn1Time(firstVal);
      }
    }

    if (!messageDigestBytes) {
      throw new PadesValidationError('Atributo messageDigest ausente na assinatura PKCS#7.');
    }

    const computedDigest = createHash(digestSpec.nodeAlg).update(slice1).update(slice2).digest();
    if (
      computedDigest.length !== messageDigestBytes.length ||
      !timingSafeEqual(computedDigest, messageDigestBytes)
    ) {
      throw new PadesValidationError(
        'Assinatura PAdES inválida: o conteúdo do PDF não corresponde ao hash assinado.',
      );
    }

    // RFC 5652 §5.4: verify over EXPLICIT SET OF Attribute (tag 0x31 instead of implicit [0] 0xA0).
    const explicitSet = forge.asn1.create(
      forge.asn1.Class.UNIVERSAL,
      forge.asn1.Type.SET,
      true,
      attrs,
    );
    dataToVerify = Buffer.from(forge.asn1.toDer(explicitSet).getBytes(), 'binary');
  } else {
    dataToVerify = Buffer.concat([slice1, slice2]);
  }

  // Verify cryptographic signature against the embedded X.509 certificates.
  let verifiedCert: X509Certificate | null = null;
  for (const cert of certificates) {
    try {
      const verifier = createVerify(digestSpec.nodeAlg);
      verifier.update(dataToVerify);
      verifier.end();
      if (verifier.verify(cert.publicKey, signatureBytes)) {
        verifiedCert = cert;
        break;
      }
    } catch {
      // Try next certificate in the chain.
    }
  }

  if (!verifiedCert) {
    throw new PadesValidationError(
      'Assinatura criptográfica PAdES/PKCS#7 inválida: a chave pública do certificado não valida a assinatura.',
    );
  }

  const rawCn = extractCn(verifiedCert.subject) ?? 'Signatário Certificado';
  const issuerCommonName = extractCn(verifiedCert.issuer);
  const { signerCommonName, signerIdentifier, signerDocumentHash } =
    sanitizeCertificateSubject(rawCn);
  const isGovBrOrIcpBrasil =
    issuerCommonName !== null && /gov\.?br|iti|icp-brasil/i.test(issuerCommonName);

  return {
    signerCommonName,
    signerIdentifier,
    signerDocumentHash,
    issuerCommonName: issuerCommonName ? issuerCommonName.slice(0, 160) : null,
    certificateSerial: verifiedCert.serialNumber ? verifiedCert.serialNumber.slice(0, 128) : null,
    certificateSigningTime,
    digestAlgorithm: digestSpec.label,
    isGovBrOrIcpBrasil,
  };
}
