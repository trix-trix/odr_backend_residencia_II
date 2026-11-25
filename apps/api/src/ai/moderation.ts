import type { AiModerationResult, AiModerationStatus } from '@residencia/contracts';

import { containsPersonalData } from './redact';

// A local, deterministic first pass that runs whatever the provider. It is a placeholder for the
// moderation rules TODO.md still has to settle, not a content policy: it only catches threats,
// insults, shouting and personal data in free text, and the person always decides.

/** Lower case, without accents, so the word lists match however the text was typed. */
export function normalize(text: string): string {
  return text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

const THREATS = [
  /\bvou (te |lhe )?matar\b/,
  /\b(vou|vamos) (explodir|incendiar|quebrar tudo)\b/,
  /\bbomba\b/,
  /\bameaca de morte\b/,
  /\bvoce vai (morrer|se arrepender)\b/,
  /\b(vou|vamos) (agredir|bater)\b/,
];

const INSULTS = [
  'idiota',
  'imbecil',
  'otario',
  'otaria',
  'babaca',
  'palhaco',
  'vagabundo',
  'vagabunda',
  'merda',
  'porra',
  'caralho',
  'lixo de empresa',
  'bando de ladroes',
];

const ORDER: Record<AiModerationStatus, number> = { NONE: 0, CAUTION: 1, BLOCKED: 2 };

/** The stricter of several results, with every warning kept once. */
export function combineModeration(...results: AiModerationResult[]): AiModerationResult {
  let status: AiModerationStatus = 'NONE';
  const warnings: string[] = [];
  for (const result of results) {
    if (ORDER[result.status] > ORDER[status]) status = result.status;
    for (const warning of result.warnings) {
      if (!warnings.includes(warning)) warnings.push(warning);
    }
  }
  return { status, warnings: status === 'NONE' ? [] : warnings };
}

export function moderate(text: string): AiModerationResult {
  const plain = normalize(text);
  const warnings: string[] = [];
  let status: AiModerationStatus = 'NONE';

  if (THREATS.some((pattern) => pattern.test(plain))) {
    status = 'BLOCKED';
    warnings.push(
      'O texto contém ameaças ou violência. Reescreva-o relatando apenas os fatos antes de enviar.',
    );
  }
  if (INSULTS.some((word) => new RegExp(`\\b${word}\\b`).test(plain))) {
    if (status === 'NONE') status = 'CAUTION';
    warnings.push(
      'O texto contém palavras ofensivas. Uma linguagem respeitosa ajuda a resolver o caso mais rápido.',
    );
  }
  const letters = text.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 20 && letters === letters.toUpperCase()) {
    if (status === 'NONE') status = 'CAUTION';
    warnings.push('O texto está todo em letras maiúsculas, o que pode soar como grito.');
  }
  if (containsPersonalData(text)) {
    if (status === 'NONE') status = 'CAUTION';
    warnings.push(
      'O texto parece conter dados pessoais (CPF, e-mail, telefone ou número de cartão). Evite expô-los.',
    );
  }
  return { status, warnings };
}
