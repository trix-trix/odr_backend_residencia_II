import { Link, Outlet, useNavigate, useRouterState } from '@tanstack/react-router';
import {
  BarChart3Icon,
  ChevronDownIcon,
  EllipsisIcon,
  FilePlus2Icon,
  HandshakeIcon,
  HeadsetIcon,
  HomeIcon,
  InboxIcon,
  LogOutIcon,
  MenuIcon,
  PanelLeftCloseIcon,
  PanelLeftOpenIcon,
  SettingsIcon,
  XIcon,
  type LucideIcon,
} from 'lucide-react';
import { useState, type CSSProperties } from 'react';

import type { AccountResponse } from '@residencia/contracts';

import { PublicMark } from '@/components/public/public-ui';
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
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { Sidebar, SidebarProvider } from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ThemeToggle } from '@/components/theme/theme-toggle';
import { adminPermissions } from '@/features/admin/sections';
import { useLogout, useSession } from '@/features/auth/queries';
import { isSafeHttpUrl, isValidHexColor } from '@/features/branding/apply-branding';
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

import { DocumentTitle } from './document-title';
import { useSidebarState } from './use-sidebar-state';

type NavTarget =
  | '/'
  | '/entrar'
  | '/cadastro'
  | '/anonimo'
  | '/reclamacoes'
  | '/reclamacoes/nova'
  | '/atendimentos'
  | '/mediacoes'
  | '/relatorios'
  | '/administracao';

interface NavEntry {
  to: NavTarget;
  label: string;
  icon: LucideIcon;
  /** Without this, a link stays current on every page beneath it. */
  exact?: boolean;
}

const linkClass =
  'flex min-w-0 items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-primary/10 aria-[current=page]:font-semibold aria-[current=page]:text-(--brand-accent-ink)';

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

function AccountMenu({
  account,
  signingOut,
  onSignOut,
}: {
  account: AccountResponse;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const greeting = greetingFor(account);
  const displayName = accountDisplayName(account);
  const roleLabel = accountRoleLabel(account);

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Conta de ${displayName}`}
            className="account-menu-trigger h-auto max-w-64 justify-start gap-2.5 px-2 py-1.5"
          />
        }
      >
        <span
          aria-hidden="true"
          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-(--brand-accent-ink)"
        >
          {accountInitials(displayName)}
        </span>
        <span className="flex min-w-0 flex-col items-start text-left leading-tight">
          <span className="max-w-44 truncate text-sm font-semibold text-foreground">
            {displayName}
          </span>
          <span className="max-w-44 truncate text-xs text-muted-foreground">{roleLabel}</span>
        </span>
        <ChevronDownIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {greeting ? (
          <>
            <DropdownMenuGroup>
              <DropdownMenuLabel>{greeting}</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuSeparator />
          </>
        ) : null}
        <DropdownMenuItem disabled={signingOut} onClick={onSignOut}>
          Sair
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function SectionHeading({ children }: { children: string }) {
  return <h2 className="px-2.5 pb-1 text-xs font-semibold text-muted-foreground">{children}</h2>;
}

function PrimaryNavigation({
  entries,
  onNavigate,
  collapsed = false,
  consumer = false,
  grouped = false,
}: {
  entries: NavEntry[];
  collapsed?: boolean;
  consumer?: boolean;
  grouped?: boolean;
  onNavigate?: () => void;
}) {
  if (entries.length === 0) return null;
  const management = entries.filter(({ to }) => to === '/relatorios' || to === '/administracao');
  const groups = grouped
    ? [
        { name: 'Operações', links: entries.filter((entry) => !management.includes(entry)) },
        { name: 'Gestão', links: management },
      ]
    : [{ name: '', links: entries }];

  return (
    <nav aria-label={onNavigate ? 'Menu principal' : 'Principal'} className="flex flex-col gap-3">
      {groups
        .filter(({ links }) => links.length)
        .map(({ name, links }) => (
          <div key={name} className="flex flex-col gap-1">
            {name && !collapsed && <p className="staff-nav-heading">{name}</p>}
            {links.map(({ to, label, icon: Icon, exact }) => {
              const link = (
                <Link
                  key={to}
                  to={to}
                  activeOptions={{ exact: exact ?? false }}
                  className={cn(linkClass, consumer && 'consumer-nav-link')}
                  onClick={onNavigate}
                >
                  <Icon aria-hidden="true" className="size-4 shrink-0" />
                  <span className={collapsed ? 'sr-only' : 'truncate'}>{label}</span>
                </Link>
              );
              return collapsed ? (
                <Tooltip key={to}>
                  <TooltipTrigger render={link} />
                  <TooltipContent side="right">{label}</TooltipContent>
                </Tooltip>
              ) : (
                link
              );
            })}
          </div>
        ))}
    </nav>
  );
}

function MobileMenu({
  entries,
  account,
  signingOut,
  onSignOut,
}: {
  entries: NavEntry[];
  account: AccountResponse | null;
  signingOut: boolean;
  onSignOut: () => void;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const greeting = account ? greetingFor(account) : null;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={<Button variant="outline" size="icon" className="md:hidden" />}
        aria-label="Abrir menu de navegação"
      >
        <MenuIcon aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="left" showCloseButton={false}>
        <SheetHeader className="flex-row items-center justify-between">
          <SheetTitle>Menu</SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Fechar menu" />}>
            <XIcon aria-hidden="true" />
          </SheetClose>
        </SheetHeader>
        <div className="flex flex-col gap-4 divide-y px-4 *:pt-4 first:*:pt-0">
          {entries.length > 0 ? (
            <section aria-label="Navegação" className="flex flex-col gap-1">
              <SectionHeading>Navegação</SectionHeading>
              <PrimaryNavigation
                entries={entries}
                onNavigate={close}
                consumer={account?.kind === 'CONSUMER'}
                grouped={account?.kind === 'EMPLOYEE'}
              />
            </section>
          ) : null}
          <section aria-label="Conta" className="flex flex-col gap-1">
            <SectionHeading>Conta</SectionHeading>
            {account !== null ? (
              <>
                {greeting ? <p className="px-2.5 py-1 text-sm">{greeting}</p> : null}
                <Button
                  variant="ghost"
                  className="justify-start"
                  disabled={signingOut}
                  onClick={() => {
                    close();
                    onSignOut();
                  }}
                >
                  Sair
                </Button>
              </>
            ) : (
              <>
                <Link to="/entrar" className={cn(linkClass, 'py-2')} onClick={close}>
                  Entrar
                </Link>
                <Link to="/cadastro" className={cn(linkClass, 'py-2')} onClick={close}>
                  Criar conta
                </Link>
              </>
            )}
          </section>
          <section aria-label="Empresa" className="flex flex-col gap-1">
            <SectionHeading>Empresa</SectionHeading>
            <a href="/" className={cn(linkClass, 'py-2')}>
              Trocar empresa
            </a>
          </section>
        </div>
      </SheetContent>
    </Sheet>
  );
}

export function RootLayout() {
  const session = useSession();
  const branding = usePublicBranding();
  const logout = useLogout();
  const navigate = useNavigate();
  const sidebar = useSidebarState();
  const collapsed = !sidebar.expanded;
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
      routeId === '/funcionarios');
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

  const brandingData = branding.data;
  const companyDisplayName = brandingData?.tradeName ?? data?.company.name ?? null;
  const publicTheme = {
    ...(isValidHexColor(brandingData?.secondaryColor) && {
      '--portal-art-accent': 'var(--secondary)',
      '--portal-art-accent-foreground': 'var(--secondary-foreground)',
    }),
    ...(isValidHexColor(brandingData?.backgroundColor) && {
      '--portal-background': brandingData.backgroundColor,
    }),
  } as CSSProperties;
  const consumerTheme = {
    ...(isValidHexColor(brandingData?.backgroundColor) && {
      '--consumer-background': brandingData.backgroundColor,
    }),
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
      data-hover-open={sidebar.overlay}
      className={cn(
        'flex min-h-svh',
        visitor
          ? 'public-shell'
          : authenticated
            ? cn('consumer-shell', employee && 'staff-shell')
            : 'bg-muted',
      )}
      style={
        {
          '--sidebar-width': '15rem',
          '--sidebar-width-icon': '4.5rem',
          ...(visitor ? publicTheme : authenticated ? consumerTheme : undefined),
        } as CSSProperties
      }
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
        <Sidebar collapsible="icon">
          <aside
            className="consumer-sidebar"
            data-collapsed={collapsed}
            aria-label={consumer ? 'Área do consumidor' : 'Área de funcionários'}
            onPointerEnter={(event) => sidebar.hover(true, event.pointerType)}
            onPointerLeave={(event) => sidebar.hover(false, event.pointerType)}
          >
            <div className="consumer-sidebar-brand">
              <div className="flex min-w-0 items-center gap-3">
                {showLogo ? (
                  <img
                    src={logoUrl}
                    alt={`Logo de ${companyDisplayName ?? 'empresa'}`}
                    onError={() => setFailedLogoUrl(logoUrl)}
                    className="max-h-10 max-w-full rounded-md bg-white p-1 object-contain"
                  />
                ) : (
                  <span className="flex min-w-0 items-center gap-2">
                    <PublicMark />
                    <strong
                      className={collapsed ? 'sr-only' : 'text-lg font-semibold tracking-[0.06em]'}
                    >
                      ODRCOM
                    </strong>
                  </span>
                )}
              </div>
              {!collapsed && (
                <p className="text-xs font-medium text-muted-foreground">
                  {consumer ? 'Área do consumidor' : 'Área de funcionários'}
                </p>
              )}
              <Button
                variant="ghost"
                size="icon"
                className="consumer-sidebar-toggle"
                aria-label={sidebar.pinned ? 'Recolher menu lateral' : 'Expandir menu lateral'}
                aria-expanded={sidebar.pinned}
                aria-controls="consumer-primary-navigation"
                title={sidebar.pinned ? 'Recolher menu lateral' : 'Expandir menu lateral'}
                onClick={sidebar.toggle}
              >
                {sidebar.pinned ? (
                  <PanelLeftCloseIcon aria-hidden />
                ) : (
                  <PanelLeftOpenIcon aria-hidden />
                )}
              </Button>
            </div>
            <div id="consumer-primary-navigation" className="min-h-0 flex-1 overflow-y-auto p-3">
              <PrimaryNavigation
                entries={entries}
                consumer
                collapsed={collapsed}
                grouped={employee}
              />
            </div>
            <div className="border-t border-border p-3">
              <Button
                variant="ghost"
                className="consumer-nav-link w-full"
                disabled={logout.isPending}
                onClick={signOut}
                title="Sair"
              >
                <LogOutIcon aria-hidden />
                <span className={collapsed ? 'sr-only' : undefined}>Sair</span>
              </Button>
            </div>
          </aside>
        </Sidebar>
      ) : (
        !visitor && (
          <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-r bg-sidebar md:flex">
            <div className="flex h-16 items-center gap-3 border-b px-6">
              {showLogo ? (
                <img
                  src={logoUrl}
                  alt={companyDisplayName ? `Logo de ${companyDisplayName}` : 'Logo da empresa'}
                  className="h-8 max-w-40 object-contain"
                  onError={() => setFailedLogoUrl(logoUrl)}
                />
              ) : (
                <>
                  <span className="flex size-8 items-center justify-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
                    O
                  </span>
                  <span className="text-lg font-bold tracking-tight text-(--brand-accent-ink)">
                    ODR
                  </span>
                </>
              )}
            </div>
            <div className="flex-1 overflow-y-auto px-3 py-5">
              {data !== undefined && entries.length > 0 ? (
                <>
                  <SectionHeading>Navegação</SectionHeading>
                  <PrimaryNavigation entries={entries} />
                </>
              ) : data === undefined && !session.isError ? (
                <Skeleton aria-hidden="true" className="mx-2 h-8 w-48" />
              ) : null}
            </div>
            {account !== null ? (
              <div className="border-t p-3">
                <Button
                  variant="ghost"
                  className="w-full justify-start gap-3 text-muted-foreground hover:text-foreground"
                  disabled={logout.isPending}
                  onClick={signOut}
                >
                  <LogOutIcon aria-hidden="true" className="size-4" />
                  Sair
                </Button>
              </div>
            ) : null}
          </aside>
        )
      )}

      <div className="flex min-w-0 flex-1 flex-col">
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
            </div>
          </header>
        ) : (
          <header
            className={authenticated ? 'consumer-header' : 'border-b bg-background'}
            aria-label={authenticated ? 'Cabeçalho da conta' : undefined}
          >
            <div className="flex min-h-16 items-center gap-3 px-4 py-2 sm:px-6 lg:px-8">
              {data !== undefined ? (
                <MobileMenu
                  entries={entries}
                  account={account}
                  signingOut={logout.isPending}
                  onSignOut={signOut}
                />
              ) : null}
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

              <div
                className={cn(
                  'shrink-0 items-center gap-2',
                  authenticated ? 'flex' : 'hidden lg:flex',
                )}
              >
                {account !== null ? (
                  <>
                    <NotificationsLink variant="icon" />
                    <ThemeToggle />
                    <AccountMenu
                      account={account}
                      signingOut={logout.isPending}
                      onSignOut={signOut}
                    />
                  </>
                ) : session.isPending ? (
                  <Skeleton aria-hidden="true" className="h-7 w-24" />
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

        <footer className={visitor ? 'public-footer' : 'border-t bg-background'}>
          <div
            className={
              visitor
                ? 'public-container public-footer-inner'
                : 'mx-auto flex w-full max-w-screen-2xl flex-wrap items-center justify-between gap-3 px-4 py-4 text-xs text-muted-foreground sm:px-6 lg:px-8'
            }
          >
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {companyDisplayName ? (
                <>
                  <span className="font-medium text-foreground">{companyDisplayName}</span>
                  <span aria-hidden="true">·</span>
                </>
              ) : null}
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
