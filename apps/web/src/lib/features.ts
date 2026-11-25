/**
 * Mediation and choosing a resolution path. On by default now that the API serves them; a build
 * can still hide them with `VITE_MEDIATION=false`. Read at call time so tests can stub it off.
 */
export function mediationEnabled(): boolean {
  return import.meta.env['VITE_MEDIATION'] !== 'false';
}
