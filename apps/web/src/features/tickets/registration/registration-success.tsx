import { useEffect, useRef, useState } from 'react';

import { PageHeading } from '@/components/page-heading';
import { LoadingSpinner } from '@/components/loading';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { formatFileSize } from '@/lib/format';

import type { UploadItem } from './uploads';

type CopyState = 'idle' | 'copied' | 'failed';

const COPY_FAILED = 'Não foi possível copiar. Selecione o código e copie manualmente.';

function UploadRow({ item, onRetry }: { item: UploadItem; onRetry: () => void }) {
  const { file, status, error } = item;

  return (
    <li className="flex items-start justify-between gap-4 py-3">
      <div className="min-w-0 flex-1">
        <p className="font-medium break-words">{file.name}</p>
        <p className="text-sm text-muted-foreground">{formatFileSize(file.size)}</p>
        {status === 'error' ? (
          <p className="text-sm text-destructive">
            {error ?? 'Não foi possível enviar o arquivo.'}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-2 text-sm">
        {status === 'pending' || status === 'uploading' ? (
          <>
            <LoadingSpinner />
            <span>Enviando…</span>
          </>
        ) : null}
        {status === 'done' ? <span>Enviado</span> : null}
        {status === 'error' ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-label={`Reenviar ${file.name}`}
            onClick={onRetry}
          >
            Reenviar
          </Button>
        ) : null}
      </div>
    </li>
  );
}

/** Shown after the chamado is registered. Attachments that failed do not undo the registration. */
export function RegistrationSuccess({
  trackingCode,
  notice,
  anonymous,
  uploads,
  onRetryUpload,
  onViewTicket,
  onRegisterAnother,
}: {
  trackingCode: string;
  notice: string;
  anonymous: boolean;
  uploads: readonly UploadItem[];
  onRetryUpload: (index: number) => void;
  onViewTicket: () => void;
  onRegisterAnother?: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const anyFailed = uploads.some((item) => item.status === 'error');

  // Focus the result so screen readers announce it once the form is gone.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  async function copyCode() {
    // Declared optional: the clipboard API is missing outside secure contexts.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    if (!clipboard) {
      setCopyState('failed');
      return;
    }
    try {
      await clipboard.writeText(trackingCode);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  }

  return (
    <div className="consumer-surface consumer-form-panel consumer-stack consumer-wizard">
      <div className="flex flex-col gap-2">
        <PageHeading
          ref={headingRef}
          tabIndex={-1}
          className="outline-none"
          title="Reclamação registrada"
        />

        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted-foreground">
            {anonymous
              ? 'Código único de acesso e acompanhamento'
              : 'Código de acompanhamento (Protocolo do Chamado)'}
          </span>
          <p
            data-testid="tracking-code"
            className={
              anonymous
                ? 'rounded-lg border bg-muted px-4 py-3 text-center font-mono text-2xl font-semibold tracking-widest tabular-nums select-all'
                : 'font-mono text-2xl font-semibold tracking-widest break-all'
            }
          >
            {trackingCode}
          </p>
        </div>

        {anonymous ? (
          <Alert variant="destructive">
            <AlertTitle>Guarde este código em local seguro</AlertTitle>
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        ) : (
          <p className="text-sm">{notice}</p>
        )}
        <p className="text-sm text-muted-foreground">
          {anonymous
            ? 'Cada acesso anônimo permite apenas uma reclamação. Use este código em "Informar código de acesso" para retornar.'
            : 'Este código identifica o protocolo da sua reclamação. Você também encontra o caso em Minhas reclamações.'}
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="button" variant="outline" size="sm" onClick={() => void copyCode()}>
            Copiar código
          </Button>
          <p role="status" className="text-sm text-muted-foreground">
            {copyState === 'copied' ? 'Código copiado' : null}
            {copyState === 'failed' ? COPY_FAILED : null}
          </p>
        </div>
      </div>

      {uploads.length > 0 ? (
        <section className="flex flex-col gap-3">
          <h2 className="text-lg font-medium">Anexos</h2>
          {anyFailed ? (
            <Alert variant="destructive">
              <AlertTitle>Anexos pendentes</AlertTitle>
              <AlertDescription>
                Sua reclamação foi registrada, mas alguns anexos não foram enviados. Você pode
                reenviá-los.
              </AlertDescription>
            </Alert>
          ) : null}
          <ul className="divide-y">
            {uploads.map((item, index) => (
              <UploadRow
                key={`${index}-${item.file.name}`}
                item={item}
                onRetry={() => onRetryUpload(index)}
              />
            ))}
          </ul>
        </section>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button type="button" onClick={onViewTicket}>
          Ver minha reclamação
        </Button>
        {!anonymous && onRegisterAnother ? (
          <Button type="button" variant="outline" onClick={onRegisterAnother}>
            Registrar outra reclamação
          </Button>
        ) : null}
      </div>
    </div>
  );
}
