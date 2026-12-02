import { endOfDay, parseISO, startOfDay } from 'date-fns';
import type { DashboardQuery } from '@residencia/contracts';

const EMPTY = '—';
const SECONDS_PER_MINUTE = 60;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const SECONDS_PER_HOUR = SECONDS_PER_MINUTE * MINUTES_PER_HOUR;

export function formatDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds < 0) {
    return EMPTY;
  }

  const totalSeconds = Math.round(seconds);
  if (totalSeconds < SECONDS_PER_MINUTE) {
    return `${totalSeconds} s`;
  }

  const totalMinutes = Math.round(seconds / SECONDS_PER_MINUTE);
  if (totalMinutes < MINUTES_PER_HOUR) {
    return `${totalMinutes} min`;
  }

  if (totalMinutes < MINUTES_PER_HOUR * HOURS_PER_DAY) {
    const hours = Math.floor(totalMinutes / MINUTES_PER_HOUR);
    const minutes = totalMinutes % MINUTES_PER_HOUR;
    return minutes === 0 ? `${hours} h` : `${hours} h ${minutes} min`;
  }

  const totalHours = Math.round(seconds / SECONDS_PER_HOUR);
  const days = Math.floor(totalHours / HOURS_PER_DAY);
  const hours = totalHours % HOURS_PER_DAY;
  return hours === 0 ? `${days} d` : `${days} d ${hours} h`;
}

export function formatPercent(rate: number | null): string {
  if (rate === null || !Number.isFinite(rate)) {
    return EMPTY;
  }
  return `${(rate * 100).toFixed(1).replace('.', ',')}%`;
}

export function formatSatisfactionScore(average: number | null): string {
  if (average === null || !Number.isFinite(average)) {
    return EMPTY;
  }
  return `${average.toFixed(1).replace('.', ',')} / 5`;
}

export function formatSatisfactionResponses(count: number): string {
  if (count === 0) return 'Sem avaliações';
  if (count === 1) return '1 avaliação';
  return `${count} avaliações`;
}

/** Converts inclusive calendar days in the browser’s time zone to UTC bounds for the API. */
export function dateInputToRange(fromDate: string, toDate: string): DashboardQuery {
  const from = fromDate.trim();
  const to = toDate.trim();
  const range: DashboardQuery = {};
  if (from !== '') range.from = startOfDay(parseISO(from)).toISOString();
  if (to !== '') range.to = endOfDay(parseISO(to)).toISOString();
  return range;
}
