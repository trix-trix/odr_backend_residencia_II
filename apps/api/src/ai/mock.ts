import {
  type AiReplyTone,
  type AiSentiment,
  COMPLAINT_ASSIST_REQUEST_MAX_LENGTH,
  type ComplaintAssistResponse,
  MESSAGE_MAX_LENGTH,
  TICKET_PROBLEM_MAX_LENGTH,
  type TicketAiReplyDraftResponse,
  type TicketAiSummaryResponse,
  type TicketStatus,
  type TicketType,
  sanitizeOffensiveLanguage,
} from '@residencia/contracts';

import { combineModeration, moderate, normalize } from './moderation';
import { redactText } from './redact';
import type { AiCategory, AiClient, ComplaintAssistInput, TicketContext } from './types';

// A deterministic stand-in for a model, in Brazilian Portuguese, for development, demos and tests.
// Nothing leaves the process, so it reads the text as typed.

const STOPWORDS = new Set(
  'para pela pelo pelas pelos como mais mesmo mesma essa esse isso esta este isto aquele aquela uma umas uns com sem que qual quando onde porque pois entao sobre ainda tambem minha meu meus minhas nossa nosso voce voces eles elas fiz foi foram estou estava tenho tinha seja sido fazer feito muito muita todo toda todos todas dia dias desde depois antes apenas'.split(
    ' ',
  ),
);

/** Lower-case word stems without accents: the first five letters of words of four or more. */
function stems(text: string): Set<string> {
  const words = normalize(text).match(/\p{L}{4,}/gu) ?? [];
  return new Set(words.filter((word) => !STOPWORDS.has(word)).map((word) => word.slice(0, 5)));
}

/** The enabled category whose name and description share the most stems with the text. */
export function matchCategory(
  text: string,
  categories: readonly AiCategory[],
): AiCategory | undefined {
  const wanted = stems(text);
  let best: { category: AiCategory; score: number } | undefined;
  for (const category of categories) {
    const own = stems(`${category.name} ${category.description ?? ''}`);
    // The name counts twice: it is what the company chose to call the case.
    const named = stems(category.name);
    let score = 0;
    for (const stem of own) {
      if (wanted.has(stem)) score += named.has(stem) ? 2 : 1;
    }
    if (score > 0 && (!best || score > best.score)) best = { category, score };
  }
  return best?.category;
}

const DENUNCIA_TERMS = [
  /\bdenunci/,
  /\bfraud/,
  /\bgolpe/,
  /\bassedi/,
  /\bcorrup/,
  /\bpropina/,
  /\bdiscrimina/,
  /\bilega/,
  /\bcrime/,
  /\bsuborn/,
  /\btrabalho infantil/,
];

export function classifyType(text: string): TicketType {
  const plain = normalize(text);
  return DENUNCIA_TERMS.some((term) => term.test(plain)) ? 'DENUNCIA' : 'RECLAMACAO';
}

const capitalize = (text: string) => text.charAt(0).toLocaleUpperCase('pt-BR') + text.slice(1);

/** Clearer text: tidy spaces and punctuation, no shouting, sentences capitalised and ended. */
export function polish(text: string, maxLength: number): string {
  let result = text.replace(/\s+/g, ' ').trim();
  const letters = result.replace(/[^\p{L}]/gu, '');
  if (letters.length >= 10 && letters === letters.toUpperCase()) {
    result = result.toLocaleLowerCase('pt-BR');
  }
  result = result
    .replace(/([!?.])\1+/g, '$1')
    .replace(/\s+([,.;:!?])/g, '$1')
    .replace(/([,.;:!?])(?=\p{L})/gu, '$1 ')
    .replace(
      /(^|[.!?]\s+)(\p{Ll})/gu,
      (_match, start: string, letter: string) => `${start}${letter.toLocaleUpperCase('pt-BR')}`,
    );
  result = capitalize(result);
  if (result !== '' && !/[.!?]$/.test(result)) result += '.';
  if (result.length > maxLength) result = `${result.slice(0, maxLength - 1).trimEnd()}…`;
  return result;
}

const MONTHS =
  /\b(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|ontem|hoje|semana|mes passado)\b/;

function reportNotes(problem: string, request: string | undefined): string[] {
  const plain = normalize(problem);
  const notes: string[] = [];
  if (problem.trim().length < 40) {
    notes.push('Descreva com mais detalhes o que aconteceu, para quem for analisar o caso.');
  }
  if (!/\d{1,2}\/\d{1,2}/.test(plain) && !MONTHS.test(plain)) {
    notes.push('Informe quando o problema aconteceu (data aproximada).');
  }
  if (!/r\$|\d/.test(plain)) {
    notes.push('Se houver valores, números de pedido ou protocolos, informe-os.');
  }
  if (!request?.trim()) {
    notes.push('Diga qual solução você espera da empresa.');
  }
  return notes;
}

function cleanAndPolish(text: string, maxLength: number, fallback: string): string {
  const sanitized = sanitizeOffensiveLanguage(text);
  const base = sanitized !== '' ? sanitized : fallback;
  return polish(base, maxLength);
}

function complaintAssist(input: ComplaintAssistInput): ComplaintAssistResponse {
  const text = `${input.problem} ${input.request ?? ''}`;
  const moderation = combineModeration(moderate(input.problem), moderate(input.request ?? ''));
  const category = matchCategory(text, input.categories);
  // Blocked text (threats) is not rewritten: the person has to decide what to say.
  // Insults are stripped from the suggestion so applying it produces respectful, clean text.
  const blocked = moderation.status === 'BLOCKED';
  const request = input.request?.trim();
  return {
    improvedProblem: blocked
      ? input.problem
      : cleanAndPolish(
          input.problem,
          TICKET_PROBLEM_MAX_LENGTH,
          'Relato de insatisfação com o atendimento ou serviço prestado.',
        ),
    improvedRequest: request
      ? blocked
        ? request
        : cleanAndPolish(
            request,
            COMPLAINT_ASSIST_REQUEST_MAX_LENGTH,
            'Solicito a análise e solução adequada para o problema relatado.',
          )
      : null,
    suggestedCategoryId: category?.id ?? null,
    suggestedCategoryName: category?.name ?? null,
    suggestedTicketType: classifyType(text),
    moderation,
    notes: reportNotes(input.problem, request),
  };
}

const STATUS_TEXT: Record<TicketStatus, string> = {
  SUBMITTED: 'registrado e aguardando triagem',
  ROUTED: 'encaminhado a um setor',
  IN_SERVICE: 'em atendimento',
  IN_NEGOTIATION: 'em negociação',
  IN_MEDIATION: 'em mediação',
  RESOLVED: 'resolvido',
  CLOSED: 'encerrado',
};

const TYPE_TEXT: Record<TicketType, string> = { RECLAMACAO: 'Reclamação', DENUNCIA: 'Denúncia' };

const URGENT =
  /\b(urgent|imediat|hoje mesmo|prazo|vence|saude|hospital|remedio|risco|cortad|nao aguento)/;
const FRUSTRATED =
  /\b(absurd|revolt|pessim|descaso|de novo|novamente|nunca|ninguem|cansad|indignad|vergonha|insatisf)/;

const formatDate = (date: Date) =>
  date.toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' });

// What the mock quotes back is redacted too, so a summary or draft never repeats personal data.
function firstSentence(text: string, max = 160, knownNames?: readonly string[]): string {
  const sentence =
    redactText(text, knownNames)
      .replace(/\s+/g, ' ')
      .trim()
      .split(/(?<=[.!?])\s/)[0] ?? '';
  return sentence.length > max ? `${sentence.slice(0, max - 1).trimEnd()}…` : sentence;
}

function consumerText(context: TicketContext): string {
  return [
    context.problem,
    context.details ?? '',
    ...context.messages.filter((m) => m.authorKind === 'CONSUMER').map((m) => m.content),
  ].join(' ');
}

/** Whether the consumer spoke last and nobody from the company has answered since. */
const awaitingStaff = (context: TicketContext) =>
  context.messages.at(-1)?.authorKind === 'CONSUMER';

export function sentimentOf(context: TicketContext): AiSentiment {
  const plain = normalize(consumerText(context));
  if (context.priority === 'HIGH' || URGENT.test(plain)) return 'URGENT';
  const unanswered = context.messages
    .slice()
    .reverse()
    .findIndex((m) => m.authorKind !== 'CONSUMER');
  const consumerStreak = unanswered === -1 ? context.messages.length : unanswered;
  if (FRUSTRATED.test(plain) || /!{2,}/.test(consumerText(context)) || consumerStreak >= 3) {
    return 'FRUSTRATED';
  }
  return 'CALM';
}

export function nextStep(context: TicketContext): string {
  if (context.status === 'CLOSED') return 'Nenhuma ação pendente: o caso está encerrado.';
  if (context.status === 'RESOLVED') {
    return 'Acompanhar a pesquisa de satisfação do consumidor e encerrar o caso.';
  }
  if (context.mediationStatus === 'FORWARDED') {
    return 'Aceitar ou recusar a mediação encaminhada, registrando a justificativa se recusar.';
  }
  if (context.mediationStatus === 'AGREEMENT_PENDING') {
    return 'Acompanhar o aceite do acordo proposto pelas partes.';
  }
  if (awaitingStaff(context)) return 'Responder à última mensagem do consumidor.';
  switch (context.status) {
    case 'SUBMITTED':
      return 'Fazer a triagem: definir a prioridade e encaminhar o chamado ao setor responsável.';
    case 'ROUTED':
      return 'Atribuir o chamado a um mediador do setor.';
    case 'IN_SERVICE':
      return context.messages.some((m) => m.authorKind === 'EMPLOYEE')
        ? 'Definir como o caso será resolvido: negociação, mediação ou outra solução.'
        : 'Enviar a primeira resposta ao consumidor, confirmando o recebimento e os próximos passos.';
    case 'IN_NEGOTIATION':
      return 'Apresentar uma proposta ao consumidor e registrar a resolução quando houver acordo.';
    case 'IN_MEDIATION':
      return 'Conduzir a mediação e registrar o acordo ou a ausência de acordo.';
  }
}

function summarize(context: TicketContext): TicketAiSummaryResponse {
  const names = context.knownNames;
  const staffReplies = context.messages.filter((m) => m.authorKind === 'EMPLOYEE').length;
  const consumerMessages = context.messages.filter((m) => m.authorKind === 'CONSUMER').length;
  const keyPoints = [`Problema relatado: ${firstSentence(context.problem, 160, names)}`];
  if (context.details) keyPoints.push(`Detalhes: ${firstSentence(context.details, 160, names)}`);
  if (context.proposedSolution) {
    keyPoints.push(`O consumidor pede: ${firstSentence(context.proposedSolution, 160, names)}`);
  }
  keyPoints.push(
    `Conversa: ${consumerMessages} mensagem(ns) do consumidor e ${staffReplies} resposta(s) da empresa.`,
  );
  if (context.mediationStatus) keyPoints.push('Há uma mediação registrada para este caso.');
  const latest = context.events.at(-1);
  if (latest?.note) {
    keyPoints.push(`Última observação no andamento: ${firstSentence(latest.note, 160, names)}`);
  }

  return {
    summary:
      `${TYPE_TEXT[context.type]} na categoria “${redactText(context.categoryName, names)}”, ` +
      `aberta em ${formatDate(context.createdAt)} e atualmente ${STATUS_TEXT[context.status]}. ` +
      `O consumidor relata: ${firstSentence(context.problem, 200, names)}`,
    keyPoints,
    suggestedNextStep: nextStep(context),
    sentiment: sentimentOf(context),
  };
}

function quoted(text: string, max = 120, knownNames?: readonly string[]): string {
  const clean = redactText(text, knownNames)
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[.!?]+$/, '');
  return `“${clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean}”`;
}

function replyDraft(context: TicketContext, tone: AiReplyTone): TicketAiReplyDraftResponse {
  const names = context.knownNames;
  const subject = quoted(context.problem, 120, names);
  const request = context.proposedSolution
    ? ` Registramos o seu pedido: ${quoted(context.proposedSolution, 120, names)}.`
    : '';
  const question = context.messages
    .filter((m) => m.authorKind === 'CONSUMER')
    .at(-1)
    ?.content.includes('?')
    ? ' Sobre a sua última pergunta, vamos verificar e responder com precisão.'
    : '';
  let draft: string;
  switch (tone) {
    case 'EMPATHETIC':
      draft =
        `Olá! Sentimos muito pelo transtorno com ${subject}. Entendemos como essa situação é ` +
        `desgastante e queremos ajudar a resolvê-la.${request}${question} Estamos analisando o seu ` +
        'caso com atenção e voltaremos a falar com você por esta conversa assim que tivermos uma ' +
        'atualização. Se tiver comprovantes ou documentos, pode enviá-los por aqui. Conte com a gente.';
      break;
    case 'FORMAL':
      draft =
        `Prezado(a) consumidor(a),\n\nAcusamos o recebimento da sua manifestação referente a ` +
        `${subject}.${request}${question} Informamos que o caso encontra-se em análise pela equipe ` +
        'responsável e que o retorno será registrado nesta conversa. Caso disponha de documentos ' +
        'que comprovem o ocorrido, solicitamos que os anexe a esta mensagem.\n\nAtenciosamente,\n' +
        'Equipe de atendimento';
      break;
    case 'OBJECTIVE':
      draft =
        `Olá. Recebemos sua ${TYPE_TEXT[context.type].toLowerCase()} sobre ${subject}.${request}${question} Próximo passo: ` +
        'nossa equipe vai analisar o caso e responder por esta conversa. Se tiver comprovantes, ' +
        'envie-os aqui para agilizar a análise.';
      break;
  }
  const consumerModeration = moderate(consumerText(context));
  const notice =
    consumerModeration.status === 'NONE'
      ? { status: 'NONE' as const, warnings: [] }
      : {
          status: 'CAUTION' as const,
          warnings: [
            'As mensagens do consumidor contêm termos sensíveis; revise o rascunho e mantenha o tom profissional.',
          ],
        };
  return {
    draft: draft.slice(0, MESSAGE_MAX_LENGTH),
    moderation: combineModeration(moderate(draft), notice),
  };
}

export function mockAiClient(): AiClient {
  return {
    provider: 'mock',
    enabled: true,
    complaintAssist: (input) => Promise.resolve(complaintAssist(input)),
    summarize: (context) => Promise.resolve(summarize(context)),
    replyDraft: (context, tone) => Promise.resolve(replyDraft(context, tone)),
  };
}
