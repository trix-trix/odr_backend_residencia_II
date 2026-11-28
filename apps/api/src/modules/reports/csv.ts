/** UTF-8 BOM so spreadsheet tools (Excel) detect UTF-8 encoding automatically. */
export const CSV_BOM = '\uFEFF';

/** Maximum rows allowed in a single synchronous CSV export. */
export const CSV_EXPORT_MAX_ROWS = 10_000;

export interface TicketExportRow {
  trackingCode: string;
  type: string;
  status: string;
  priority: string | null;
  categoryName: string;
  sectorName: string | null;
  createdAt: string;
  firstRespondedAt: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
}

const CSV_HEADERS = [
  'trackingCode',
  'type',
  'status',
  'priority',
  'categoryName',
  'sectorName',
  'createdAt',
  'firstRespondedAt',
  'resolvedAt',
  'closedAt',
] as const;

// Characters that spreadsheet applications interpret as formulas or control prefixes.
const FORMULA_PREFIX = /^[=+\-@\t\r]/;

/**
 * Formats a single CSV cell according to RFC 4180 and neutralizes spreadsheet
 * formula-injection prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).
 */
export function escapeCsvCell(value: string | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }
  const safe = FORMULA_PREFIX.test(value) ? `'${value}` : value;
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Serializes LGPD-safe ticket rows into an RFC 4180 CSV string prefixed with a UTF-8 BOM.
 * Contains zero consumer PII (no name, email, CPF, or free-text details).
 */
export function serializeTicketsCsv(rows: readonly TicketExportRow[]): string {
  const lines = [
    CSV_HEADERS.join(','),
    ...rows.map((row) =>
      [
        row.trackingCode,
        row.type,
        row.status,
        row.priority,
        row.categoryName,
        row.sectorName,
        row.createdAt,
        row.firstRespondedAt,
        row.resolvedAt,
        row.closedAt,
      ]
        .map(escapeCsvCell)
        .join(','),
    ),
  ];
  return `${CSV_BOM}${lines.join('\r\n')}\r\n`;
}
