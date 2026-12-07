import { Link } from '@tanstack/react-router';
import {
  ArrowLeftIcon,
  Building2Icon,
  CheckIcon,
  ClipboardListIcon,
  FileTextIcon,
  HandshakeIcon,
  HeadsetIcon,
  KeyRoundIcon,
  LayersIcon,
  LockKeyholeIcon,
  MessagesSquareIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserPlusIcon,
  UserRoundIcon,
  UserRoundCheckIcon,
  UsersRoundIcon,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';

import { cn } from '@/lib/utils';

export function PublicMark() {
  return (
    <span className="public-mark" aria-hidden="true">
      {/* Same geometry as docs/design/logo/symbol.svg. */}
      <svg viewBox="3 3 26 26" fill="currentColor">
        <path d="M6 4H8L10 18V28H4A1 1 0 0 1 3 27V7A3 3 0 0 1 6 4Z" />
        <path d="M24 4H26A3 3 0 0 1 29 7V27A1 1 0 0 1 28 28H22V18Z" />
        <path d="M11 4H21L19 18H13Z" />
      </svg>
    </span>
  );
}

const artwork = {
  platform: [MessagesSquareIcon, CheckIcon, HandshakeIcon],
  portal: [HeadsetIcon, MessagesSquareIcon, ClipboardListIcon],
  login: [UserRoundIcon, LockKeyholeIcon, ShieldCheckIcon],
  register: [UserPlusIcon, CheckIcon, UserRoundCheckIcon],
  anonymous: [ShieldCheckIcon, LockKeyholeIcon, UserRoundIcon],
  code: [FileTextIcon, KeyRoundIcon, SearchIcon],
  staff: [UsersRoundIcon, CheckIcon, ClipboardListIcon],
  company: [Building2Icon, UserRoundCheckIcon, LayersIcon],
} as const;

type ArtworkTheme = keyof typeof artwork;

export function PortalArtwork({ theme, className }: { theme: ArtworkTheme; className?: string }) {
  const [Main, Accent, Detail] = artwork[theme];
  return (
    <div className={cn('public-art', className)} data-theme={theme} aria-hidden="true">
      <div className="public-art-orbit" />
      <div className="public-art-orbit public-art-orbit-inner" />
      <div className="public-art-main">
        <Main strokeWidth={1.35} />
      </div>
      <div className="public-art-accent">
        <Accent strokeWidth={2} />
      </div>
      <div className="public-art-detail">
        <Detail strokeWidth={1.65} />
      </div>
    </div>
  );
}

export function PublicAuth({
  title,
  description,
  panelTitle,
  panelDescription,
  icon,
  theme,
  children,
}: {
  title: string;
  description?: string;
  panelTitle: string;
  panelDescription: string;
  icon: LucideIcon;
  theme: ArtworkTheme;
  children: ReactNode;
}) {
  return (
    <div className="public-container public-auth-wrap">
      <div className="public-auth public-surface">
        <PublicAuthPanel
          title={panelTitle}
          description={panelDescription}
          icon={icon}
          theme={theme}
        />
        <div className="public-auth-content public-form">
          <Link to="/" className="public-back">
            <ArrowLeftIcon aria-hidden="true" className="size-4" />
            Voltar ao portal
          </Link>
          <div>
            <h1 className="public-form-title">{title}</h1>
            {description && <p className="public-copy mt-3">{description}</p>}
          </div>
          {children}
        </div>
      </div>
    </div>
  );
}

export function PublicAuthPanel({
  title,
  description,
  icon: Icon,
  theme,
}: {
  title: string;
  description: string;
  icon: LucideIcon;
  theme: ArtworkTheme;
}) {
  return (
    <aside className="public-dark public-auth-panel" aria-label="Sobre este acesso">
      <span className="public-auth-icon">
        <Icon aria-hidden="true" />
      </span>
      <div className="relative z-10">
        <p className="public-panel-title">{title}</p>
        <p className="public-panel-copy">{description}</p>
      </div>
      <PortalArtwork theme={theme} />
    </aside>
  );
}
