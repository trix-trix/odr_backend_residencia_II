import { useId, useState, type FormEvent } from 'react';
import { ExternalLinkIcon, FileDownIcon, FileUpIcon, ShieldCheckIcon } from 'lucide-react';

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
import { agreementPdfUrl } from '@/features/mediation/api';
import { agreementPartyLabels } from '@/lib/labels';

export interface SignatureSubmission {
  signerName: string;
  signerDocument?: string;
  consentConfirmed: true;
}

export interface SignedPdfSubmission {
  file: File;
  signerName?: string;
  signerDocument?: string;
  consentConfirmed: true;
}

type DialogMode = 'INTERNAL' | 'EXTERNAL_PDF';

interface SignatureDialogProps {
  open: boolean;
  agreement: AgreementResponse;
  party: AgreementParty;
  defaultName: string;
  pending: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (data: SignatureSubmission) => void;
  onConfirmSignedPdf: (data: SignedPdfSubmission) => void;
}

export function SignatureDialog({
  open,
  agreement,
  party,
  defaultName,
  pending,
  onOpenChange,
  onConfirm,
  onConfirmSignedPdf,
}: SignatureDialogProps) {
  const id = useId();
  const [mode, setMode] = useState<DialogMode>('INTERNAL');
  const [signerName, setSignerName] = useState(defaultName);
  const [signerDocument, setSignerDocument] = useState('');
  const [signedFile, setSignedFile] = useState<File | null>(null);
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!consent) {
      setError('Confirme que leu e concorda integralmente com os termos do acordo.');
      return;
    }

    const trimmedName = signerName.trim();
    const trimmedDoc = signerDocument.trim();

    if (mode === 'EXTERNAL_PDF') {
      if (!signedFile) {
        setError('Selecione o arquivo PDF assinado digitalmente para enviar.');
        return;
      }
      if (signedFile.type && signedFile.type !== 'application/pdf') {
        setError('Envie um arquivo no formato PDF (.pdf) assinado digitalmente.');
        return;
      }
      setError(null);
      onConfirmSignedPdf({
        file: signedFile,
        ...(trimmedName.length >= 2 ? { signerName: trimmedName } : {}),
        ...(trimmedDoc !== '' ? { signerDocument: trimmedDoc } : {}),
        consentConfirmed: true,
      });
      return;
    }

    if (trimmedName.length < 2) {
      setError('Informe seu nome completo para registrar a assinatura.');
      return;
    }
    setError(null);
    onConfirm({
      signerName: trimmedName,
      ...(trimmedDoc !== '' ? { signerDocument: trimmedDoc } : {}),
      consentConfirmed: true,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ShieldCheckIcon aria-hidden="true" className="size-5 text-(--brand-accent-ink)" />
            Assinar acordo
          </DialogTitle>
          <DialogDescription>
            Você está assinando como <strong>{agreementPartyLabels[party]}</strong>. Escolha entre a
            assinatura eletrônica interna ou o envio do PDF assinado no Gov.br / certificado digital
            (PAdES).
          </DialogDescription>
        </DialogHeader>

        {/* Toggle buttons, not tabs: there is no tabpanel or arrow-key handling to back a tablist. */}
        <div role="group" aria-label="Método de assinatura" className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            aria-pressed={mode === 'INTERNAL'}
            variant={mode === 'INTERNAL' ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setMode('INTERNAL');
              setError(null);
            }}
          >
            Assinatura Interna
          </Button>
          <Button
            type="button"
            aria-pressed={mode === 'EXTERNAL_PDF'}
            variant={mode === 'EXTERNAL_PDF' ? 'default' : 'outline'}
            size="sm"
            onClick={() => {
              setMode('EXTERNAL_PDF');
              setError(null);
            }}
          >
            Gov.br / Certificado (PDF)
          </Button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5 rounded-lg bg-muted/60 p-3 text-xs">
            <span className="font-medium text-foreground">Resumo dos termos</span>
            <p className="max-h-32 overflow-y-auto whitespace-pre-wrap break-words text-muted-foreground">
              {agreement.terms}
            </p>
            <span className="font-mono text-[11px] text-muted-foreground break-all">
              {`SHA-256: ${agreement.termsHash}`}
            </span>
          </div>

          {mode === 'EXTERNAL_PDF' ? (
            <div className="flex flex-col gap-3 rounded-lg border bg-muted/20 p-3 text-xs">
              <div className="flex flex-col gap-1">
                <span className="font-medium text-foreground">1. Baixe o termo oficial em PDF</span>
                <a
                  href={agreementPdfUrl(agreement.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1.5 rounded-md border bg-background px-2.5 py-1.5 font-medium hover:bg-muted"
                >
                  <FileDownIcon aria-hidden="true" className="size-3.5" />
                  Baixar Termo em PDF
                </a>
              </div>

              <div className="flex flex-col gap-1">
                <span className="font-medium text-foreground">
                  2. Assine gratuitamente no Assinador Gov.br (Prata/Ouro) ou ICP-Brasil
                </span>
                <a
                  href="https://assinador.iti.br"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex w-fit items-center gap-1 font-medium text-(--brand-accent-ink) underline"
                >
                  Abrir Assinador Gov.br (assinador.iti.br)
                  <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
                </a>
              </div>

              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`${id}-signed-pdf`} className="text-xs font-medium text-foreground">
                  3. Envie o PDF assinado digitalmente (PAdES / PKCS#7)
                </Label>
                <Input
                  id={`${id}-signed-pdf`}
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={(event) => {
                    const file = event.target.files?.[0] ?? null;
                    setSignedFile(file);
                    setError(null);
                  }}
                />
                <p className="text-[11px] text-muted-foreground">
                  O servidor valida a integridade criptográfica PAdES/PKCS#7 do PDF e extrai os
                  dados do certificado mascarando qualquer CPF/CNPJ (LGPD).
                </p>
              </div>
            </div>
          ) : (
            <>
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
            </>
          )}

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
            <Button type="submit" disabled={pending} className="gap-1.5">
              {mode === 'EXTERNAL_PDF' ? (
                <>
                  <FileUpIcon aria-hidden="true" className="size-4" />
                  {pending ? 'Validando PDF…' : 'Enviar PDF assinado'}
                </>
              ) : pending ? (
                'Assinando…'
              ) : (
                'Confirmar assinatura'
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
