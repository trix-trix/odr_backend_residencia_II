import { Link, Outlet, useNavigate } from '@tanstack/react-router';

import { Button } from '@/components/ui/button';
import { useLogout, useSession } from '@/features/auth/queries';
import { adminPermissions } from '@/features/admin/sections';
import { NotificationsLink } from '@/features/notifications/components/notifications-link';
import { hasAnyPermission, hasPermission } from '@/lib/permissions';

const linkClass =
  'rounded-md px-2 py-1 font-medium text-foreground underline-offset-4 hover:underline outline-none focus-visible:ring-2 focus-visible:ring-ring';

export function RootLayout() {
  const { data: session } = useSession();
  const logout = useLogout();
  const navigate = useNavigate();

  // Nothing is shown until the session is known, so the menu does not flicker.
  const account = session?.account ?? null;

  return (
    <div className="flex min-h-svh flex-col">
      <a
        href="#conteudo"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring outline-none"
      >
        Ir para o conteúdo
      </a>

      <header className="border-b">
        <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
          <Link to="/" className={`${linkClass} text-base font-semibold`}>
            ODRCOM Residência
          </Link>

          <nav aria-label="Principal" className="flex flex-wrap items-center gap-2 text-sm">
            {session && !session.authenticated && (
              <>
                <Link to="/entrar" className={linkClass}>
                  Entrar
                </Link>
                <Link to="/cadastro" className={linkClass}>
                  Criar conta
                </Link>
                <Link to="/anonimo" className={linkClass}>
                  Continuar sem login
                </Link>
              </>
            )}

            {session?.authenticated && (
              <>
                {account?.kind === 'CONSUMER' && (
                  <>
                    <Link to="/reclamacoes" className={linkClass}>
                      Minhas reclamações
                    </Link>
                    <Link to="/reclamacoes/nova" className={linkClass}>
                      Nova reclamação
                    </Link>
                  </>
                )}
                {hasAnyPermission(account, ['TICKET_VIEW_ASSIGNED', 'TICKET_VIEW_ALL']) && (
                  <Link to="/atendimentos" className={linkClass}>
                    Atendimentos
                  </Link>
                )}
                {hasPermission(account, 'MEDIATION_CONDUCT') && (
                  <Link to="/mediacoes" className={linkClass}>
                    Mediações
                  </Link>
                )}
                {hasAnyPermission(account, adminPermissions) && (
                  <Link to="/administracao" className={linkClass}>
                    Administração
                  </Link>
                )}
                <NotificationsLink className={linkClass} />
                {account?.anonymous ? (
                  <span className="px-2 text-muted-foreground">Acesso anônimo</span>
                ) : account?.name ? (
                  <span className="px-2 text-muted-foreground">
                    Olá, {account.name.split(' ')[0]}
                  </span>
                ) : null}
                <Button
                  variant="outline"
                  size="sm"
                  disabled={logout.isPending}
                  onClick={() =>
                    logout.mutate(undefined, {
                      onSuccess: () => void navigate({ to: '/' }),
                    })
                  }
                >
                  Sair
                </Button>
              </>
            )}
          </nav>
        </div>
      </header>

      <main
        id="conteudo"
        tabIndex={-1}
        className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 outline-none"
      >
        <Outlet />
      </main>
    </div>
  );
}
