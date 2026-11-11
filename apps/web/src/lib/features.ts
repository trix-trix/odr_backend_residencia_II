/**
 * Mediation and choosing a resolution path have screens but no API yet, so they stay hidden
 * unless the build sets `VITE_MEDIATION=true`. Read at call time so tests can switch it.
 */
export function mediationEnabled(): boolean {
  return import.meta.env['VITE_MEDIATION'] === 'true';
}
