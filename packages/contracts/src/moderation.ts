// Deterministic offensive-language and threat detection shared by the API and the web client.
// Both sides use the same rules so the registration wizard can block offending text before
// continuing and the API enforces the same gate on POST /api/tickets.

/** Lower case, without accents, so word lists match however the text was typed. */
export function normalizeModerationText(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const THREAT_PATTERNS: readonly RegExp[] = [
  /\bvou (te |lhe )?matar\b/,
  /\b(vou|vamos) (explodir|incendiar|quebrar tudo)\b/,
  /\bbomba\b/,
  /\bameaca de morte\b/,
  /\bvoce vai (morrer|se arrepender)\b/,
  /\b(vou|vamos) (agredir|bater)\b/,
];

const INSULT_TERMS: readonly string[] = [
  'idiota',
  'idiotas',
  'imbecil',
  'imbecis',
  'otario',
  'otaria',
  'otarios',
  'otarias',
  'babaca',
  'babacas',
  'palhaco',
  'palhaca',
  'vagabundo',
  'vagabunda',
  'vagabundos',
  'vagabundas',
  'merda',
  'porra',
  'caralho',
  'filho da puta',
  'filha da puta',
  'fdp',
  'arrombado',
  'arrombada',
  'desgracado',
  'desgracada',
  'safado',
  'safada',
  'canalha',
  'pilantra',
  'cretino',
  'cretina',
  'vai se foder',
  'vsf',
  'lixo de empresa',
  'bando de ladroes',
];

const INSULT_PATTERNS: readonly RegExp[] = INSULT_TERMS.map((term) => new RegExp(`\\b${term}\\b`));

export const THREAT_WARNING =
  'O texto contém ameaças ou violência. Reescreva-o relatando apenas os fatos antes de enviar.';
export const INSULT_WARNING =
  'O texto contém palavras ofensivas. Uma linguagem respeitosa ajuda a resolver o caso mais rápido.';

export interface OffensiveLanguageCheck {
  hasThreats: boolean;
  hasInsults: boolean;
  /** True when the text must not proceed as written (threats or insults). */
  hasOffense: boolean;
  warnings: string[];
}

export function detectOffensiveLanguage(text: string): OffensiveLanguageCheck {
  const plain = normalizeModerationText(text);
  const hasThreats = THREAT_PATTERNS.some((pattern) => pattern.test(plain));
  const hasInsults = INSULT_PATTERNS.some((pattern) => pattern.test(plain));
  const warnings: string[] = [];
  if (hasThreats) warnings.push(THREAT_WARNING);
  if (hasInsults) warnings.push(INSULT_WARNING);
  return {
    hasThreats,
    hasInsults,
    hasOffense: hasThreats || hasInsults,
    warnings,
  };
}

/**
 * Strips known offensive terms while preserving the rest of the consumer's factual report.
 * Used by the deterministic mock assistant so applying its suggestion produces clean text.
 */
export function sanitizeOffensiveLanguage(text: string): string {
  // Replace multi-word phrases first, then single words, matching accented variants too.
  const sortedTerms = [...INSULT_TERMS].sort((a, b) => b.length - a.length);
  let cleaned = text;
  for (const term of sortedTerms) {
    // Build a regex that matches each ASCII letter or its accented equivalents in Portuguese.
    const pattern = term
      .split('')
      .map((ch) => {
        switch (ch) {
          case 'a':
            return '[aáàâãä]';
          case 'e':
            return '[eéèêë]';
          case 'i':
            return '[iíìîï]';
          case 'o':
            return '[oóòôõö]';
          case 'u':
            return '[uúùûü]';
          case 'c':
            return '[cç]';
          case ' ':
            return '\\s+';
          default:
            return ch;
        }
      })
      .join('');
    cleaned = cleaned.replace(new RegExp(`(?<!\\p{L})${pattern}(?!\\p{L})`, 'giu'), '');
  }
  return cleaned
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:])\s*([,.;:])+/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,.;:-]+/, '')
    .trim();
}
