// Structure and look of the ReUI block @reui/c-sidebar-1, filled with the session's own data.
import { Link } from '@tanstack/react-router';
import { ChevronsUpDownIcon, LogOutIcon, type LucideIcon } from 'lucide-react';
import type { ComponentProps, ReactNode } from 'react';

import { PublicMark, Wordmark } from '@/components/public/public-ui';
import { ThemeRadioItems } from '@/components/theme/theme-toggle';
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
}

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

  const content: ReactNode = (
    <aside {...aside} aria-label={areaLabel} className="flex h-full min-h-0 flex-col">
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
                        className="text-muted-foreground aria-[current=page]:bg-sidebar-accent aria-[current=page]:font-medium aria-[current=page]:text-(--brand-accent-ink) max-md:h-10"
                      >
                        <Icon aria-hidden="true" />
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
                  <AvatarFallback className="bg-primary/10 text-xs font-semibold text-(--brand-accent-ink)">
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
                <DropdownMenuGroup>
                  <DropdownMenuLabel>Tema</DropdownMenuLabel>
                  <ThemeRadioItems />
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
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

  // Our own sheet below 768px: the primitive's drawer is announced in English.
  if (isMobile) {
    return (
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
    );
  }

  return (
    <Sidebar variant="inset" collapsible="icon">
      {content}
    </Sidebar>
  );
}
