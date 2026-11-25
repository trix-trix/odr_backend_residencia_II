// LGPD: personal data a consumer or employee typed into free text is replaced before the text
// leaves for an external model. Patterns only match whole runs of digits (separators allowed), so
// a CPF is never found inside a longer number. The order matters: the more specific shapes go
// first, and what one replaces cannot match the next.

const START = String.raw`(?<![\d][ .\-/]?)`;
const END = String.raw`(?![ .\-/]?\d)`;

const PATTERNS: readonly (readonly [RegExp, string])[] = [
  [/[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/gu, '[EMAIL]'],
  // The código de acompanhamento: an identifier, kept out of prompts anyway.
  [/\b[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}-[2-9A-HJKMNP-TV-Z]{4}\b/g, '[CODIGO]'],
  [new RegExp(`${START}\\d{2}\\.?\\d{3}\\.?\\d{3}/?\\d{4}-?\\d{2}${END}`, 'g'), '[CNPJ]'],
  [new RegExp(`${START}\\d{3}\\.?\\d{3}\\.?\\d{3}-?\\d{2}${END}`, 'g'), '[CPF]'],
  // +55 (11) 98765-4321, (11) 3333-4444, 11 987654321, 98765-4321.
  [
    new RegExp(
      `${START}(?:\\+?55[ ]?)?(?:\\(?\\d{2}\\)?[ ]?)?9?[ ]?\\d{4}[ \\-]?\\d{4}${END}`,
      'g',
    ),
    '[TELEFONE]',
  ],
  // Cards and bank accounts: 13 to 19 digits, possibly grouped with spaces, hyphens or periods.
  [new RegExp(`${START}\\d(?:[ .\\-]?\\d){12,18}${END}`, 'g'), '[NUMERO]'],
];

const NAME_CONNECTORS = new Set(['das', 'dos', 'del', 'van', 'von']);
const PLACEHOLDER_TOKENS = new Set([
  'email',
  'codigo',
  'cnpj',
  'cpf',
  'telefone',
  'numero',
  'nome',
]);

function nameCandidates(knownNames: readonly string[]): string[] {
  const candidates = new Set<string>();
  for (const raw of knownNames) {
    const trimmed = raw.trim().replace(/\s+/g, ' ');
    if (!trimmed) continue;
    candidates.add(trimmed);
    for (const part of trimmed.split(' ')) {
      const normalized = part.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
      if (
        part.length >= 3 &&
        !NAME_CONNECTORS.has(normalized) &&
        !PLACEHOLDER_TOKENS.has(normalized)
      ) {
        candidates.add(part);
      }
    }
  }
  return [...candidates].sort((a, b) => b.length - a.length);
}

const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface Redaction {
  text: string;
  /** Whether anything was replaced, so a caller can tell the person. */
  redacted: boolean;
}

export function redact(text: string, knownNames: readonly string[] = []): Redaction {
  let result = text;
  for (const [pattern, replacement] of PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  const names = nameCandidates(knownNames);
  if (names.length > 0) {
    const pattern = new RegExp(
      `(?<!\\p{L})(?:${names.map(escapeRegExp).join('|')})(?!\\p{L})`,
      'giu',
    );
    result = result.replace(pattern, '[NOME]');
  }
  return { text: result, redacted: result !== text };
}

export const redactText = (text: string, knownNames?: readonly string[]) =>
  redact(text, knownNames).text;

/** Whether free text carries anything `redact` would remove. */
export const containsPersonalData = (text: string) => redact(text).redacted;
