import { createRootRouteWithContext, createRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { NotFound } from '@/app/not-found';
import { RootLayout } from '@/app/root-layout';
import { RouteError } from '@/app/route-error';
import { adminPermissions } from '@/features/admin/sections';
import { AdminPage } from '@/pages/admin-page';
import { AnonymousPage } from '@/pages/anonymous-page';
import { CategoriesAdminPage } from '@/pages/categories-admin-page';
import { EmployeesAdminPage } from '@/pages/employees-admin-page';
import { HomePage } from '@/pages/home-page';
import { KeyLoginPage } from '@/pages/key-login-page';
import { LoginPage } from '@/pages/login-page';
import { MediationsPage } from '@/pages/mediations-page';
import { MyTicketsPage } from '@/pages/my-tickets-page';
import { NewTicketPage } from '@/pages/new-ticket-page';
import { NotificationsPage } from '@/pages/notifications-page';
import { RegisterPage } from '@/pages/register-page';
import { RolesAdminPage } from '@/pages/roles-admin-page';
import { SectorsAdminPage } from '@/pages/sectors-admin-page';
import { StaffTicketsPage } from '@/pages/staff-tickets-page';
import { TicketDetailPage } from '@/pages/ticket-detail-page';

import type { RouterContext } from './context';
import { requireAnyPermission, requireAuth, requireGuest, requirePermission } from './guards';

const rootRoute = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
  errorComponent: RouteError,
  notFoundComponent: NotFound,
});

const homeRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/',
  component: HomePage,
});

/** `registered` shows the "account created, now sign in" notice; `expired` the session notice. */
const loginSearch = z.object({
  registered: z.boolean().optional(),
  expired: z.boolean().optional(),
});

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/entrar',
  beforeLoad: requireGuest,
  validateSearch: (search: Record<string, unknown>) => loginSearch.parse(search),
  component: LoginPage,
});

const registerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/cadastro',
  beforeLoad: requireGuest,
  component: RegisterPage,
});

const anonymousRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/anonimo',
  beforeLoad: requireGuest,
  component: AnonymousPage,
});

const keyLoginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/chave',
  beforeLoad: requireGuest,
  component: KeyLoginPage,
});

/** Any signed-in account, anonymous consumers included, can file and follow a chamado. */
const myTicketsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes',
  beforeLoad: requireAuth,
  component: MyTicketsPage,
});

const newTicketRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes/nova',
  beforeLoad: requireAuth,
  component: NewTicketPage,
});

const ticketDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/reclamacoes/$ticketId',
  beforeLoad: requireAuth,
  component: TicketDetailPage,
});

const notificationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/notificacoes',
  beforeLoad: requireAuth,
  component: NotificationsPage,
});

/** The staff queue: what the server returns is already bounded by the account's scope. */
const staffTicketsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/atendimentos',
  beforeLoad: requireAnyPermission(['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']),
  component: StaffTicketsPage,
});

const mediationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/mediacoes',
  beforeLoad: requirePermission('MEDIATION_CONDUCT'),
  component: MediationsPage,
});

/** Each screen needs its own permission; the menu opens to anyone who holds one of them. */
const adminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao',
  beforeLoad: requireAnyPermission(adminPermissions),
  component: AdminPage,
});

const categoriesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/categorias',
  beforeLoad: requirePermission('CATEGORY_MANAGE'),
  component: CategoriesAdminPage,
});

const sectorsAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/setores',
  beforeLoad: requirePermission('SECTOR_MANAGE'),
  component: SectorsAdminPage,
});

const employeesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/funcionarios',
  beforeLoad: requirePermission('STAFF_VIEW'),
  component: EmployeesAdminPage,
});

const rolesAdminRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/administracao/cargos',
  beforeLoad: requirePermission('STAFF_PERMISSIONS'),
  component: RolesAdminPage,
});

export const routeTree = rootRoute.addChildren([
  homeRoute,
  loginRoute,
  registerRoute,
  anonymousRoute,
  keyLoginRoute,
  myTicketsRoute,
  newTicketRoute,
  ticketDetailRoute,
  notificationsRoute,
  staffTicketsRoute,
  mediationsRoute,
  adminRoute,
  categoriesAdminRoute,
  sectorsAdminRoute,
  employeesAdminRoute,
  rolesAdminRoute,
]);
