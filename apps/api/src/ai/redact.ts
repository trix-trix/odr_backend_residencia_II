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
  // Cards and bank accounts: 13 to 19 digits, possibly grouped.
  [new RegExp(`${START}\\d(?:[ \\-]?\\d){12,18}${END}`, 'g'), '[NUMERO]'],
];

export interface Redaction {
  text: string;
  /** Whether anything was replaced, so a caller can tell the person. */
  redacted: boolean;
}

export function redact(text: string): Redaction {
  let result = text;
  for (const [pattern, replacement] of PATTERNS) {
    result = result.replace(pattern, replacement);
  }
  return { text: result, redacted: result !== text };
}

export const redactText = (text: string) => redact(text).text;

/** Whether free text carries anything `redact` would remove. */
export const containsPersonalData = (text: string) => redact(text).redacted;
