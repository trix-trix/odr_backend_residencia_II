import type { AuditLogEntry } from '@residencia/contracts';

import { accessScopeLabels, permissionLabels } from '@/lib/labels';

/**
 * A one-line summary of what the entry touched. The metadata is free-form JSON, so every
 * field is checked before it is shown and anything unexpected is left out.
 */
export function describeAuditTarget(entry: AuditLogEntry): string | null {
  const { metadata } = entry;
  const text = (key: string) => (typeof metadata[key] === 'string' ? metadata[key] : null);

  switch (entry.action) {
    case 'EMPLOYEE_CREATED':
    case 'EMPLOYEE_UPDATED': {
      const name = text('name');
      if (!name) return null;
      const state =
        metadata.enabled === false ? ' (desativado)' : metadata.enabled === true ? ' (ativo)' : '';
      return `Funcionário: ${name}${state}`;
    }
    case 'ROLE_UPDATED': {
      const name = text('name');
      const scope = text('scope');
      if (!name) return null;
      const scopeLabel =
        scope && scope in accessScopeLabels
          ? ` · ${accessScopeLabels[scope as keyof typeof accessScopeLabels]}`
          : '';
      return `Cargo: ${name}${scopeLabel}`;
    }
    case 'ROLE_PERMISSIONS_UPDATED': {
      const permissions = Array.isArray(metadata.permissions) ? metadata.permissions : [];
      const labels = permissions
        .filter((value): value is keyof typeof permissionLabels => {
          return typeof value === 'string' && value in permissionLabels;
        })
        .map((value) => permissionLabels[value]);
      return labels.length > 0 ? `Permissões: ${labels.join(', ')}` : 'Sem permissões';
    }
    case 'REPORT_EXPORTED': {
      const format = text('format');
      const rows = typeof metadata.rowCount === 'number' ? metadata.rowCount : null;
      const parts = [format ? `Formato ${format}` : null, rows === null ? null : `${rows} linhas`];
      const summary = parts.filter(Boolean).join(', ');
      return summary === '' ? null : summary;
    }
  }
}
