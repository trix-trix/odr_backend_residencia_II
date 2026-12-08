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
      <svg viewBox="3 3 26 26" fill="var(--logo-arm)">
        <path d="M3 21V9A6 6 0 0 1 9 3H21V8H9A1 1 0 0 0 8 9V21Z" />
        <path d="M29 11V23A6 6 0 0 1 23 29H11V24H23A1 1 0 0 0 24 23V11Z" />
        <rect x="12" y="12" width="8" height="8" rx="1.5" fill="var(--logo-core)" />
      </svg>
    </span>
  );
}

export function Wordmark({ className }: { className?: string }) {
  return (
    <strong className={cn('font-semibold tracking-[0.06em] text-(--logo-arm)', className)}>
      ODRCOM
    </strong>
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
