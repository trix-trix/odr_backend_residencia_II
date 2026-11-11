import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';
import type { FieldErrors } from '@/lib/validate';

export interface FormFailure {
  /** The message for the whole form, always in Portuguese. */
  message: string;
  /** Field-level problems the server reported; empty when it named none. */
  fieldErrors: FieldErrors;
}

/** Turns whatever a failed submit threw into what a form shows. */
export function toFormFailure(error: unknown, fallback: string): FormFailure {
  return {
    message: messageForError(error, fallback),
    fieldErrors: error instanceof ApiRequestError ? error.fieldErrors : {},
  };
}
