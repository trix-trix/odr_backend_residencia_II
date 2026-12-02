import type { Permission } from '@residencia/contracts';
import {
  BriefcaseBusinessIcon,
  Building2Icon,
  HourglassIcon,
  PaletteIcon,
  ScrollTextIcon,
  ShieldCheckIcon,
  SparklesIcon,
  TagsIcon,
  type LucideIcon,
} from 'lucide-react';

/**
 * The administration screens, each reachable by whoever holds its permission. Everything under
 * `/api/admin/` answers only to INSTALLATION_CONFIGURE, so the screens that call it need that and
 * not the finer permission of their subject; Setores uses `/api/company/sectors`.
 */
export const adminSections = [
  {
    to: '/administracao/categorias',
    icon: TagsIcon,
    title: 'Categorias',
    description: 'Defina as categorias de reclamação, o setor e a prioridade padrão de cada uma.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/setores',
    icon: Building2Icon,
    title: 'Setores',
    description: 'Crie os setores que recebem os chamados e ative ou desative cada um.',
    permission: 'SECTOR_MANAGE',
  },
  {
    to: '/administracao/funcionarios',
    icon: BriefcaseBusinessIcon,
    title: 'Funcionários',
    description: 'Cadastre a equipe, atribua cargo e setor e ative ou desative o acesso.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/cargos',
    icon: ShieldCheckIcon,
    title: 'Cargos e permissões',
    description: 'Edite o nome, o alcance e as permissões de cada cargo.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/identidade',
    icon: PaletteIcon,
    title: 'Identidade visual',
    description:
      'Personalize o logotipo, as cores, os termos de uso e os canais de atendimento da empresa.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/prazos-de-mediacao',
    icon: HourglassIcon,
    title: 'Prazos de mediação',
    description:
      'Defina em quantos dias uma mediação precisa ser assumida e um acordo precisa ser assinado.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/inteligencia-artificial',
    icon: SparklesIcon,
    title: 'Inteligência artificial',
    description:
      'Escolha o provedor e o modelo das sugestões de IA e informe a chave de API da empresa.',
    permission: 'INSTALLATION_CONFIGURE',
  },
  {
    to: '/administracao/auditoria',
    icon: ScrollTextIcon,
    title: 'Auditoria',
    description:
      'Consulte quem cadastrou ou alterou funcionários e cargos e quem exportou relatórios.',
    permission: 'INSTALLATION_CONFIGURE',
  },
] as const satisfies readonly {
  to: string;
  icon: LucideIcon;
  title: string;
  description: string;
  permission: Permission;
}[];

/** Holding any of these opens the administration menu. */
export const adminPermissions: readonly Permission[] = adminSections.map(
  (section) => section.permission,
);
