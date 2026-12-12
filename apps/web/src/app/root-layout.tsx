import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  BarChart3Icon,
  ClipboardListIcon,
  EllipsisIcon,
  FilePlus2Icon,
  HandshakeIcon,
  HeadsetIcon,
  HomeIcon,
  InboxIcon,
  MessageSquareHeartIcon,
  SettingsIcon,
  XIcon,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';

import type { AccountResponse } from '@residencia/contracts';

import { PublicMark, Wordmark } from '@/components/public/public-ui';
import { QueryError } from '@/components/query-error';
import { Button, buttonVariants } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SidebarProvider } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { adminPermissions } from '@/features/admin/sections';
import { useLogout, useSession } from '@/features/auth/queries';
import { isSafeHttpUrl, lightModeBackground } from '@/features/branding/apply-branding';
import { CompanyBrandingEffect } from '@/features/branding/company-branding-effect';
import { usePublicBranding } from '@/features/branding/queries';
import { NotificationsLink } from '@/features/notifications/components/notifications-link';
import { useMyTickets } from '@/features/tickets/queries';
import { useNotificationStream } from '@/features/notifications/use-notification-stream';
import { selectedCompany } from '@/lib/company';
import { messageForError } from '@/lib/error-messages';
import { mediationEnabled } from '@/lib/features';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';

import { AppSidebar, SidebarToggle, type NavEntry } from './app-sidebar';
import { DocumentTitle } from './document-title';
import { useSidebarState } from './use-sidebar-state';

/** The primary navigation for an account, following its permissions and never its cargo. */
function navigationFor(account: AccountResponse | null): NavEntry[] {
  if (account === null) return [];

  const entries: NavEntry[] = [{ to: '/', label: 'Início', icon: HomeIcon, exact: true }];
  if (account.kind === 'CONSUMER') {
    entries.push(
      { to: '/reclamacoes', label: 'Minhas reclamações', icon: InboxIcon, exact: true },
      { to: '/reclamacoes/nova', label: 'Nova reclamação', icon: FilePlus2Icon },
    );
  }
  if (hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL'])) {
    entries.push({ to: '/atendimentos', label: 'Atendimentos', icon: HeadsetIcon });
  }
  if (mediationEnabled() && hasPermission(account, 'MEDIATION_CONDUCT')) {
    entries.push({ to: '/mediacoes', label: 'Mediações', icon: HandshakeIcon });
  }
  if (hasPermission(account, 'REPORT_VIEW')) {
    entries.push({ to: '/relatorios', label: 'Relatórios', icon: BarChart3Icon });
  }
  if (account.kind === 'EMPLOYEE') {
    entries.push({
      to: '/pesquisa-de-clima',
      label: 'Pesquisa de clima',
      icon: MessageSquareHeartIcon,
      exact: true,
    });
  }
  if (hasPermission(account, 'CLIMATE_SURVEY_MANAGE')) {
    entries.push({
      to: '/pesquisa-de-clima/gestao',
      label: 'Gestão do clima',
      icon: ClipboardListIcon,
    });
  }
  if (hasAnyPermission(account, adminPermissions)) {
    entries.push({ to: '/administracao', label: 'Administração', icon: SettingsIcon });
  }
  return entries;
}

function greetingFor(account: AccountResponse): string | null {
  if (account.anonymous) return 'Acesso anônimo';
  const firstName = account.name?.split(' ')[0];
  return firstName ? `Olá, ${firstName}` : null;
}

function accountDisplayName(account: AccountResponse): string {
  if (account.anonymous) return 'Acesso anônimo';
  return account.name ?? (account.kind === 'EMPLOYEE' ? 'Funcionário' : 'Consumidor');
}

function accountRoleLabel(account: AccountResponse): string {
  if (account.kind === 'EMPLOYEE') return account.role?.name ?? 'Funcionário';
  return account.anonymous ? 'Consumidor anônimo' : 'Consumidor';
}

function accountInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0))
    .join('')
    .toLocaleUpperCase('pt-BR');
}

/** The company is the brand here: its trade name, and the way to another company. */
function CompanyGroup({
  displayName,
  logoUrl,
  onLogoError,
}: { displayName?: string | null; logoUrl?: string | null; onLogoError?: () => void } = {}) {
  const session = useSession();
  const slug = selectedCompany();
  const name = displayName ?? session.data?.company.name ?? (session.isError ? slug : null);

  return (
    <div className="flex min-w-0 items-center gap-1">
      {logoUrl ? (
        <img src={logoUrl} alt="" className="consumer-header-logo" onError={onLogoError} />
      ) : null}
      {name !== null ? (
        <Link to="/" title={name} className="min-w-0 truncate rounded-md text-base font-semibold">
          {name}
        </Link>
      ) : (
        <Skeleton aria-hidden="true" className="h-6 w-36" />
      )}
      <DropdownMenu>
        <DropdownMenuTrigger
          render={<Button variant="ghost" size="icon-sm" aria-label="Opções da empresa" />}
        >
          <EllipsisIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-48">
          {/* The company lives in the address, so switching it is a full page load. */}
          <DropdownMenuItem render={<a href="/" />}>Trocar empresa</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function RootLayout() {
  const session = useSession();
  const branding = usePublicBranding();
  const logout = useLogout();
  const navigate = useNavigate();
  const sidebar = useSidebarState();
  const [failedLogoUrl, setFailedLogoUrl] = useState<string | null>(null);
  const [footerDialog, setFooterDialog] = useState<'terms' | 'support' | null>(null);

  const data = session.data;
  const account = data?.authenticated ? data.account : null;
  useNotificationStream(account);
  const visitor = data !== undefined && !data.authenticated;
  const routeId = useRouterState({ select: (state) => state.matches.at(-1)?.routeId });
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const onPortal = routeId === '/';
  const redesigned =
    visitor &&
    (onPortal ||
      routeId === '/entrar' ||
      routeId === '/cadastro' ||
      routeId === '/chave' ||
      routeId === '/anonimo' ||
      routeId === '/funcionarios' ||
      routeId === '/esqueci-senha' ||
      routeId === '/redefinir-senha' ||
      routeId === '/denunciar');
  const consumer = account?.kind === 'CONSUMER';
  const employee = account?.kind === 'EMPLOYEE';
  const authenticated = consumer || employee;
  const anonymous = consumer && account.anonymous;
  const anonymousTickets = useMyTickets({ page: 1, pageSize: 1 }, anonymous);
  const canStart = !anonymous || anonymousTickets.data?.pagination.total === 0;
  const entries = navigationFor(account).filter(
    (entry) => canStart || entry.to !== '/reclamacoes/nova',
  );

  // The last match wins, so /reclamacoes/nova is not titled as the list above it.
  const section = pathname.startsWith('/notificacoes')
    ? 'Notificações'
    : entries.findLast(({ to }) => (to === '/' ? pathname === '/' : pathname.startsWith(to)))
        ?.label;

  const management = entries.filter(({ to }) => to === '/relatorios' || to === '/administracao');
  const navGroups = employee
    ? [
        { name: 'Operações', links: entries.filter((entry) => !management.includes(entry)) },
        { name: 'Gestão', links: management },
      ]
    : [{ name: 'Navegação', links: entries }];

  const brandingData = branding.data;
  const companyDisplayName = brandingData?.tradeName ?? data?.company.name ?? null;
  const pageBackground = lightModeBackground(brandingData?.backgroundColor);
  const publicTheme = {
    ...(pageBackground && { '--portal-background': pageBackground }),
  } as CSSProperties;
  const consumerTheme = {
    ...(pageBackground && { '--consumer-background': pageBackground }),
  } as CSSProperties;
  const logoUrl = brandingData?.logoUrl ?? null;
  const showLogo = logoUrl !== null && isSafeHttpUrl(logoUrl) && failedLogoUrl !== logoUrl;
  const termsOfUse = brandingData?.termsOfUse?.trim() || null;
  const supportChannels = brandingData?.supportChannels?.trim() || null;

  const activeDialogTitle =
    footerDialog === 'terms'
      ? 'Termos de uso'
      : footerDialog === 'support'
        ? 'Canais de atendimento'
        : '';
  const activeDialogBody =
    footerDialog === 'terms' ? termsOfUse : footerDialog === 'support' ? supportChannels : null;

  function signOut() {
    logout.mutate(undefined, { onSuccess: () => void navigate({ to: '/', replace: true }) });
  }

  return (
    // Ctrl/Cmd+B comes with the provider; its open state follows ours, never the other way round.
    <SidebarProvider
      open={sidebar.expanded}
      onOpenChange={() => {
        if (authenticated) sidebar.toggle();
      }}
      className={cn(
        'flex min-h-svh',
        visitor
          ? 'public-shell'
          : authenticated
            ? cn('consumer-shell', employee && 'staff-shell')
            : 'bg-muted',
      )}
      style={visitor ? publicTheme : authenticated ? consumerTheme : undefined}
    >
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Ir para o conteúdo
      </a>
      <DocumentTitle />
      <CompanyBrandingEffect />

      {authenticated ? (
        <AppSidebar
          areaLabel={consumer ? 'Área do consumidor' : 'Área de funcionários'}
          companyName={companyDisplayName}
          logoUrl={showLogo ? logoUrl : null}
          onLogoError={() => setFailedLogoUrl(logoUrl)}
          groups={navGroups}
          account={{
            displayName: accountDisplayName(account),
            roleLabel: accountRoleLabel(account),
            initials: accountInitials(accountDisplayName(account)),
            greeting: greetingFor(account),
            email: account.email,
          }}
          signingOut={logout.isPending}
          onSignOut={signOut}
          data-collapsed={!sidebar.expanded}
          onPointerEnter={(event) => sidebar.hover(true, event.pointerType)}
          onPointerLeave={(event) => sidebar.hover(false, event.pointerType)}
        />
      ) : (
        !visitor && (
          // Only while the session loads, or when it cannot be loaded.
          <aside
            aria-label="Barra lateral"
            className="app-sidebar sticky top-0 hidden h-svh w-64 shrink-0 flex-col gap-4 bg-sidebar p-4 md:flex"
          >
            <div className="flex h-8 items-center gap-2">
              {showLogo ? (
                <img
                  src={logoUrl}
                  alt={companyDisplayName ? `Logo de ${companyDisplayName}` : 'Logo da empresa'}
                  className="h-8 max-w-40 object-contain"
                  onError={() => setFailedLogoUrl(logoUrl)}
                />
              ) : (
                <>
                  <PublicMark />
                  <Wordmark className="text-sm" />
                </>
              )}
            </div>
            {session.isError ? null : <Skeleton aria-hidden="true" className="h-8 w-full" />}
          </aside>
        )
      )}

      {/* The classes of <SidebarInset>, on a div: it renders <main>, and the page has its own. */}
      <div
        data-slot={authenticated ? 'sidebar-inset' : undefined}
        className={cn(
          'flex min-w-0 flex-1 flex-col',
          authenticated &&
            'md:m-2 md:ml-0 md:rounded-xl md:shadow-sm md:peer-data-[state=collapsed]:ml-2',
        )}
      >
        {visitor ? (
          <header className="public-header">
            <div className="public-container public-header-inner">
              <Link to="/" className="public-brand">
                {showLogo ? (
                  <img
                    src={logoUrl}
                    alt=""
                    className="public-company-logo"
                    onError={() => setFailedLogoUrl(logoUrl)}
                  />
                ) : (
                  <PublicMark />
                )}
                <span>{companyDisplayName ?? data.company.name}</span>
              </Link>
              <div className="flex items-center gap-2">
                {onPortal && (
                  <nav aria-label="Conta" className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <Link to="/entrar" className="public-link">
                      Entrar
                    </Link>
                    <Link to="/cadastro" className={buttonVariants({ className: 'public-button' })}>
                      Criar conta
                    </Link>
                  </nav>
                )}
                <ThemeToggle />
              </div>
            </div>
          </header>
        ) : (
          <header
            className={authenticated ? 'consumer-header' : 'border-b bg-background'}
            aria-label={authenticated ? 'Cabeçalho da conta' : undefined}
          >
            <div className="flex min-h-16 items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
              {authenticated ? <SidebarToggle pinned={sidebar.pinned} /> : null}
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <CompanyGroup
                  displayName={authenticated ? companyDisplayName : undefined}
                  logoUrl={authenticated && showLogo ? logoUrl : null}
                  onLogoError={() => setFailedLogoUrl(logoUrl)}
                />
                {authenticated && section ? (
                  <span className="hidden truncate border-l pl-3 text-sm text-muted-foreground lg:block">
                    {section}
                  </span>
                ) : null}
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {account !== null ? <NotificationsLink variant="icon" /> : null}
                <ThemeToggle />
                {session.isPending ? (
                  <Skeleton aria-hidden="true" className="hidden h-7 w-24 lg:block" />
                ) : null}
              </div>

              {data === undefined && session.isError ? (
                <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  Não foi possível carregar o menu.
                  <Button variant="link" size="sm" onClick={() => void session.refetch()}>
                    Recarregar
                  </Button>
                </p>
              ) : null}
            </div>
            {logout.isError ? (
              <div className="px-4 pb-3 sm:px-6 lg:px-8">
                <QueryError
                  message={messageForError(logout.error, 'Não foi possível sair. Tente de novo.')}
                  onRetry={signOut}
                />
              </div>
            ) : null}
          </header>
        )}

        <main
          id="conteudo"
          tabIndex={-1}
          className={cn(
            'flex w-full flex-1 flex-col outline-none',
            redesigned
              ? 'min-w-0'
              : authenticated
                ? 'consumer-main'
                : 'mx-auto max-w-screen-2xl px-4 py-6 sm:px-6 lg:px-8 lg:py-8',
          )}
        >
          <Outlet />
        </main>

        <footer
          className={
            visitor
              ? 'public-footer'
              : 'border-t border-(--border-subtle) bg-(--surface-subtle) md:rounded-b-xl'
          }
        >
          <div
            className={
              visitor
                ? 'public-container public-footer-inner'
                : 'mx-auto flex w-full max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-8'
            }
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {visitor ? (
                <span className="public-footer-brand">
                  <PublicMark />
                  {companyDisplayName ? <span>{companyDisplayName}</span> : null}
                </span>
              ) : companyDisplayName ? (
                <span className="font-medium text-foreground">{companyDisplayName}</span>
              ) : null}
              {companyDisplayName ? <span aria-hidden="true">·</span> : null}
              <span>Atendimento por ODRCOM Residência</span>
            </div>
            {visitor || termsOfUse || supportChannels ? (
              <div className={cn('flex flex-wrap items-center', visitor ? 'gap-x-4' : 'gap-4')}>
                {termsOfUse ? (
                  <button
                    type="button"
                    onClick={() => setFooterDialog('terms')}
                    className={
                      visitor
                        ? 'public-link cursor-pointer'
                        : 'cursor-pointer underline-offset-4 hover:text-foreground hover:underline'
                    }
                  >
                    Termos de uso
                  </button>
                ) : null}
                {supportChannels ? (
                  <button
                    type="button"
                    onClick={() => setFooterDialog('support')}
                    className={
                      visitor
                        ? 'public-link cursor-pointer'
                        : 'cursor-pointer underline-offset-4 hover:text-foreground hover:underline'
                    }
                  >
                    Canais de atendimento
                  </button>
                ) : null}
                {visitor && (
                  <>
                    <Link to="/funcionarios" className="public-link public-staff-link">
                      Acesso de funcionários
                    </Link>
                    <a href="/" className="public-link">
                      Trocar empresa
                    </a>
                  </>
                )}
              </div>
            ) : null}
          </div>
        </footer>
      </div>

      <Dialog
        open={footerDialog !== null && activeDialogBody !== null}
        onOpenChange={(open) => {
          if (!open) setFooterDialog(null);
        }}
      >
        <DialogContent showCloseButton={false} className="sm:max-w-lg">
          <DialogHeader className="flex-row items-center justify-between">
            <DialogTitle>{activeDialogTitle}</DialogTitle>
            <DialogClose
              render={<Button variant="ghost" size="icon-sm" aria-label="Fechar janela" />}
            >
              <XIcon aria-hidden="true" />
            </DialogClose>
          </DialogHeader>
          {activeDialogBody ? (
            <div className="max-h-[60vh] overflow-y-auto pr-1">
              <p className="text-sm break-words whitespace-pre-wrap">{activeDialogBody}</p>
            </div>
          ) : null}
          <DialogFooter>
            <DialogClose render={<Button variant="outline">Fechar</Button>} />
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SidebarProvider>
  );
}
