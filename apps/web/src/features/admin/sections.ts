import type { Permission } from '@residencia/contracts';

/**
 * The administration screens, each reachable by whoever holds its permission. Everything under
 * `/api/admin/` answers only to INSTALLATION_CONFIGURE, so the screens that call it need that and
 * not the finer permission of their subject; Setores uses `/api/company/sectors`.
 */
export const adminSections = [
  {
    to: '/administracao/categorias',
    title: 'Categorias',
    description: 'Defina as categorias de reclamação, o setor e a prioridade padrão de cada uma.',
    permission: 'INSTALLATION_CONFIGURE',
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
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/cargos',
    title: 'Cargos e permissões',
    description: 'Edite o nome, o alcance e as permissões de cada cargo.',
    permission: 'INSTALLATION_CONFIGURE',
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
