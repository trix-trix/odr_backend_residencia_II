import {
  createRootRouteWithContext,
  createRoute,
  lazyRouteComponent,
} from '@tanstack/react-router';
import { z } from 'zod';

import { NotFound } from '@/app/not-found';
import { RootLayout } from '@/app/root-layout';
import { RouteError } from '@/app/route-error';
import { AnonymousPage } from '@/pages/anonymous-page';
import { HomePage } from '@/pages/home-page';
import { KeyLoginPage } from '@/pages/key-login-page';
import { LoginPage } from '@/pages/login-page';
import { MyTicketsPage } from '@/pages/my-tickets-page';
import { NewTicketPage } from '@/pages/new-ticket-page';
import { RegisterPage } from '@/pages/register-page';
import { TicketDetailPage } from '@/pages/ticket-detail-page';

import type { RouterContext } from './context';
import { requireAuth, requireGuest } from './guards';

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

/** The screens built before the router, kept reachable until each one is migrated. */
const demoRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/demo',
  component: lazyRouteComponent(() => import('@/App')),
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
  demoRoute,
]);
