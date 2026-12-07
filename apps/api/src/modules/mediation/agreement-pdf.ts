import type { AgreementResponse } from '@residencia/contracts';

// Minimal, zero-dependency PDF 1.4 builder for formal settlement agreement receipts.
// Uses standard Type1 Helvetica / Helvetica-Bold with WinAnsiEncoding so Portuguese
// diacritics render cleanly in every PDF viewer without embedding external font files.

export interface AgreementPdfInput {
  companyName: string;
  ticketTrackingCode: string;
  agreement: AgreementResponse;
}

const PARTY_LABELS: Record<string, string> = {
  COMPANY: 'Empresa',
  CONSUMER: 'Consumidor',
  COLLABORATOR: 'Colaborador',
};

const STATUS_LABELS: Record<string, string> = {
  PENDING: 'Aguardando assinaturas',
  EFFECTIVE: 'Em vigor (Assinado por todas as partes)',
  EXPIRED: 'Expirado / Recusado',
};

const PROVIDER_LABELS: Record<string, string> = {
  INTERNAL: 'Assinatura Eletronica Interna (SHA-256)',
  GOVBR: 'Gov.br Assinatura Digital',
  CLICKSIGN: 'Clicksign',
  DOCUSIGN: 'DocuSign',
};

function formatDatePtBr(iso: string): string {
  const date = new Date(iso);
  return date.toLocaleString('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

/** Encodes a Unicode string into a WinAnsi PDF literal string, escaping special PDF chars. */
function pdfText(text: string): string {
  let out = '(';
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 32;
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += `\\${ch}`;
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code >= 160 && code <= 255) {
      // Latin-1 supplement maps 1:1 to WinAnsiEncoding in PDF Type1 fonts.
      out += `\\${code.toString(8).padStart(3, '0')}`;
    } else if (ch === '\u2013' || ch === '\u2014') {
      out += '-';
    } else if (ch === '\u2018' || ch === '\u2019') {
      out += "'";
    } else if (ch === '\u201c' || ch === '\u201d') {
      out += '"';
    } else if (ch === '\u2026') {
      out += '...';
    } else {
      out += '?';
    }
  }
  return `${out})`;
}

/** Word-wraps a paragraph into lines of at most `maxChars` characters. */
function wrapText(text: string, maxChars: number): string[] {
  const result: string[] = [];
  for (const paragraph of text.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = paragraph.trimEnd();
    if (trimmed === '') {
      result.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let line = '';
    for (const word of words) {
      if (word.length > maxChars) {
        if (line !== '') {
          result.push(line);
          line = '';
        }
        for (let i = 0; i < word.length; i += maxChars) {
          result.push(word.slice(i, i + maxChars));
        }
        continue;
      }
      const candidate = line === '' ? word : `${line} ${word}`;
      if (candidate.length <= maxChars) {
        line = candidate;
      } else {
        result.push(line);
        line = word;
      }
    }
    if (line !== '') result.push(line);
  }
  return result;
}

interface LineOp {
  text: string;
  font: 'F1' | 'F2';
  size: number;
  leading: number;
}

export function buildAgreementPdf(input: AgreementPdfInput): Buffer {
  const { companyName, ticketTrackingCode, agreement } = input;
  const lines: LineOp[] = [];

  const add = (text: string, font: 'F1' | 'F2' = 'F1', size = 10, leading = 14) => {
    lines.push({ text, font, size, leading });
  };
  const blank = (leading = 10) => add('', 'F1', 10, leading);

  // Header
  add('TERMO DE ACORDO EXTRAJUDICIAL', 'F2', 15, 20);
  add(`${companyName}  |  Protocolo: ${ticketTrackingCode}`, 'F1', 10, 14);
  add(`ID do Acordo: ${agreement.id}`, 'F1', 9, 13);
  add(`Status: ${STATUS_LABELS[agreement.status] ?? agreement.status}`, 'F2', 10, 14);
  add(
    `Provedor de Assinatura: ${PROVIDER_LABELS[agreement.signatureProvider] ?? agreement.signatureProvider}`,
    'F1',
    9,
    13,
  );
  add(`Criado em: ${formatDatePtBr(agreement.createdAt)}`, 'F1', 9, 13);
  add(`Prazo limite para assinatura: ${formatDatePtBr(agreement.acceptanceDeadlineAt)}`, 'F1', 9, 13);
  if (agreement.effectiveAt) {
    add(`Em vigor desde: ${formatDatePtBr(agreement.effectiveAt)}`, 'F2', 9, 13);
  }
  if (agreement.externalEnvelopeId) {
    add(`Envelope Externo: ${agreement.externalEnvelopeId} (${agreement.externalStatus})`, 'F1', 9, 13);
  }
  blank(12);

  // Terms section
  add('1. TERMOS DO ACORDO', 'F2', 12, 17);
  for (const wrapped of wrapText(agreement.terms, 88)) {
    add(wrapped, 'F1', 10, 14);
  }
  blank(8);
  add(`Hash criptografico dos termos (SHA-256):`, 'F2', 9, 12);
  add(agreement.termsHash, 'F1', 8, 12);
  blank(14);

  // Signatures section
  add('2. REGISTRO DE ASSINATURAS ELETRONICAS', 'F2', 12, 17);
  for (const acceptance of agreement.acceptances) {
    const partyLabel = PARTY_LABELS[acceptance.party] ?? acceptance.party;
    const stateLabel =
      acceptance.accepted === true
        ? 'ASSINADO'
        : acceptance.accepted === false
          ? 'RECUSADO'
          : 'AGUARDANDO ASSINATURA';
    add(`Parte: ${partyLabel}  —  ${stateLabel}`, 'F2', 10, 14);
    if (acceptance.signature) {
      const sig = acceptance.signature;
      add(`  Signatario: ${sig.signerName}`, 'F1', 9, 13);
      if (sig.signerIdentifier) {
        add(`  Documento/Identificador: ${sig.signerIdentifier}`, 'F1', 9, 13);
      }
      add(`  Data/Hora (Servidor): ${formatDatePtBr(sig.signedAt)}`, 'F1', 9, 13);
      if (sig.ipAddress) {
        add(`  Endereco IP: ${sig.ipAddress}`, 'F1', 9, 13);
      }
      add(`  Provedor: ${PROVIDER_LABELS[sig.provider] ?? sig.provider}`, 'F1', 9, 13);
      if (sig.signedDocument) {
        const doc = sig.signedDocument;
        add(`  Metodo: PDF Assinado Digitalmente (PAdES/${doc.digestAlgorithm})`, 'F1', 9, 13);
        add(`  Certificado (CN): ${doc.signerCommonName}`, 'F1', 9, 13);
        if (doc.issuerCommonName) {
          add(`  Emissor do Certificado: ${doc.issuerCommonName}`, 'F1', 9, 13);
        }
        if (doc.certificateSigningTime) {
          add(
            `  Data/Hora declarada no Certificado: ${formatDatePtBr(doc.certificateSigningTime)}`,
            'F1',
            9,
            13,
          );
        }
        add(`  SHA-256 do PDF Assinado: ${doc.sha256}`, 'F1', 8, 12);
      }
      if (sig.externalSignatureId) {
        add(`  ID/Serial da Assinatura: ${sig.externalSignatureId}`, 'F1', 9, 13);
      }
      add(`  Hash da Assinatura (SHA-256): ${sig.signatureHash}`, 'F1', 8, 12);
    } else if (acceptance.acceptedAt) {
      add(`  Registrado em: ${formatDatePtBr(acceptance.acceptedAt)}`, 'F1', 9, 13);
    }
    blank(8);
  }

  blank(6);
  add(
    'Documento gerado eletronicamente pela plataforma ODRCOM. A integridade dos termos e das',
    'F1',
    8,
    11,
  );
  add(
    'assinaturas e garantida pelos hashes SHA-256 registrados acima.',
    'F1',
    8,
    11,
  );

  // Paginate lines across A4 pages (595 x 842 pt), margins 50pt top/bottom/left.
  const PAGE_WIDTH = 595;
  const PAGE_HEIGHT = 842;
  const START_Y = 790;
  const MIN_Y = 65;

  const pages: LineOp[][] = [];
  let currentPage: LineOp[] = [];
  let y = START_Y;

  for (const op of lines) {
    if (y - op.leading < MIN_Y && currentPage.length > 0) {
      pages.push(currentPage);
      currentPage = [];
      y = START_Y;
    }
    currentPage.push(op);
    y -= op.leading;
  }
  if (currentPage.length > 0) pages.push(currentPage);

  // Build PDF objects:
  // 1: Catalog, 2: Pages, 3: Helvetica (F1), 4: Helvetica-Bold (F2),
  // then pairs of (Page, ContentStream) for each page.
  const objects: string[] = [];
  const pageObjNums: number[] = [];
  const firstPageObj = 5;

  for (let i = 0; i < pages.length; i++) {
    pageObjNums.push(firstPageObj + i * 2);
  }

  objects.push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj');
  objects.push(
    `2 0 obj\n<< /Type /Pages /Kids [${pageObjNums.map((n) => `${n} 0 R`).join(' ')}] /Count ${pages.length} >>\nendobj`,
  );
  objects.push(
    '3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj',
  );
  objects.push(
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj',
  );

  pages.forEach((pageLines, pageIndex) => {
    const pageNum = firstPageObj + pageIndex * 2;
    const contentNum = pageNum + 1;
    const streamParts: string[] = ['BT'];
    let cursorY = START_Y;
    for (const op of pageLines) {
      if (op.text !== '') {
        streamParts.push(`/${op.font} ${op.size} Tf`);
        streamParts.push(`1 0 0 1 50 ${cursorY} Tm`);
        streamParts.push(`${pdfText(op.text)} Tj`);
      }
      cursorY -= op.leading;
    }
    // Page footer
    streamParts.push('/F1 8 Tf');
    streamParts.push(`1 0 0 1 50 36 Tm`);
    streamParts.push(
      `${pdfText(`Pagina ${pageIndex + 1} de ${pages.length}  |  Protocolo ${ticketTrackingCode}`)} Tj`,
    );
    streamParts.push('ET');
    const stream = streamParts.join('\n');
    const streamBytes = Buffer.byteLength(stream, 'latin1');

    objects.push(
      `${pageNum} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentNum} 0 R >>\nendobj`,
    );
    objects.push(
      `${contentNum} 0 obj\n<< /Length ${streamBytes} >>\nstream\n${stream}\nendstream\nendobj`,
    );
  });

  // Assemble PDF bytes with accurate byte offsets for xref table.
  const header = Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'latin1');
  const chunks: Buffer[] = [header];
  const offsets: number[] = [0];
  let offset = header.length;

  for (const obj of objects) {
    offsets.push(offset);
    const buf = Buffer.from(`${obj}\n`, 'latin1');
    chunks.push(buf);
    offset += buf.length;
  }

  const xrefStart = offset;
  const xrefLines = [`xref`, `0 ${objects.length + 1}`, '0000000000 65535 f '];
  for (let i = 1; i <= objects.length; i++) {
    xrefLines.push(`${String(offsets[i]).padStart(10, '0')} 00000 n `);
  }
  const trailer = [
    ...xrefLines,
    'trailer',
    `<< /Size ${objects.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefStart),
    '%%EOF\n',
  ].join('\n');
  chunks.push(Buffer.from(trailer, 'latin1'));

  return Buffer.concat(chunks);
}
