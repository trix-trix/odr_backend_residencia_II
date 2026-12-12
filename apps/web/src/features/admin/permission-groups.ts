import type { Permission } from '@residencia/contracts';

import { permissionLabels } from '@/lib/labels';

/** The permissions as the role editor lists them, in the same groups the contracts use. */
export const permissionGroups: readonly {
  title: string;
  permissions: readonly Permission[];
}[] = [
  {
    title: 'Participação do consumidor',
    permissions: ['TICKET_SUBMIT', 'TICKET_VIEW_OWN', 'TICKET_REPLY', 'SURVEY_RESPOND'],
  },
  {
    title: 'Atendimento de chamados',
    permissions: [
      'TICKET_VIEW_ASSIGNED',
      'TICKET_VIEW_ALL',
      'TICKET_RESPOND',
      'TICKET_ASSIGN',
      'TICKET_PRIORITIZE',
      'TICKET_CLOSE',
    ],
  },
  { title: 'Mediação', permissions: ['MEDIATION_CONDUCT', 'MEDIATION_FORMALIZE'] },
  { title: 'Equipe', permissions: ['STAFF_VIEW', 'STAFF_MANAGE', 'STAFF_PERMISSIONS'] },
  {
    title: 'Configuração',
    permissions: ['SECTOR_MANAGE', 'CATEGORY_MANAGE', 'INSTALLATION_CONFIGURE'],
  },
  { title: 'Relatórios', permissions: ['REPORT_VIEW', 'REPORT_EXPORT'] },
  { title: 'Compliance', permissions: ['DENUNCIATION_VIEW'] },
  { title: 'Pesquisa de clima', permissions: ['CLIMATE_SURVEY_MANAGE'] },
];

/** Every permission in the groups, so a test can prove none is missing from the editor. */
export const groupedPermissions: readonly Permission[] = permissionGroups.flatMap(
  (group) => group.permissions,
);

export function permissionLabel(permission: Permission): string {
  return permissionLabels[permission];
}
