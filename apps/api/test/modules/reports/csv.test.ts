import { describe, expect, it } from 'vitest';

import {
  CSV_BOM,
  type TicketExportRow,
  escapeCsvCell,
  serializeTicketsCsv,
} from '../../../src/modules/reports/csv';

describe('reports CSV serializer', () => {
  it('escapes commas, double quotes, and newlines per RFC 4180', () => {
    expect(escapeCsvCell('Entrega, atrasada')).toBe('"Entrega, atrasada"');
    expect(escapeCsvCell('Produto "defeituoso"')).toBe('"Produto ""defeituoso"""');
    expect(escapeCsvCell('Linha 1\nLinha 2')).toBe('"Linha 1\nLinha 2"');
    expect(escapeCsvCell(null)).toBe('');
    expect(escapeCsvCell(undefined)).toBe('');
  });

  it('neutralizes spreadsheet formula-injection prefixes', () => {
    expect(escapeCsvCell('=CMD|\' /C calc\'!A0')).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell('+1+1')).toBe("'+1+1");
    expect(escapeCsvCell('-2+3')).toBe("'-2+3");
    expect(escapeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(escapeCsvCell('\t=1+1')).toBe("'\t=1+1");
    expect(escapeCsvCell('\r=1+1')).toBe('"\'\r=1+1"');
  });

  it('produces UTF-8 BOM, non-PII headers, and escaped ticket rows', () => {
    const rows: TicketExportRow[] = [
      {
        trackingCode: 'ABCD-EFGH-IJKL',
        type: 'RECLAMACAO',
        status: 'RESOLVED',
        priority: 'HIGH',
        categoryName: '=Cobrança, indevida',
        sectorName: 'Financeiro "Sul"',
        createdAt: '2026-11-01T10:00:00.000Z',
        firstRespondedAt: '2026-11-01T12:00:00.000Z',
        resolvedAt: '2026-11-02T15:00:00.000Z',
        closedAt: null,
      },
    ];

    const csv = serializeTicketsCsv(rows);
    expect(csv.startsWith(CSV_BOM)).toBe(true);
    const lines = csv.slice(1).split('\r\n');
    expect(lines[0]).toBe(
      'trackingCode,type,status,priority,categoryName,sectorName,createdAt,firstRespondedAt,resolvedAt,closedAt',
    );
    expect(lines[1]).toBe(
      'ABCD-EFGH-IJKL,RECLAMACAO,RESOLVED,HIGH,"\'=Cobrança, indevida","Financeiro ""Sul""",2026-11-01T10:00:00.000Z,2026-11-01T12:00:00.000Z,2026-11-02T15:00:00.000Z,',
    );
  });

  it('outputs only the header line for an empty dataset', () => {
    const csv = serializeTicketsCsv([]);
    expect(csv).toBe(
      `${CSV_BOM}trackingCode,type,status,priority,categoryName,sectorName,createdAt,firstRespondedAt,resolvedAt,closedAt\r\n`,
    );
  });
});
