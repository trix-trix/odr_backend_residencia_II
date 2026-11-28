import { useId, useState, type FormEvent } from 'react';
import { ShieldCheckIcon } from 'lucide-react';

import type { AgreementParty, AgreementResponse } from '@residencia/contracts';

import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { agreementPartyLabels } from '@/lib/labels';

export interface SignatureSubmission {
  signerName: string;
  signerDocument?: string;
  consentConfirmed: true;
}

interface SignatureDialogProps {
  open: boolean;
  agreement: AgreementResponse;
  party: AgreementParty;
  defaultName: string;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: SignatureSubmission) => void;
}

export function SignatureDialog({
  open,
  agreement,
  party,
  defaultName,
  pending,
  onOpenChange,
  onConfirm,
}: SignatureDialogProps) {
  const id = useId();
  const [signerName, setSignerName] = useState(defaultName);
  const [signerDocument, setSignerDocument] = useState('');
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmedName = signerName.trim();
    if (trimmedName.length < 2) {
      setError('Informe seu nome completo para registrar a assinatura.');
      return;
    }
    if (!consent) {
      setError('Confirme que leu e concorda integralmente com os termos do acordo.');
      return;
    }
    setError(null);
    const trimmedDoc = signerDocument.trim();
    onConfirm({
      signerName: trimmedName,
      ...(trimmedDoc !== '' ? { signerDocument: trimmedDoc } : {}),
      consentConfirmed: true,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheckIcon aria-hidden="true" className="size-5 text-primary" />
            Assinar acordo eletronicamente
          </DialogTitle>
          <DialogDescription>
            Você está assinando como <strong>{agreementPartyLabels[party]}</strong>. A assinatura
            registra data/hora, IP, navegador e o hash SHA-256 dos termos abaixo.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-3 text-xs">
            <span className="font-medium text-foreground">Resumo dos termos</span>
            <p className="max-h-36 overflow-y-auto whitespace-pre-wrap break-words text-muted-foreground">
              {agreement.terms}
            </p>
            <span className="font-mono text-[11px] text-muted-foreground break-all">
              {`SHA-256: ${agreement.termsHash}`}
            </span>
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-name`}>Nome completo do signatário</Label>
            <Input
              id={`${id}-name`}
              value={signerName}
              onChange={(event) => {
                setSignerName(event.target.value);
                setError(null);
              }}
              placeholder="Digite seu nome completo"
              maxLength={160}
              required
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <Label htmlFor={`${id}-document`}>CPF ou CNPJ (opcional)</Label>
            <Input
              id={`${id}-document`}
              value={signerDocument}
              onChange={(event) => {
                setSignerDocument(event.target.value);
                setError(null);
              }}
              placeholder="000.000.000-00"
              maxLength={32}
            />
            <p className="text-xs text-muted-foreground">
              Por segurança (LGPD), o documento é armazenado apenas em hash SHA-256 e exibido de
              forma mascarada no comprovante.
            </p>
          </div>

          <div className="flex items-start gap-2.5">
            <Checkbox
              id={`${id}-consent`}
              checked={consent}
              onCheckedChange={(checked) => {
                setConsent(checked);
                setError(null);
              }}
            />
            <Label htmlFor={`${id}-consent`} className="text-sm font-normal leading-snug">
              Declaro que li e concordo integralmente com os termos do acordo acima e autorizo o
              registro eletrônico desta assinatura.
            </Label>
          </div>

          {error !== null ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={pending}
              onClick={() => onOpenChange(false)}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={pending}>
              {pending ? 'Assinando…' : 'Confirmar assinatura'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
