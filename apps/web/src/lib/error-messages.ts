import type { ErrorCode } from '@residencia/contracts';

const AI_REVIEW_UNAVAILABLE =
  'Não conseguimos revisar seu relato agora. Você pode enviá-lo assim mesmo: ele será analisado por uma pessoa e aparecerá como não filtrado.';

const NOT_FOUND_TEXT =
  'Não encontramos o que você procura ou ele não está mais disponível. Volte e tente novamente.';

export const errorMessages: Record<ErrorCode, string> = {
  INVALID_REQUEST:
    'Não foi possível processar sua solicitação. Confira os campos e tente novamente.',
  INVALID_EMAIL: 'Informe um e-mail válido.',
  REPORT_TOO_LONG:
    'Seu relato ficou muito longo. Resuma até 10.000 caracteres ou envie detalhes como anexo.',
  INVALID_TICKET_TYPE: 'Escolha se você quer registrar uma reclamação ou uma denúncia.',
  SESSION_EXPIRED: 'Sua sessão expirou. Entre novamente para continuar de onde parou.',
  INVALID_CREDENTIALS: 'E-mail ou senha incorretos. Confira os dados e tente novamente.',
  INVALID_ACCESS_KEY:
    'Chave de acesso não encontrada. Confira os caracteres. Por segurança, não é possível recuperar uma chave perdida.',
  FORBIDDEN: 'Você não tem permissão para fazer isso.',
  INVALID_CSRF_TOKEN: 'Sua sessão expirou. Entre novamente para continuar.',
  RESOURCE_NOT_FOUND: NOT_FOUND_TEXT,
  INVALID_STATE: 'Essa ação não é possível no estado atual. Atualize a página e tente de novo.',
  DUPLICATE_SUBMISSION: 'Este registro já foi enviado.',
  AGREEMENT_NOT_PENDING: 'Este acordo não aceita mais respostas.',
  EMAIL_ALREADY_REGISTERED:
    'Não foi possível concluir o cadastro com esse e-mail. Tente outro ou entre na sua conta.',
  ACCEPTANCE_ALREADY_RECORDED: 'Você já registrou sua resposta neste acordo.',
  SURVEY_ALREADY_ANSWERED: 'Você já respondeu a esta pesquisa.',
  VERSION_CONFLICT:
    'Outra pessoa alterou isto antes de você. Atualize a página para ver a versão mais recente.',
  AGREEMENT_EXPIRED: 'O prazo para aceitar este acordo terminou.',
  EXPIRED_LINK: 'Não foi possível abrir o arquivo. Atualize a página e tente de novo.',
  ATTACHMENT_TOO_LARGE:
    'O arquivo passa do limite de 10 MB. Reduza o tamanho ou envie outro arquivo.',
  ATTACHMENT_TYPE_UNSUPPORTED:
    'Esse formato de arquivo não é aceito. Formatos permitidos: JPEG, PNG, WebP e PDF.',
  EMPTY_REPORT: 'Descreva o que aconteceu para continuar.',
  INVALID_CATEGORY: 'Essa categoria não está disponível. Escolha outra ou selecione Outros.',
  WEAK_PASSWORD: 'Escolha uma senha com pelo menos 12 caracteres e que não seja muito comum.',
  REASON_REQUIRED: 'Informe o motivo para continuar.',
  JUSTIFICATION_REQUIRED: 'Informe a justificativa para continuar.',
  AI_ITERATION_LIMIT: 'Você atingiu o limite de 3 sugestões. Escolha qual versão enviar.',
  IDEMPOTENCY_KEY_REUSED: 'Não foi possível enviar. Recarregue a página e tente de novo.',
  TERMS_HASH_MISMATCH: 'Os termos foram atualizados. Leia a nova versão antes de aceitar.',
  ATTACHMENT_REQUIRED: 'Esta categoria exige pelo menos um anexo.',
  ATTACHMENT_CORRUPTED: 'Não foi possível ler esse arquivo. Verifique-o e tente enviar de novo.',
  ATTACHMENT_LIMIT_EXCEEDED: 'Você pode anexar até 20 arquivos. Remova um para adicionar outro.',
  REQUIRED_FIELD_BY_CATEGORY: 'Preencha os campos que esta categoria exige.',
  COMPANY_UNAVAILABLE: 'Esta empresa não está disponível para novos registros.',
  INVALID_INCIDENT_DATE: 'A data do ocorrido não pode estar no futuro.',
  REPORTED_EMPLOYEE_INVALID: 'Não foi possível identificar a pessoa informada.',
  INVALID_REPORTS_SECTOR: 'Escolha um setor válido para as denúncias.',
  RATE_LIMIT_EXCEEDED:
    'Você fez muitas solicitações em pouco tempo. Aguarde alguns instantes e tente de novo.',
  AI_QUOTA_EXCEEDED:
    'No momento não conseguimos revisar seu texto. Você pode enviá-lo agora e ele será analisado por uma pessoa.',
  INTERNAL_ERROR: 'Algo deu errado do nosso lado. Tente novamente.',
  AI_INVALID_OUTPUT: AI_REVIEW_UNAVAILABLE,
  AI_UNAVAILABLE: AI_REVIEW_UNAVAILABLE,
  AI_TIMEOUT: AI_REVIEW_UNAVAILABLE,
  REQUEST_TIMEOUT: 'A operação demorou mais que o esperado. Tente novamente.',
  SERVICE_UNAVAILABLE:
    'O serviço está temporariamente indisponível. Tente novamente em alguns minutos.',
  AUDIT_UNAVAILABLE: 'Não foi possível liberar o acesso agora.',
  STORAGE_UNAVAILABLE:
    'Não foi possível enviar o arquivo agora. Seu relato foi mantido: tente anexar novamente em instantes.',
  MAINTENANCE_MODE: 'A plataforma está em manutenção. Volte em instantes.',
};

export const statusMessages: Record<number, string> = {
  400: errorMessages.INVALID_REQUEST,
  401: errorMessages.SESSION_EXPIRED,
  403: errorMessages.FORBIDDEN,
  404: errorMessages.RESOURCE_NOT_FOUND,
  409: errorMessages.INVALID_STATE,
  413: errorMessages.ATTACHMENT_TOO_LARGE,
  415: errorMessages.ATTACHMENT_TYPE_UNSUPPORTED,
  429: errorMessages.RATE_LIMIT_EXCEEDED,
  503: errorMessages.SERVICE_UNAVAILABLE,
};

export type ErrorLike = { status?: number; code?: ErrorCode; correlationId?: string };

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === 'string' && Object.hasOwn(errorMessages, value);
}

const GENERIC_FAILURE = 'Algo deu errado. Tente novamente.';
/**
 * Text for a failed call. `fallback` names the action that failed and is used
 * when the error carries no better message of its own: a 404, an unknown code
 * or a status without a text. A 401 always reads as an expired session.
 */
export function messageForError(error: unknown, fallback?: string): string {
  if (typeof error !== 'object' || error === null) return fallback ?? GENERIC_FAILURE;

  const status = 'status' in error ? error.status : undefined;
  const code = 'code' in error ? error.code : undefined;
  const correlationId = 'correlationId' in error ? error.correlationId : undefined;

  // A 404 says only that something is missing; the action tells the user more.
  if (status === 404 && (code === undefined || code === 'RESOURCE_NOT_FOUND')) {
    return fallback ?? NOT_FOUND_TEXT;
  }

  let message: string | undefined;
  let isInternal = false;
  if (isErrorCode(code)) {
    message = errorMessages[code];
    isInternal = code === 'INTERNAL_ERROR';
  } else if (typeof status === 'number') {
    if (Object.hasOwn(statusMessages, status)) {
      message = statusMessages[status];
    } else if (status >= 500) {
      message = errorMessages.INTERNAL_ERROR;
      isInternal = true;
    }
  }

  if (message === undefined) return fallback ?? GENERIC_FAILURE;
  if (isInternal && typeof correlationId === 'string') {
    return `${message} Se continuar, informe o código de suporte: ${correlationId}.`;
  }
  return message;
}
