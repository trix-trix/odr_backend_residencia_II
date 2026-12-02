import { describe, expect, it } from 'vitest';

import type { AuditLogEntry } from '@residencia/contracts';

import { describeAuditTarget } from './audit-format';

function entrada(
  action: AuditLogEntry['action'],
  metadata: Record<string, unknown>,
): AuditLogEntry {
  return {
    id: '1b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    employeeId: '2b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32',
    employeeName: 'Marina Lopes',
    action,
    targetType: 'EMPLOYEE',
    targetId: null,
    metadata,
    createdAt: '2026-09-01T12:00:00.000Z',
  };
}

describe('describeAuditTarget', () => {
  it('names the employee and their state', () => {
    expect(
      describeAuditTarget(entrada('EMPLOYEE_UPDATED', { name: 'Paulo Nunes', enabled: false })),
    ).toBe('Funcionário: Paulo Nunes (desativado)');
  });

  it('names the role and its scope', () => {
    expect(
      describeAuditTarget(entrada('ROLE_UPDATED', { name: 'Gerente', scope: 'INSTALLATION' })),
    ).toBe('Cargo: Gerente · De toda a instalação');
  });

  it('lists known permissions and skips unknown values', () => {
    const texto = describeAuditTarget(
      entrada('ROLE_PERMISSIONS_UPDATED', { permissions: ['TICKET_RESPOND', 'NADA', 3] }),
    );
    expect(texto).toMatch(/^Permissões: /);
    expect(texto).not.toContain('NADA');
  });

  it('names the role of a permissions edit when the role list knows it', () => {
    const roleId = '3b4c0e33-8d2f-4e1a-9c93-4f7b2a0d9e32';
    const entry = {
      ...entrada('ROLE_PERMISSIONS_UPDATED', { permissions: [] }),
      targetType: 'ROLE',
      targetId: roleId,
    };
    expect(describeAuditTarget(entry, new Map([[roleId, 'Atendente']]))).toBe(
      'Cargo: Atendente · Sem permissões',
    );
    expect(describeAuditTarget(entry)).toBe('Sem permissões');
  });

  it('summarises a report export', () => {
    expect(describeAuditTarget(entrada('REPORT_EXPORTED', { format: 'CSV', rowCount: 12 }))).toBe(
      'Formato CSV, 12 linhas',
    );
  });

  it('summarises an AI settings change without any key', () => {
    expect(
      describeAuditTarget(
        entrada('AI_SETTINGS_UPDATED', {
          enabled: true,
          provider: 'anthropic',
          model: 'claude-haiku-4-5',
          customEndpoint: true,
          keyReplaced: true,
        }),
      ),
    ).toBe(
      'Anthropic (Claude) · claude-haiku-4-5 · ativada · endereço personalizado · chave trocada',
    );
    expect(describeAuditTarget(entrada('AI_SETTINGS_UPDATED', { removed: true }))).toBe(
      'Configuração removida',
    );
  });

  it('shows nothing when the metadata lacks the expected fields', () => {
    expect(describeAuditTarget(entrada('EMPLOYEE_CREATED', {}))).toBeNull();
    expect(describeAuditTarget(entrada('REPORT_EXPORTED', {}))).toBeNull();
  });
});
