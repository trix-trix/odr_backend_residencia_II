import type { z } from 'zod';

/** A form field name mapped to the first thing wrong with it, in Portuguese. */
export type FieldErrors = Record<string, string>;

export type ValidationResult<T> = { data: T; errors: null } | { data: null; errors: FieldErrors };

function messageFor(issue: z.core.$ZodIssue): string {
  switch (issue.code) {
    case 'too_small':
      return issue.origin === 'string' || issue.origin === 'array'
        ? Number(issue.minimum) <= 1
          ? 'Preencha este campo.'
          : `Use pelo menos ${String(issue.minimum)} ${issue.origin === 'array' ? 'itens' : 'caracteres'}.`
        : 'Valor abaixo do mínimo.';
    case 'too_big':
      return issue.origin === 'string' || issue.origin === 'array'
        ? `Use no máximo ${String(issue.maximum)} ${issue.origin === 'array' ? 'itens' : 'caracteres'}.`
        : 'Valor acima do máximo.';
    case 'invalid_format':
      return issue.format === 'email' ? 'Informe um e-mail válido.' : 'Formato inválido.';
    case 'invalid_type':
      return 'Preencha este campo.';
    case 'invalid_value':
      return 'Escolha uma opção válida.';
    case 'custom':
      return issue.message ?? 'Valor inválido.';
    default:
      return 'Valor inválido.';
  }
}

/**
 * Checks form values against a contracts schema and reports the first problem
 * of each field in Portuguese. An issue with no field (a whole-object rule) is
 * filed under `_form`.
 */
export function validate<S extends z.ZodType>(
  schema: S,
  values: unknown,
): ValidationResult<z.infer<S>> {
  const result = schema.safeParse(values);
  if (result.success) {
    return { data: result.data, errors: null };
  }
  const errors: FieldErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path.length > 0 ? issue.path.map(String).join('.') : '_form';
    errors[field] ??= messageFor(issue);
  }
  return { data: null, errors };
}
