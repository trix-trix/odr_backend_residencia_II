/**
 * Reduces a CPF to its eleven digits, so formatting differences never block a
 * match. Returns null for anything that does not hold exactly eleven.
 */
export function normalizeCpf(cpf: string | null | undefined): string | null {
  if (cpf === null || cpf === undefined) {
    return null;
  }
  const digits = cpf.replace(/\D/g, '');
  return digits.length === 11 ? digits : null;
}
