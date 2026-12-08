import {
  CreateAgreementRequest,
  NoAgreementReason,
  type AccountResponse,
  type AgreementParty,
  type AgreementResponse,
} from '@residencia/contracts';
import { ExternalLinkIcon, FileDownIcon, PenLineIcon, ShieldCheckIcon } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect } from '@/components/ui/native-select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { agreementPdfUrl, signedDocumentContentUrl } from '@/features/mediation/api';
import {
  useAnswerAgreement,
  useCreateAgreement,
  useCreateExternalEnvelope,
  useRecordNoAgreement,
  useSignatureProviderStatus,
  useTicketAgreements,
  useUploadSignedAgreementDocument,
} from '@/features/mediation/queries';
import { messageForError } from '@/lib/error-messages';
import { formatCountdown, formatDateTime } from '@/lib/format';
import {
  agreementPartyLabels,
  agreementStatusLabels,
  externalSignatureStatusLabels,
  noAgreementReasonLabels,
  signatureProviderLabels,
} from '@/lib/labels';
import { hasPermission } from '@/lib/permissions';
import { validate } from '@/lib/validate';

import {
  SignatureDialog,
  type SignatureSubmission,
  type SignedPdfSubmission,
} from './signature-dialog';

const TERMS_MAX_LENGTH = 5000;
const TermsRequest = CreateAgreementRequest.pick({ terms: true });

interface AgreementPanelProps {
  ticketId: string;
  account: AccountResponse;
}

export function AgreementPanel({ ticketId, account }: AgreementPanelProps) {
  const { data, error, isPending, isError, refetch } = useTicketAgreements(ticketId);
  const signatureStatus = useSignatureProviderStatus();
  const canFormalize = hasPermission(account, 'MEDIATION_FORMALIZE');

  if (isPending) {
    return (
      <SkeletonGroup className="flex flex-col gap-3">
        <Skeleton className="h-32 w-full" />
      </SkeletonGroup>
    );
  }

  if (isError) {
    return (
      <section className="flex flex-col gap-3">
        <h2 className="text-lg font-semibold">Acordo</h2>
        <QueryError
          message={messageForError(
            error,
            'Não foi possível carregar o acordo. Use o botão Tentar de novo.',
          )}
          onRetry={() => {
            void refetch();
          }}
        />
      </section>
    );
  }

  if (data.length === 0 && !canFormalize) {
    return null;
  }

  const externalEnabled = signatureStatus.data?.externalEnabled ?? false;
  const externalProvider = signatureStatus.data?.provider ?? 'INTERNAL';

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Acordo e Assinaturas</h2>

      {data.map((agreement) => (
        <AgreementItem
          key={agreement.id}
          ticketId={ticketId}
          agreement={agreement}
          account={account}
          canFormalize={canFormalize}
          externalEnabled={externalEnabled}
          externalProvider={externalProvider}
        />
      ))}

      {canFormalize ? (
        <>
          <NewAgreementForm ticketId={ticketId} />
          <NoAgreementForm ticketId={ticketId} />
        </>
      ) : null}
    </section>
  );
}

/** Which party the current account may sign for on a pending agreement, or null if none. */
function signablePartyFor(
  agreement: AgreementResponse,
  account: AccountResponse,
  canFormalize: boolean,
): AgreementParty | null {
  if (agreement.status !== 'PENDING') return null;
  const targetParty: AgreementParty | null =
    account.kind === 'CONSUMER' ? 'CONSUMER' : canFormalize ? 'COMPANY' : null;
  if (!targetParty) return null;
  const pending = agreement.acceptances.some(
    (acceptance) => acceptance.party === targetParty && acceptance.accepted === null,
  );
  return pending ? targetParty : null;
}

function acceptanceLabel(accepted: boolean | null): string {
  if (accepted === true) return 'Assinou';
  if (accepted === false) return 'Recusou';
  return 'Aguardando assinatura';
}

function AgreementItem({
  ticketId,
  agreement,
  account,
  canFormalize,
  externalEnabled,
  externalProvider,
}: {
  ticketId: string;
  agreement: AgreementResponse;
  account: AccountResponse;
  canFormalize: boolean;
  externalEnabled: boolean;
  externalProvider: AgreementResponse['signatureProvider'];
}) {
  const answer = useAnswerAgreement(ticketId);
  const uploadSignedPdf = useUploadSignedAgreementDocument(ticketId);
  const envelope = useCreateExternalEnvelope(ticketId);
  const [signOpen, setSignOpen] = useState(false);
  const [confirmingRefuse, setConfirmingRefuse] = useState(false);

  const partyToSign = signablePartyFor(agreement, account, canFormalize);
  const signingPending = answer.isPending || uploadSignedPdf.isPending;

  function sign(submission: SignatureSubmission) {
    setSignOpen(false);
    answer.mutate({
      agreementId: agreement.id,
      body: {
        accepted: true,
        termsHash: agreement.termsHash,
        signerName: submission.signerName,
        ...(submission.signerDocument ? { signerDocument: submission.signerDocument } : {}),
        consentConfirmed: submission.consentConfirmed,
      },
    });
  }

  function signWithPdf(submission: SignedPdfSubmission) {
    setSignOpen(false);
    uploadSignedPdf.mutate({
      agreementId: agreement.id,
      file: submission.file,
      body: {
        termsHash: agreement.termsHash,
        ...(submission.signerName ? { signerName: submission.signerName } : {}),
        ...(submission.signerDocument ? { signerDocument: submission.signerDocument } : {}),
        consentConfirmed: submission.consentConfirmed,
      },
    });
  }

  function refuse() {
    setConfirmingRefuse(false);
    answer.mutate({
      agreementId: agreement.id,
      body: { accepted: false, termsHash: agreement.termsHash },
    });
  }

  return (
    <article className="flex flex-col gap-3 rounded-xl bg-card p-4 text-sm text-card-foreground ring-1 ring-foreground/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-base font-medium">{agreementStatusLabels[agreement.status]}</span>
          <Badge variant="outline">{signatureProviderLabels[agreement.signatureProvider]}</Badge>
        </div>
        <a
          href={agreementPdfUrl(agreement.id)}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium hover:bg-muted"
        >
          <FileDownIcon aria-hidden="true" className="size-3.5" />
          Baixar Termo em PDF
        </a>
      </div>

      <span className="text-muted-foreground">
        {`Prazo para assinatura: ${formatDateTime(agreement.acceptanceDeadlineAt)}`}
        {agreement.status === 'PENDING'
          ? ` (${formatCountdown(agreement.acceptanceDeadlineAt)})`
          : null}
      </span>
      {agreement.effectiveAt !== null ? (
        <span className="text-muted-foreground">
          {`Em vigor desde ${formatDateTime(agreement.effectiveAt)}`}
        </span>
      ) : null}

      <div className="flex flex-col gap-1">
        <h3 className="font-medium">Termos</h3>
        <p className="rounded-lg bg-muted p-3 whitespace-pre-wrap break-words">{agreement.terms}</p>
        <p className="font-mono text-xs text-muted-foreground break-all">
          {`Hash dos termos (SHA-256): ${agreement.termsHash}`}
        </p>
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="font-medium">Assinaturas</h3>
        <ul className="flex flex-col gap-2">
          {agreement.acceptances.map((acceptance) => (
            <li
              key={acceptance.party}
              className="flex flex-col gap-1 rounded-lg border bg-muted/20 p-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium">
                  {`${agreementPartyLabels[acceptance.party]}: ${acceptanceLabel(acceptance.accepted)}`}
                </span>
                {acceptance.acceptedAt !== null ? (
                  <span className="text-xs text-muted-foreground">
                    {formatDateTime(acceptance.acceptedAt)}
                  </span>
                ) : null}
              </div>
              {acceptance.signature !== null ? (
                <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1 text-foreground">
                    <ShieldCheckIcon aria-hidden="true" className="size-3.5 text-(--brand-accent-ink)" />
                    {`Signatário: ${acceptance.signature.signerName}`}
                    {acceptance.signature.signerIdentifier
                      ? ` (${acceptance.signature.signerIdentifier})`
                      : ''}
                  </span>
                  <span>
                    {`Provedor: ${signatureProviderLabels[acceptance.signature.provider]}`}
                    {acceptance.signature.ipAddress ? ` · IP: ${acceptance.signature.ipAddress}` : ''}
                  </span>
                  <span className="font-mono text-[11px] break-all">
                    {`Hash da assinatura: ${acceptance.signature.signatureHash}`}
                  </span>
                  {acceptance.signature.signedDocument !== null ? (
                    <div className="mt-1 flex flex-col gap-1 rounded-md border bg-background/70 p-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="secondary" className="text-[10px]">
                          {`PDF Assinado (PAdES / ${acceptance.signature.signedDocument.digestAlgorithm})`}
                        </Badge>
                        {acceptance.signature.signedDocument.issuerCommonName ? (
                          <span>
                            {`Emissor: ${acceptance.signature.signedDocument.issuerCommonName}`}
                          </span>
                        ) : null}
                      </div>
                      {acceptance.signature.signedDocument.certificateSigningTime ? (
                        <span>
                          {`Data no certificado: ${formatDateTime(acceptance.signature.signedDocument.certificateSigningTime)}`}
                        </span>
                      ) : null}
                      <span className="font-mono text-[11px] break-all">
                        {`SHA-256 do PDF: ${acceptance.signature.signedDocument.sha256}`}
                      </span>
                      <div className="flex flex-wrap items-center gap-3 pt-0.5">
                        <a
                          href={signedDocumentContentUrl(
                            agreement.id,
                            acceptance.signature.signedDocument.id,
                          )}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-(--brand-accent-ink) underline"
                        >
                          <FileDownIcon aria-hidden="true" className="size-3" />
                          Baixar PDF assinado
                        </a>
                        <a
                          href="https://validar.iti.gov.br"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-muted-foreground underline hover:text-foreground"
                        >
                          Validar no ITI
                          <ExternalLinkIcon aria-hidden="true" className="size-3" />
                        </a>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </div>

      {agreement.externalEnvelopeId !== null ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-muted/30 p-3 text-xs">
          <div className="flex flex-col gap-0.5">
            <span className="font-medium">
              {`Envelope externo (${signatureProviderLabels[agreement.signatureProvider]}): ${externalSignatureStatusLabels[agreement.externalStatus]}`}
            </span>
            <span className="font-mono text-muted-foreground">{agreement.externalEnvelopeId}</span>
          </div>
          {agreement.externalSigningUrl !== null ? (
            <a
              href={agreement.externalSigningUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-(--brand-accent-ink) underline"
            >
              Abrir assinatura externa
              <ExternalLinkIcon aria-hidden="true" className="size-3.5" />
            </a>
          ) : null}
        </div>
      ) : canFormalize && externalEnabled && agreement.status === 'PENDING' ? (
        <div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={envelope.isPending}
            onClick={() => envelope.mutate(agreement.id)}
          >
            {envelope.isPending
              ? 'Enviando envelope…'
              : `Enviar para assinatura externa (${signatureProviderLabels[externalProvider]})`}
          </Button>
          {envelope.isError ? (
            <Alert variant="destructive" className="mt-2">
              <AlertDescription>
                {messageForError(
                  envelope.error,
                  'Não foi possível criar o envelope externo de assinatura.',
                )}
              </AlertDescription>
            </Alert>
          ) : null}
        </div>
      ) : null}

      {partyToSign !== null ? (
        confirmingRefuse ? (
          <ConfirmButtons
            disabled={signingPending}
            onConfirm={refuse}
            onCancel={() => setConfirmingRefuse(false)}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => setSignOpen(true)} disabled={signingPending} className="gap-1.5">
              <PenLineIcon aria-hidden="true" className="size-4" />
              Assinar acordo
            </Button>
            <Button
              variant="outline"
              disabled={signingPending}
              onClick={() => setConfirmingRefuse(true)}
            >
              Recusar acordo
            </Button>
          </div>
        )
      ) : null}

      {partyToSign !== null ? (
        <SignatureDialog
          open={signOpen}
          agreement={agreement}
          party={partyToSign}
          defaultName={account.name ?? ''}
          pending={signingPending}
          onOpenChange={setSignOpen}
          onConfirm={sign}
          onConfirmSignedPdf={signWithPdf}
        />
      ) : null}

      {answer.isSuccess || uploadSignedPdf.isSuccess ? (
        <p role="status" className="text-sm">
          Sua resposta foi registrada.
        </p>
      ) : null}
      {answer.isError || uploadSignedPdf.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              answer.error ?? uploadSignedPdf.error,
              'Não foi possível registrar sua resposta ao acordo. Tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
    </article>
  );
}

function ConfirmButtons({
  disabled,
  onConfirm,
  onCancel,
}: {
  disabled: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span>Confirmar?</span>
      <Button size="sm" disabled={disabled} onClick={onConfirm}>
        Sim
      </Button>
      <Button size="sm" variant="outline" disabled={disabled} onClick={onCancel}>
        Cancelar
      </Button>
    </div>
  );
}

/** Today as `AAAA-MM-DD` in local time, the format `<input type="date">` uses. */
function localToday(now: Date): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function deadlineProblem(day: string): string | undefined {
  if (day === '') return 'Escolha uma data.';
  return day < localToday(new Date()) ? 'Escolha uma data de hoje em diante.' : undefined;
}

/** The deadline is the close of the chosen local day, not its start. */
function endOfLocalDay(day: string): string {
  const [year, month, date] = day.split('-').map(Number) as [number, number, number];
  return new Date(year, month - 1, date, 23, 59, 59).toISOString();
}

interface NewAgreementErrors {
  terms?: string | undefined;
  deadline?: string | undefined;
}

function NewAgreementForm({ ticketId }: { ticketId: string }) {
  const id = useId();
  const create = useCreateAgreement(ticketId);
  const [terms, setTerms] = useState('');
  const [deadline, setDeadline] = useState('');
  const [errors, setErrors] = useState<NewAgreementErrors>({});

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const termsResult = validate(TermsRequest, { terms });
    const deadlineError = deadlineProblem(deadline);
    setErrors({ terms: termsResult.errors?.terms, deadline: deadlineError });
    if (termsResult.errors !== null || deadlineError !== undefined) {
      return;
    }
    create.mutate(
      { terms: termsResult.data.terms, acceptanceDeadlineAt: endOfLocalDay(deadline) },
      {
        onSuccess: () => {
          setTerms('');
          setDeadline('');
        },
      },
    );
  }

  return (
    // noValidate: the browser's min check would block the submit before our message shows.
    <form
      noValidate
      onSubmit={handleSubmit}
      className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10"
    >
      <h3 className="font-medium">Registrar acordo</h3>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-terms`}>Termos do acordo</Label>
        <Textarea
          id={`${id}-terms`}
          rows={5}
          value={terms}
          aria-invalid={errors.terms ? true : undefined}
          aria-describedby={errors.terms ? `${id}-terms-error` : undefined}
          onChange={(event) => setTerms(event.target.value)}
        />
        <div className="flex items-start justify-between gap-3 text-sm text-muted-foreground">
          {errors.terms ? (
            <p id={`${id}-terms-error`} role="alert" className="text-destructive">
              {errors.terms}
            </p>
          ) : (
            <span />
          )}
          <span className="shrink-0">{`${terms.length} de ${TERMS_MAX_LENGTH} caracteres`}</span>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-deadline`}>Aceitar até</Label>
        <Input
          id={`${id}-deadline`}
          type="date"
          min={localToday(new Date())}
          value={deadline}
          aria-invalid={errors.deadline ? true : undefined}
          aria-describedby={errors.deadline ? `${id}-deadline-error` : undefined}
          onChange={(event) => setDeadline(event.target.value)}
        />
        {errors.deadline ? (
          <p id={`${id}-deadline-error`} role="alert" className="text-sm text-destructive">
            {errors.deadline}
          </p>
        ) : null}
      </div>

      {create.isSuccess ? (
        <p role="status" className="text-sm">
          Acordo registrado. Ambas as partes precisam assinar para que entre em vigor.
        </p>
      ) : null}
      {create.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              create.error,
              'Não foi possível propor o acordo. Os dados continuam aqui; tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex justify-end">
        <Button type="submit" disabled={create.isPending}>
          Registrar acordo
        </Button>
      </div>
    </form>
  );
}

function NoAgreementForm({ ticketId }: { ticketId: string }) {
  const id = useId();
  const record = useRecordNoAgreement(ticketId);
  const [reason, setReason] = useState<NoAgreementReason | ''>('');
  const [confirming, setConfirming] = useState(false);

  function confirm() {
    setConfirming(false);
    if (reason !== '') {
      record.mutate({ reason });
    }
  }

  return (
    <div className="flex flex-col gap-4 rounded-xl p-4 ring-1 ring-foreground/10">
      <h3 className="font-medium">Registrar ausência de acordo</h3>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor={`${id}-reason`}>Motivo</Label>
        <NativeSelect
          id={`${id}-reason`}
          value={reason}
          onChange={(event) => {
            const value = event.target.value;
            setReason(value === '' ? '' : NoAgreementReason.parse(value));
            setConfirming(false);
          }}
        >
          <option value="">Escolha…</option>
          {NoAgreementReason.options.map((option) => (
            <option key={option} value={option}>
              {noAgreementReasonLabels[option]}
            </option>
          ))}
        </NativeSelect>
      </div>

      {confirming ? (
        <ConfirmButtons
          disabled={record.isPending}
          onConfirm={confirm}
          onCancel={() => setConfirming(false)}
        />
      ) : (
        <Button className="w-fit" disabled={reason === ''} onClick={() => setConfirming(true)}>
          Registrar ausência de acordo
        </Button>
      )}

      {record.isSuccess ? (
        <p role="status" className="text-sm">
          Ausência de acordo registrada.
        </p>
      ) : null}
      {record.isError ? (
        <Alert variant="destructive">
          <AlertDescription>
            {messageForError(
              record.error,
              'Não foi possível registrar o resultado. Os dados continuam aqui; tente de novo.',
            )}
          </AlertDescription>
        </Alert>
      ) : null}
    </div>
  );
}
