import { createRootRouteWithContext, createRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { NotFound } from '@/app/not-found';
import { RootLayout } from '@/app/root-layout';
import { RouteError } from '@/app/route-error';
import { adminPermissions } from '@/features/admin/sections';
import { formatTitle } from '@/lib/document-title';
import { AdminPage } from '@/pages/admin-page';
import { AuditAdminPage } from '@/pages/audit-admin-page';
import { ForgotPasswordPage } from '@/pages/forgot-password-page';
import { ResetPasswordPage } from '@/pages/reset-password-page';
import { AnonymousPage } from '@/pages/anonymous-page';
import { AiSettingsAdminPage } from '@/pages/ai-settings-admin-page';
import { BrandingAdminPage } from '@/pages/branding-admin-page';
import { MediationSettingsAdminPage } from '@/pages/mediation-settings-admin-page';
import { CategoriesAdminPage } from '@/pages/categories-admin-page';
import { ClimateAdminPage } from '@/pages/climate-admin-page';
import { ClimateSurveyPage } from '@/pages/climate-survey-page';
import { DenunciationPage } from '@/pages/denunciation-page';
import { EmployeesAdminPage } from '@/pages/employees-admin-page';
import { HomePage } from '@/pages/home-page';
import { KeyLoginPage } from '@/pages/key-login-page';
import { LoginPage } from '@/pages/login-page';
import { MediationsPage } from '@/pages/mediations-page';
import { MyTicketsPage } from '@/pages/my-tickets-page';
import { NewTicketPage } from '@/pages/new-ticket-page';
import { NotificationsPage } from '@/pages/notifications-page';
import { RegisterPage } from '@/pages/register-page';
import { ReportsPage } from '@/pages/reports-page';
import { RolesAdminPage } from '@/pages/roles-admin-page';
import { SectorsAdminPage } from '@/pages/sectors-admin-page';
import { StaffLoginPage } from '@/pages/staff-login-page';
import { StaffTicketsPage } from '@/pages/staff-tickets-page';
import { StaffReplyPage } from '@/pages/staff-reply-page';
import { TicketDetailPage } from '@/pages/ticket-detail-page';

import type { RouterContext } from './context';
import {
  requireAnyPermission,
  requireAuth,
  requireEmployee,
  requireGuest,
  requirePermission,
} from './guards';

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  errorComponent: RouteError,
  notFoundComponent: NotFound,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  head: () => ({ meta: [{ title: formatTitle('Início') }] }),
  component: HomePage,
});

/** `registered` shows the "account created, now sign in" notice; `expired` the session notice. */
const loginSearch = z.object({
  registered: z.boolean().optional(),
  expired: z.boolean().optional(),
  passwordReset: z.boolean().optional(),
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrar',
  beforeLoad: requireGuest,
  validateSearch: (search: Record<string, unknown>) => loginSearch.parse(search),
  head: () => ({ meta: [{ title: formatTitle('Entrar') }] }),
  component: LoginPage,
});

const staffLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/funcionarios',
  beforeLoad: requireGuest,
  head: () => ({ meta: [{ title: formatTitle('Acesso de funcionários') }] }),
  component: StaffLoginPage,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cadastro',
  beforeLoad: requireGuest,
  head: () => ({ meta: [{ title: formatTitle('Criar conta') }] }),
  component: RegisterPage,
});

const anonymousRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/anonimo',
  beforeLoad: requireGuest,
  head: () => ({ meta: [{ title: formatTitle('Continuar sem login') }] }),
  component: AnonymousPage,
});

const forgotPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/esqueci-senha',
  beforeLoad: requireGuest,
  head: () => ({ meta: [{ title: formatTitle('Esqueci minha senha') }] }),
  component: ForgotPasswordPage,
});

// Not guest-only: someone still signed in on this browser may be the one who asked for the link.
const resetPasswordRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/redefinir-senha',
  head: () => ({ meta: [{ title: formatTitle('Criar nova senha') }] }),
  component: ResetPasswordPage,
});

const keyLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/chave',
  beforeLoad: requireGuest,
  head: () => ({ meta: [{ title: formatTitle('Código de acesso') }] }),
  component: KeyLoginPage,
});

const myTicketsSearch = z.object({
  situacao: z.enum(['active', 'RESOLVED', 'CLOSED']).optional().catch(undefined),
  codigoNaoEncontrado: z.string().optional().catch(undefined),
  erroConsultaCodigo: z.string().optional().catch(undefined),
});

/** Any signed-in account, anonymous consumers included, can file and follow a chamado. */
const myTicketsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes',
  beforeLoad: requireAuth,
  validateSearch: (search: Record<string, unknown>) => myTicketsSearch.parse(search),
  head: () => ({ meta: [{ title: formatTitle('Minhas reclamações') }] }),
  component: MyTicketsPage,
});

const newTicketRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes/nova',
  beforeLoad: requireAuth,
  head: () => ({ meta: [{ title: formatTitle('Nova reclamação') }] }),
  component: NewTicketPage,
});

const denunciationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/denunciar',
  head: () => ({ meta: [{ title: formatTitle('Canal de denúncias') }] }),
  component: DenunciationPage,
});

const ticketDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes/$ticketId',
  beforeLoad: requireAuth,
  head: () => ({ meta: [{ title: formatTitle('Reclamação') }] }),
  component: TicketDetailPage,
});

const staffReplyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/atendimentos/$ticketId/responder',
  beforeLoad: requirePermission('TICKET_RESPOND'),
  head: () => ({ meta: [{ title: formatTitle('Responder atendimento') }] }),
  component: StaffReplyPage,
});

const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notificacoes',
  beforeLoad: requireAuth,
  head: () => ({ meta: [{ title: formatTitle('Notificações') }] }),
  component: NotificationsPage,
});

/** The staff queue: what the server returns is already bounded by the account's scope. */
const staffTicketsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/atendimentos',
  beforeLoad: requireAnyPermission(['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']),
  head: () => ({ meta: [{ title: formatTitle('Atendimentos') }] }),
  component: StaffTicketsPage,
});

const mediationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/mediacoes',
  beforeLoad: requirePermission('MEDIATION_CONDUCT'),
  head: () => ({ meta: [{ title: formatTitle('Mediações') }] }),
  component: MediationsPage,
});

const reportsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/relatorios',
  beforeLoad: requirePermission('REPORT_VIEW'),
  head: () => ({ meta: [{ title: formatTitle('Relatórios') }] }),
  component: ReportsPage,
});

/** The staff climate survey: any employee answers the open cycle once, anonymously. */
const climateSurveyRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pesquisa-de-clima',
  beforeLoad: requireEmployee,
  head: () => ({ meta: [{ title: formatTitle('Pesquisa de clima') }] }),
  component: ClimateSurveyPage,
});

/** Running the cycles and reading results needs its own permission; answering does not. */
const climateAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/pesquisa-de-clima/gestao',
  beforeLoad: requirePermission('CLIMATE_SURVEY_MANAGE'),
  head: () => ({ meta: [{ title: formatTitle('Gestão do clima') }] }),
  component: ClimateAdminPage,
});

/** Each screen needs its own permission; the menu opens to anyone who holds one of them. */
const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao',
  beforeLoad: requireAnyPermission(adminPermissions),
  head: () => ({ meta: [{ title: formatTitle('Administração') }] }),
  component: AdminPage,
});

const categoriesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/categorias',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Categorias') }] }),
  component: CategoriesAdminPage,
});

const sectorsAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/setores',
  beforeLoad: requirePermission('SECTOR_MANAGE'),
  head: () => ({ meta: [{ title: formatTitle('Setores') }] }),
  component: SectorsAdminPage,
});

const employeesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/funcionarios',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Funcionários') }] }),
  component: EmployeesAdminPage,
});

const rolesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/cargos',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Cargos e permissões') }] }),
  component: RolesAdminPage,
});

const brandingAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/identidade',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Identidade visual') }] }),
  component: BrandingAdminPage,
});

const mediationSettingsAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/prazos-de-mediacao',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Prazos de mediação') }] }),
  component: MediationSettingsAdminPage,
});

const aiSettingsAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/inteligencia-artificial',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Inteligência artificial') }] }),
  component: AiSettingsAdminPage,
});

const auditAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/auditoria',
  beforeLoad: requirePermission('INSTALLATION_CONFIGURE'),
  head: () => ({ meta: [{ title: formatTitle('Auditoria') }] }),
  component: AuditAdminPage,
});

export const routeTree = rootRoute.addChildren([
  homeRoute,
  loginRoute,
  staffLoginRoute,
  registerRoute,
  forgotPasswordRoute,
  resetPasswordRoute,
  anonymousRoute,
  keyLoginRoute,
  myTicketsRoute,
  newTicketRoute,
  denunciationRoute,
  ticketDetailRoute,
  staffReplyRoute,
  notificationsRoute,
  staffTicketsRoute,
  mediationsRoute,
  reportsRoute,
  climateSurveyRoute,
  climateAdminRoute,
  adminRoute,
  categoriesAdminRoute,
  sectorsAdminRoute,
  employeesAdminRoute,
  rolesAdminRoute,
  brandingAdminRoute,
  aiSettingsAdminRoute,
  mediationSettingsAdminRoute,
  auditAdminRoute,
]);
