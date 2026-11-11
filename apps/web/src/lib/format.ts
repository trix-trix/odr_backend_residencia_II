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
