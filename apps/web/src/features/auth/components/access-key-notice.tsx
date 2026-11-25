import { useId, useState } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';

type CopyStatus = 'idle' | 'copied' | 'failed';

/** Shows the access key once. The server keeps only a hash, so it cannot be shown again. */
export function AccessKeyNotice({
  accessKey,
  onConfirm,
}: {
  accessKey: string;
  onConfirm: () => void;
}) {
  const [saved, setSaved] = useState(false);
  const [copyStatus, setCopyStatus] = useState<CopyStatus>('idle');
  const checkboxId = useId();

  async function copyKey() {
    // Not available in insecure contexts, so it may be missing at runtime.
    const clipboard: Clipboard | undefined = navigator.clipboard;
    try {
      if (clipboard === undefined) throw new Error('Clipboard API unavailable');
      await clipboard.writeText(accessKey);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('failed');
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h2 className="text-lg font-medium">Chave Secreta de Acesso</h2>
        <p className="text-sm text-muted-foreground">
          Esta chave funciona como sua senha de retorno para consultar e responder aos seus
          chamados.
        </p>
      </div>

      <Alert variant="destructive">
        <AlertTitle>Atenção</AlertTitle>
        <AlertDescription>
          Guarde esta chave em local seguro. Ela é sua senha de retorno ao sistema, é exibida apenas
          uma vez e não pode ser recuperada.
        </AlertDescription>
      </Alert>

      <p
        data-testid="access-key"
        className="rounded-lg border bg-muted px-4 py-3 text-center font-mono text-2xl font-semibold tracking-[0.25em] tabular-nums select-all"
      >
        {accessKey}
      </p>

      <div className="flex flex-col gap-2">
        <Button type="button" variant="outline" onClick={copyKey}>
          Copiar chave
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {copyStatus === 'copied' ? 'Chave copiada' : null}
          {copyStatus === 'failed'
            ? 'Não foi possível copiar. Selecione a chave e copie manualmente.'
            : null}
        </p>
      </div>

      <div className="flex items-center gap-2">
        <Checkbox id={checkboxId} checked={saved} onCheckedChange={setSaved} />
        <Label htmlFor={checkboxId}>Guardei minha chave</Label>
      </div>

      <Button type="button" onClick={onConfirm} disabled={!saved}>
        Continuar
      </Button>
    </div>
  );
}
