import type { AiReplyTone, AiSentiment, CompanyAiProvider } from '@residencia/contracts';

export const companyAiProviderLabels: Record<CompanyAiProvider, string> = {
  openai: 'OpenAI',
  gemini: 'Google Gemini',
  anthropic: 'Anthropic (Claude)',
};

export const replyToneLabels: Record<AiReplyTone, string> = {
  EMPATHETIC: 'Empático',
  FORMAL: 'Formal',
  OBJECTIVE: 'Objetivo',
};

export const sentimentLabels: Record<AiSentiment, string> = {
  CALM: 'Tranquilo',
  FRUSTRATED: 'Frustrado',
  URGENT: 'Urgente',
};

/** Shown with every AI result: a person reviews it before it counts for anything. */
export const AI_REVIEW_NOTICE =
  'Gerado por IA a partir dos dados do caso, sem dados pessoais. Pode conter erros: revise antes de usar.';
