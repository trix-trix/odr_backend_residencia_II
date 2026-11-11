import type { Permission } from '@residencia/contracts';

/** The administration screens, each reachable by whoever holds its permission. */
export const adminSections = [
  {
    to: '/administracao/categorias',
    title: 'Categorias',
    description: 'Defina as categorias de reclamação, o setor e a prioridade padrão de cada uma.',
    permission: 'CATEGORY_MANAGE',
  },
  {
    to: '/administracao/setores',
    title: 'Setores',
    description: 'Crie os setores que recebem os chamados e ative ou desative cada um.',
    permission: 'SECTOR_MANAGE',
  },
  {
    to: '/administracao/funcionarios',
    title: 'Funcionários',
    description: 'Cadastre a equipe, atribua cargo e setor e ative ou desative o acesso.',
    permission: 'STAFF_VIEW',
  },
  {
    to: '/administracao/cargos',
    title: 'Cargos e permissões',
    description: 'Edite o nome, o alcance e as permissões de cada cargo.',
    permission: 'STAFF_PERMISSIONS',
  },
] as const satisfies readonly {
  to: string;
  title: string;
  description: string;
  permission: Permission;
}[];

/** Holding any of these opens the administration menu. */
export const adminPermissions: readonly Permission[] = adminSections.map(
  (section) => section.permission,
);
