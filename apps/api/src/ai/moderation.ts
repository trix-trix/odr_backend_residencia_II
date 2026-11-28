import {
  type AiModerationResult,
  type AiModerationStatus,
  detectOffensiveLanguage,
  normalizeModerationText,
} from '@residencia/contracts';

import { containsPersonalData } from './redact';

// A local, deterministic first pass that runs whatever the provider. Threats and insults come
// from the shared contracts rules so the registration wizard and POST /api/tickets enforce the
// exact same offensive-language gate.

/** Lower case, without accents, so the word lists match however the text was typed. */
export function normalize(text: string): string {
  return normalizeModerationText(text);
}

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
  const offense = detectOffensiveLanguage(text);
  const warnings: string[] = [...offense.warnings];
  let status: AiModerationStatus = 'NONE';

  if (offense.hasThreats) {
    status = 'BLOCKED';
  } else if (offense.hasInsults) {
    status = 'CAUTION';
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
