// Structure and look of the ReUI block @reui/c-sidebar-1, filled with the session's own data.
import { Link } from '@tanstack/react-router';
import { ChevronsUpDownIcon, KeyRoundIcon, LogOutIcon, type LucideIcon } from 'lucide-react';
import { useState, type ComponentProps, type ReactNode } from 'react';

import { PublicMark, Wordmark } from '@/components/public/public-ui';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { ChangePasswordDialog } from '@/features/auth/components/change-password-dialog';
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  SidebarTrigger,
  useSidebar,
} from '@/components/ui/sidebar';

export interface NavEntry {
  to:
    | '/'
    | '/reclamacoes'
    | '/reclamacoes/nova'
    | '/atendimentos'
    | '/mediacoes'
    | '/relatorios'
    | '/administracao';
  label: string;
  icon: LucideIcon;
  /** Without this, a link stays current on every page beneath it. */
  exact?: boolean;
}

export interface NavGroup {
  name: string;
  links: NavEntry[];
}

export interface SidebarAccount {
  displayName: string;
  roleLabel: string;
  initials: string;
  greeting: string | null;
  email: string | null;
  /** An anonymous consumer holds an access key, not a password. */
  canChangePassword: boolean;
}

/** One hue per destination. The active pill overrides it. */
const iconColor: Record<NavEntry['to'], string> = {
  '/': 'bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300',
  '/reclamacoes': 'bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300',
  '/reclamacoes/nova':
    'bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300',
  '/atendimentos': 'bg-cyan-100 text-cyan-700 dark:bg-cyan-400/15 dark:text-cyan-300',
  '/mediacoes': 'bg-rose-100 text-rose-600 dark:bg-rose-400/15 dark:text-rose-300',
  '/relatorios': 'bg-violet-100 text-violet-600 dark:bg-violet-400/15 dark:text-violet-300',
  '/administracao': 'bg-orange-100 text-orange-700 dark:bg-orange-400/15 dark:text-orange-300',
};

const openTrigger =
  'aria-expanded:bg-sidebar-accent aria-expanded:text-sidebar-accent-foreground group-data-[collapsible=icon]:justify-center';

/** The one button that pins, collapses or, below 768px, opens the drawer. Ctrl+B does the same. */
export function SidebarToggle({ pinned }: { pinned: boolean }) {
  const { isMobile, openMobile } = useSidebar();
  const expanded = isMobile ? openMobile : pinned;
  return (
    <SidebarTrigger
      className="-ml-1 shrink-0"
      aria-label="Menu lateral"
      aria-expanded={expanded}
      title={expanded ? 'Recolher menu lateral' : 'Expandir menu lateral'}
    />
  );
}

export function AppSidebar({
  areaLabel,
  companyName,
  logoUrl,
  onLogoError,
  groups,
  account,
  signingOut,
  onSignOut,
  ...aside
}: {
  areaLabel: string;
  companyName: string | null;
  logoUrl: string | null;
  onLogoError: () => void;
  groups: NavGroup[];
  account: SidebarAccount;
  signingOut: boolean;
  onSignOut: () => void;
} & ComponentProps<'aside'>) {
  const { isMobile, openMobile, setOpenMobile } = useSidebar();
  const close = () => setOpenMobile(false);
  const [changingPassword, setChangingPassword] = useState(false);

  const content: ReactNode = (
    <aside {...aside} aria-label={areaLabel} className="app-sidebar flex h-full min-h-0 flex-col">
      <SidebarHeader>
        {logoUrl ? (
          // A company logo is often wide, so the label goes under it instead of beside it.
          <div className="flex min-h-12 flex-col items-start justify-center gap-1 px-2 group-data-[collapsible=icon]:items-center group-data-[collapsible=icon]:px-0">
            <img
              src={logoUrl}
              alt={`Logo de ${companyName ?? 'empresa'}`}
              onError={onLogoError}
              className="h-8 max-w-full rounded-md bg-white object-contain p-0.5 group-data-[collapsible=icon]:w-8"
            />
            <span className="text-xs text-muted-foreground group-data-[collapsible=icon]:sr-only">
              {areaLabel}
            </span>
          </div>
        ) : (
          <div className="flex h-12 items-center gap-2 px-2 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-0">
            <span className="flex size-8 shrink-0 items-center justify-center">
              <PublicMark />
            </span>
            <span className="grid min-w-0 flex-1 leading-tight group-data-[collapsible=icon]:sr-only">
              <Wordmark className="truncate text-sm" />
              <span className="truncate text-xs text-muted-foreground">{areaLabel}</span>
            </span>
          </div>
        )}
      </SidebarHeader>

      <SidebarContent role="navigation" aria-label="Principal">
        {groups
          .filter(({ links }) => links.length > 0)
          .map(({ name, links }) => (
            <SidebarGroup key={name}>
              <SidebarGroupLabel>{name}</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {links.map(({ to, label, icon: Icon, exact }) => (
                    <SidebarMenuItem key={to}>
                      <SidebarMenuButton
                        // None in the drawer: an invisible one would swallow the first Escape.
                        tooltip={isMobile ? undefined : label}
                        // The router marks the current link with aria-current; that is the style hook.
                        render={<Link to={to} activeOptions={{ exact: exact ?? false }} />}
                        onClick={close}
                        className="aria-[current=page]:bg-sidebar-primary aria-[current=page]:font-medium aria-[current=page]:text-sidebar-primary-foreground aria-[current=page]:shadow-[inset_0_0_0_1px_rgb(255_255_255/0.25)] max-md:h-10"
                      >
                        <span
                          className={`flex size-6 shrink-0 items-center justify-center rounded-md group-aria-[current=page]/menu-button:bg-white/20 group-aria-[current=page]/menu-button:text-current group-data-[collapsible=icon]:size-4 group-data-[collapsible=icon]:bg-transparent ${iconColor[to]}`}
                        >
                          <Icon aria-hidden="true" />
                        </span>
                        <span>{label}</span>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  ))}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          ))}
      </SidebarContent>

      <SidebarFooter>
        <SidebarSeparator className="mx-0" />
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger
                render={
                  <SidebarMenuButton
                    size="lg"
                    aria-label={`Conta de ${account.displayName}`}
                    className={openTrigger}
                  />
                }
              >
                <Avatar>
                  <AvatarFallback className="bg-sidebar-primary text-xs font-semibold text-sidebar-primary-foreground">
                    {account.initials}
                  </AvatarFallback>
                </Avatar>
                <span className="grid min-w-0 flex-1 text-left leading-tight group-data-[collapsible=icon]:sr-only">
                  <span className="truncate text-sm font-medium">{account.displayName}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {account.roleLabel}
                  </span>
                </span>
                <ChevronsUpDownIcon
                  aria-hidden="true"
                  className="ml-auto opacity-60 group-data-[collapsible=icon]:hidden"
                />
              </DropdownMenuTrigger>
              <DropdownMenuContent side={isMobile ? 'top' : 'right'} align="end" className="w-56">
                {account.greeting || account.email ? (
                  <>
                    <DropdownMenuGroup>
                      <DropdownMenuLabel>
                        {account.greeting}
                        {account.email ? (
                          <span className="block truncate font-normal">{account.email}</span>
                        ) : null}
                      </DropdownMenuLabel>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                  </>
                ) : null}
                {account.canChangePassword ? (
                  <DropdownMenuItem
                    onClick={() => {
                      close();
                      setChangingPassword(true);
                    }}
                  >
                    <KeyRoundIcon aria-hidden="true" />
                    Alterar senha
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem
                  disabled={signingOut}
                  onClick={() => {
                    close();
                    onSignOut();
                  }}
                >
                  <LogOutIcon aria-hidden="true" />
                  Sair
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
    </aside>
  );

  // Outside the sheet, so closing the drawer does not unmount it.
  const passwordDialog = account.canChangePassword ? (
    <ChangePasswordDialog open={changingPassword} onOpenChange={setChangingPassword} />
  ) : null;

  // Our own sheet below 768px: the primitive's drawer is announced in English.
  if (isMobile) {
    return (
      <>
        <Sheet open={openMobile} onOpenChange={setOpenMobile}>
          <SheetContent
            side="left"
            showCloseButton={false}
            className="bg-sidebar p-0 text-sidebar-foreground data-[side=left]:w-72"
          >
            <SheetHeader className="sr-only">
              <SheetTitle>Menu</SheetTitle>
            </SheetHeader>
            {content}
          </SheetContent>
        </Sheet>
        {passwordDialog}
      </>
    );
  }

  return (
    <>
      <Sidebar variant="inset" collapsible="icon">
        {content}
      </Sidebar>
      {passwordDialog}
    </>
  );
}
