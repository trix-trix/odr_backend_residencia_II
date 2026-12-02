import { AccessScope, type AuditLogEntry } from '@residencia/contracts';

import { accessScopeLabels } from '@/lib/labels';

/**
 * Turns the metadata the API records for each action into short facts. The API writes only
 * whitelisted fields (no CPF, password or key), so nothing here needs hiding.
 */
export function describeEntry(
  entry: AuditLogEntry,
  roleNames: ReadonlyMap<string, string>,
): string[] {
  const { metadata } = entry;
  const facts: string[] = [];
  const name = typeof metadata.name === 'string' ? metadata.name : undefined;

  switch (entry.action) {
    case 'EMPLOYEE_CREATED':
    case 'EMPLOYEE_UPDATED':
      if (name) facts.push(`Funcionário: ${name}`);
      if (typeof metadata.enabled === 'boolean') {
        facts.push(metadata.enabled ? 'Ativo' : 'Desativado');
      }
      break;
    case 'ROLE_UPDATED': {
      facts.push(`Cargo: ${name ?? roleName(entry, roleNames)}`);
      const scope = AccessScope.safeParse(metadata.scope);
      if (scope.success) facts.push(`Alcance: ${accessScopeLabels[scope.data]}`);
      break;
    }
    case 'ROLE_PERMISSIONS_UPDATED': {
      facts.push(`Cargo: ${roleName(entry, roleNames)}`);
      if (Array.isArray(metadata.permissions)) {
        const total = metadata.permissions.length;
        facts.push(total === 1 ? '1 permissão' : `${total} permissões`);
      }
      break;
    }
    case 'REPORT_EXPORTED':
      if (typeof metadata.format === 'string') facts.push(`Formato: ${metadata.format}`);
      if (typeof metadata.rowCount === 'number') {
        facts.push(
          metadata.rowCount === 1
            ? '1 chamado exportado'
            : `${metadata.rowCount} chamados exportados`,
        );
      }
      break;
  }
  return facts;
}

function roleName(entry: AuditLogEntry, roleNames: ReadonlyMap<string, string>): string {
  return (entry.targetId ? roleNames.get(entry.targetId) : undefined) ?? 'cargo';
}
