import {
  CreateTicketRequest,
  TICKET_DETAILS_MAX_LENGTH,
  TICKET_PROBLEM_MAX_LENGTH,
  type TicketType,
} from '@residencia/contracts';

import { errorMessages } from '@/lib/error-messages';
import { validate, type FieldErrors } from '@/lib/validate';

/** The screens of "Nova reclamação", in order. The AI review slots in after `problem` later. */
export const REGISTRATION_STEPS = ['problem', 'category', 'details', 'media', 'review'] as const;
export type RegistrationStep = (typeof REGISTRATION_STEPS)[number];

export const STEP_TITLES: Record<RegistrationStep, string> = {
  problem: 'Informar problema',
  category: 'Selecionar categoria',
  details: 'Adicionar detalhes',
  media: 'Anexar mídia',
  review: 'Revisar informação',
};

export const TICKET_TYPE_OPTIONS: readonly {
  value: TicketType;
  label: string;
  description: string;
}[] = [
  {
    value: 'RECLAMACAO',
    label: 'Reclamação',
    description:
      'Relate um problema com produto, serviço, cobrança ou atendimento para buscar uma solução.',
  },
  {
    value: 'DENUNCIA',
    label: 'Denúncia',
    description:
      'Reporte conduta irregular, prática abusiva ou descumprimento de normas para apuração.',
  },
];

/** What the form holds while the person types: every field is text, empty meaning "not given". */
export interface RegistrationValues {
  type: TicketType;
  categoryId: string;
  problem: string;
  details: string;
  incidentDate: string;
  involved: string;
  proposedSolution: string;
}

export const emptyRegistration: RegistrationValues = {
  type: 'RECLAMACAO',
  categoryId: '',
  problem: '',
  details: '',
  incidentDate: '',
  involved: '',
  proposedSolution: '',
};

export { TICKET_DETAILS_MAX_LENGTH, TICKET_PROBLEM_MAX_LENGTH };

/** Limits the API enforces on attachments, checked here too so a bad file is refused at once. */
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const ATTACHMENT_MAX_FILES = 20;
export const ATTACHMENT_ALLOWED_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
] as const;

/** Returns why a file cannot be attached, or null when it can. */
export function checkAttachment(
  file: { type: string; size: number },
  attachedCount: number,
): string | null {
  if (attachedCount >= ATTACHMENT_MAX_FILES) {
    return errorMessages.ATTACHMENT_LIMIT_EXCEEDED;
  }
  if (!(ATTACHMENT_ALLOWED_TYPES as readonly string[]).includes(file.type)) {
    return errorMessages.ATTACHMENT_TYPE_UNSUPPORTED;
  }
  if (file.size > ATTACHMENT_MAX_BYTES) {
    return errorMessages.ATTACHMENT_TOO_LARGE;
  }
  return null;
}

/** An incident cannot have happened after today; `incidentDate` is `AAAA-MM-DD`. */
function isFutureDate(isoDate: string, now: Date): boolean {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return isoDate > `${now.getFullYear()}-${month}-${day}`;
}

const blankToUndefined = (text: string) => (text.trim() === '' ? undefined : text.trim());

/** The request the API takes: text is trimmed and an empty field is left out. */
export function toCreateRequest(values: RegistrationValues): CreateTicketRequest {
  // The category step refuses an empty choice, so this only guards a caller that skipped it:
  // better a plain error than a ZodError reaching the screen.
  if (values.categoryId === '') throw new Error('Escolha uma categoria antes de enviar.');
  return CreateTicketRequest.parse({
    type: values.type,
    categoryId: values.categoryId,
    problem: values.problem,
    details: blankToUndefined(values.details),
    incidentDate: blankToUndefined(values.incidentDate),
    involved: blankToUndefined(values.involved),
    proposedSolution: blankToUndefined(values.proposedSolution),
  });
}

/** The first problem of each field on one step, in Portuguese; empty when the step is fine. */
export function validateStep(
  step: RegistrationStep,
  values: RegistrationValues,
  now: Date = new Date(),
): FieldErrors {
  switch (step) {
    case 'problem':
      return (
        validate(CreateTicketRequest.pick({ type: true, problem: true }), {
          type: values.type,
          problem: values.problem,
        }).errors ?? {}
      );
    case 'category':
      return values.categoryId === '' ? { categoryId: 'Escolha uma categoria.' } : {};
    case 'details': {
      const detailsSchema = CreateTicketRequest.pick({
        details: true,
        incidentDate: true,
        involved: true,
        proposedSolution: true,
      });
      const errors =
        validate(detailsSchema, {
          details: blankToUndefined(values.details),
          incidentDate: blankToUndefined(values.incidentDate),
          involved: blankToUndefined(values.involved),
          proposedSolution: blankToUndefined(values.proposedSolution),
        }).errors ?? {};
      const date = values.incidentDate.trim();
      if (!errors.incidentDate && date !== '' && isFutureDate(date, now)) {
        errors.incidentDate = errorMessages.INVALID_INCIDENT_DATE;
      }
      return errors;
    }
    case 'media':
    case 'review':
      return {};
  }
}

/** Every step's problems at once, with the first step that has one so the wizard can go back to it. */
export function validateAll(
  values: RegistrationValues,
  now: Date = new Date(),
): { errors: FieldErrors; firstInvalidStep: RegistrationStep | null } {
  const errors: FieldErrors = {};
  let firstInvalidStep: RegistrationStep | null = null;
  for (const step of REGISTRATION_STEPS) {
    const stepErrors = validateStep(step, values, now);
    if (Object.keys(stepErrors).length > 0) {
      Object.assign(errors, stepErrors);
      firstInvalidStep ??= step;
    }
  }
  return { errors, firstInvalidStep };
}

/** What every step screen receives: the values, this step's problems, and a way to change values. */
export interface StepProps {
  values: RegistrationValues;
  errors: FieldErrors;
  onChange: (patch: Partial<RegistrationValues>) => void;
}
