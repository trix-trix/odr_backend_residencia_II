import { Link, Outlet, useNavigate } from '@tanstack/react-router';
import { ChevronDownIcon, EllipsisIcon, MenuIcon, UserRoundIcon, XIcon } from 'lucide-react';
import { useState } from 'react';

import type { AccountResponse } from '@residencia/contracts';

import { QueryError } from '@/components/query-error';
import { Button, buttonVariants } from '@/components/ui/button';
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
import { Skeleton } from '@/components/ui/skeleton';
import { adminPermissions } from '@/features/admin/sections';
import { useLogout, useSession } from '@/features/auth/queries';
import { NotificationsLink } from '@/features/notifications/components/notifications-link';
import { selectedCompany } from '@/lib/company';
import { messageForError } from '@/lib/error-messages';
import { mediationEnabled } from '@/lib/features';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';
import { cn } from '@/lib/utils';

import { DocumentTitle } from './document-title';
import { contentWidth } from './layout-width';

type NavTarget =
  | '/entrar'
  | '/cadastro'
  | '/anonimo'
  | '/reclamacoes'
  | '/reclamacoes/nova'
  | '/atendimentos'
  | '/mediacoes'
  | '/administracao';

interface NavEntry {
  to: NavTarget;
  label: string;
  /** Without this, a link stays current on every page beneath it. */
  exact?: boolean;
}

const linkClass =
  'shrink-0 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-foreground';

/** The primary navigation for an account, following its permissions and never its cargo. */
function navigationFor(account: AccountResponse | null): NavEntry[] {
  if (account === null) return [];

  const entries: NavEntry[] = [];
  if (account.kind === 'CONSUMER') {
    entries.push(
      { to: '/reclamacoes', label: 'Minhas reclamações', exact: true },
      { to: '/reclamacoes/nova', label: 'Nova reclamação' },
    );
  }
  if (hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL'])) {
    entries.push({ to: '/atendimentos', label: 'Atendimentos' });
  }
  if (mediationEnabled() && hasPermission(account, 'MEDIATION_CONDUCT')) {
    entries.push({ to: '/mediacoes', label: 'Mediações' });
  }
  if (hasAnyPermission(account, adminPermissions)) {
    entries.push({ to: '/administracao', label: 'Administração' });
  }
  return entries;
}

function greetingFor(account: AccountResponse): string | null {
  if (account.anonymous) return 'Acesso anônimo';
  const firstName = account.name?.split(' ')[0];
  return firstName ? `Olá, ${firstName}` : null;
}

/** The company is the brand here: its trade name, and the way to another company. */
function CompanyGroup() {
  const session = useSession();
  const slug = selectedCompany();
  const name = session.data?.company.name ?? (session.isError ? slug : null);

  return (
    <div className="flex min-w-0 items-center gap-1">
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

  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="outline" size="sm" />}>
        <UserRoundIcon aria-hidden="true" />
        <span>Conta</span>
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
  return (
    <h2 className="px-2.5 pb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
      {children}
    </h2>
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
        render={<Button variant="outline" size="icon" className="ml-auto md:hidden" />}
        aria-label="Abrir menu de navegação"
      >
        <MenuIcon aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="right" showCloseButton={false}>
        <SheetHeader className="flex-row items-center justify-between">
          <SheetTitle>Menu</SheetTitle>
          <SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Fechar menu" />}>
            <XIcon aria-hidden="true" />
          </SheetClose>
        </SheetHeader>
        <div className="flex flex-col gap-4 divide-y px-4 *:pt-4 first:*:pt-0">
          {entries.length > 0 ? (
            <nav aria-label="Menu principal" className="flex flex-col gap-1">
              <SectionHeading>Navegação</SectionHeading>
              {entries.map((entry) => (
                <Link
                  key={entry.to}
                  to={entry.to}
                  activeOptions={{ exact: entry.exact ?? false }}
                  className={cn(linkClass, 'py-2')}
                  onClick={close}
                >
                  {entry.label}
                </Link>
              ))}
            </nav>
          ) : null}
          <section aria-label="Conta" className="flex flex-col gap-1">
            <SectionHeading>Conta</SectionHeading>
            {account !== null ? (
              <>
                {greeting ? <p className="px-2.5 py-1 text-sm">{greeting}</p> : null}
                <div onClick={close}>
                  <NotificationsLink className={cn(linkClass, 'flex py-2')} />
                </div>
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
  const logout = useLogout();
  const navigate = useNavigate();

  const data = session.data;
  const account = data?.authenticated ? data.account : null;
  const visitor = data !== undefined && !data.authenticated;
  const entries = data === undefined ? [] : navigationFor(account);

  function signOut() {
    logout.mutate(undefined, { onSuccess: () => void navigate({ to: '/' }) });
  }

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        Ir para o conteúdo
      </a>
      <DocumentTitle />

      <header className="border-b">
        <div className={cn(contentWidth, 'flex min-h-14 items-center gap-3 py-2')}>
          <CompanyGroup />

          <div
            className={cn(
              'flex-1 items-center justify-center',
              data === undefined && session.isError ? 'flex' : 'hidden md:flex',
            )}
          >
            {data !== undefined ? (
              entries.length > 0 ? (
                <nav aria-label="Principal" className="flex items-center gap-1">
                  {entries.map((entry) => (
                    <Link
                      key={entry.to}
                      to={entry.to}
                      activeOptions={{ exact: entry.exact ?? false }}
                      className={linkClass}
                    >
                      {entry.label}
                    </Link>
                  ))}
                </nav>
              ) : null
            ) : session.isError ? (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                Não foi possível carregar o menu.
                <Button variant="link" size="sm" onClick={() => void session.refetch()}>
                  Recarregar
                </Button>
              </p>
            ) : (
              // Holds the place of the navigation so the header does not jump when it arrives.
              <Skeleton aria-hidden="true" className="h-7 w-56" />
            )}
          </div>

          <div className="hidden shrink-0 items-center gap-2 md:flex">
            {account !== null ? (
              <>
                <NotificationsLink variant="icon" />
                <AccountMenu account={account} signingOut={logout.isPending} onSignOut={signOut} />
              </>
            ) : visitor ? (
              <>
                <Link to="/entrar" className={buttonVariants({ variant: 'secondary', size: 'sm' })}>
                  Entrar
                </Link>
                <Link to="/cadastro" className={buttonVariants({ size: 'sm' })}>
                  Criar conta
                </Link>
              </>
            ) : session.isPending ? (
              <Skeleton aria-hidden="true" className="h-7 w-24" />
            ) : null}
          </div>

          {data !== undefined ? (
            <MobileMenu
              entries={entries}
              account={account}
              signingOut={logout.isPending}
              onSignOut={signOut}
            />
          ) : null}
        </div>
        {logout.isError ? (
          <div className={cn(contentWidth, 'pb-3')}>
            <QueryError
              message={messageForError(logout.error, 'Não foi possível sair. Tente de novo.')}
              onRetry={signOut}
            />
          </div>
        ) : null}
      </header>

      <main id="conteudo" tabIndex={-1} className={cn(contentWidth, 'flex-1 py-8 outline-none')}>
        <Outlet />
      </main>

      <footer className="border-t">
        <p className={cn(contentWidth, 'py-4 text-xs text-muted-foreground')}>
          Atendimento por ODRCOM Residência
        </p>
      </footer>
    </div>
  );
}
