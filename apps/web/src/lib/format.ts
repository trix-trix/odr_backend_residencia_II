import { format, isValid, parseISO } from 'date-fns';
import { ptBR } from 'date-fns/locale';

const EMPTY = '—';
const KB = 1024;
const MB = 1024 * 1024;

function parseValidDate(iso: string): Date | null {
  const date = parseISO(iso);
  return isValid(date) ? date : null;
}

export function formatDate(iso: string): string {
  const date = parseValidDate(iso);
  return date ? format(date, 'dd/MM/yyyy', { locale: ptBR }) : EMPTY;
}

export function formatDateTime(iso: string): string {
  const date = parseValidDate(iso);
  return date ? format(date, 'dd/MM/yyyy HH:mm', { locale: ptBR }) : EMPTY;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    return EMPTY;
  }
  if (bytes < KB) {
    return `${bytes} B`;
  }
  if (bytes < MB) {
    return `${(bytes / KB).toFixed(1).replace('.', ',')} KB`;
  }
  return `${(bytes / MB).toFixed(1).replace('.', ',')} MB`;
}

export function formatCpfCnpj(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : EMPTY;
}

const DAY_MS = 86_400_000;

/** How long until a deadline, in whole days: "vence hoje", "vence em 3 dias", "venceu". */
export function formatCountdown(iso: string, now: number = Date.now()): string {
  const remaining = Date.parse(iso) - now;
  if (remaining <= 0) return 'venceu';
  const days = Math.floor(remaining / DAY_MS);
  if (days === 0) return 'vence hoje';
  if (days === 1) return 'vence amanhã';
  return `vence em ${days} dias`;
}
