import { Link } from '@tanstack/react-router';
import {
  ArrowRightIcon,
  FilePlus2Icon,
  ListChecksIcon,
  MessagesSquareIcon,
  SearchIcon,
  ShieldCheckIcon,
  UserRoundIcon,
} from 'lucide-react';

import { PortalArtwork } from '@/components/public/public-ui';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const actions = [
  {
    title: 'Registrar uma reclamação',
    description: 'Conte o que aconteceu. Você pode registrar sua reclamação de forma anônima.',
    label: 'Registrar reclamação',
    to: '/anonimo',
    icon: FilePlus2Icon,
  },
  {
    title: 'Acompanhar atendimento',
    description: 'Já registrou sem login? Consulte seu caso com o código que você recebeu.',
    label: 'Informar código de acesso',
    to: '/chave',
    icon: SearchIcon,
  },
  {
    title: 'Acessar minha conta',
    description: 'Entre para consultar suas reclamações e continuar a conversa com a empresa.',
    label: 'Entrar',
    to: '/entrar',
    icon: UserRoundIcon,
  },
] as const;

const steps = [
  {
    title: 'Registre seu problema',
    description: 'Descreva o ocorrido para que a empresa possa analisar seu caso.',
  },
  {
    title: 'Acompanhe o atendimento',
    description: 'Consulte as atualizações pela sua conta ou pelo código do caso.',
  },
  {
    title: 'Converse e busque uma solução',
    description: 'Responda à empresa e acompanhe o desfecho pelo portal.',
  },
];

export function VisitorHome() {
  return (
    <div className="public-container public-portal">
      <section className="public-dark public-hero public-company-hero">
        <div className="relative z-10">
          <p className="public-eyebrow">Portal de atendimento</p>
          <h1>Como podemos ajudar você hoje?</h1>
          <p className="public-hero-copy">
            Registre uma reclamação, acompanhe seu atendimento e converse com a empresa em um só
            lugar.
          </p>
        </div>
        <PortalArtwork theme="portal" className="public-hero-art" />
      </section>

      <div className="public-grid public-actions">
        {actions.map(({ title, description, label, to, icon: Icon }, index) => (
          <section
            key={to}
            className={cn('public-surface public-action', index === 0 && 'public-action-primary')}
          >
            <span className="public-icon">
              <Icon aria-hidden="true" />
            </span>
            <div className="grow">
              <h2>{title}</h2>
              <p className="public-copy mt-2">{description}</p>
            </div>
            <div className="public-action-controls">
              <Link
                to={to}
                className={buttonVariants({
                  variant: index === 0 ? 'default' : 'outline',
                  className:
                    index === 0
                      ? 'public-button public-action-button'
                      : 'public-button public-action-button public-outline',
                })}
              >
                {label}
                <ArrowRightIcon aria-hidden="true" />
              </Link>
              {to === '/entrar' && (
                <Link to="/cadastro" className="public-link">
                  Criar conta
                </Link>
              )}
            </div>
          </section>
        ))}
      </div>

      <section className="public-steps" aria-labelledby="portal-steps">
        <h2 id="portal-steps" className="public-form-title">
          Como funciona
        </h2>
        <ol className="public-grid">
          {steps.map(({ title, description }, index) => (
            <li key={title} className="flex items-start gap-4">
              <span className="public-icon" aria-hidden="true">
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold">{title}</h3>
                <p className="public-copy mt-1">{description}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <ul className="public-assurances">
        <li>
          <ShieldCheckIcon aria-hidden="true" /> Opção de acesso sem identificação
        </li>
        <li>
          <MessagesSquareIcon aria-hidden="true" /> Atendimento digital
        </li>
        <li>
          <ListChecksIcon aria-hidden="true" /> Histórico do atendimento
        </li>
      </ul>
    </div>
  );
}
