import { useId, useState, type FormEvent } from 'react';

import {
  ChooseResolutionPathRequest,
  CloseTicketRequest,
  ForwardToMediationRequest,
  ResolutionPath,
  ResolveTicketRequest,
  type AccountResponse,
  type TicketResponse,
  type TicketStatus,
} from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Textarea } from '@/components/ui/textarea';
import { useForwardToMediation } from '@/features/mediation/queries';
import {
  useChooseResolutionPath,
  useCloseTicket,
  useResolveTicket,
} from '@/features/tickets/queries';
import { messageForError } from '@/lib/error-messages';
import { mediationEnabled } from '@/lib/features';
import { resolutionPathLabels } from '@/lib/labels';
import { hasPermission } from '@/lib/permissions';
import { validate, type FieldErrors } from '@/lib/validate';

const NOTE_MAX_LENGTH = 500;
const RESOLUTION_MAX_LENGTH = 5000;
const IN_WORK: readonly TicketStatus[] = ['IN_SERVICE', 'IN_NEGOTIATION', 'IN_MEDIATION'];

interface Note {
  text: string;
  /** Shown to the consumer; staff notes are internal otherwise. */
  isPublic: boolean;
}

const EMPTY_NOTE: Note = { text: '', isPublic: false };

/** An empty note is left out of the request rather than sent as "". */
function optionalNote(note: Note): { note?: string; notePublic?: boolean } {
  const trimmed = note.text.trim();
  return trimmed === '' ? {} : { note: trimmed, notePublic: note.isPublic };
}

/** Each block owns its hooks and state, so one block's error never shows in another. */
export function TicketResolutionActions({
  ticket,
  account,
}: {
  ticket: TicketResponse;
  account: AccountResponse;
}) {
  const headingId = useId();
  const canRespond = hasPermission(account, 'TICKET_RESPOND');
  const canClose = hasPermission(account, 'TICKET_CLOSE');
  if (!canRespond && !canClose) return null;
  // Provisional order (TODO.md): resolve while in service, close once resolved.
  const showResolve = canRespond && IN_WORK.includes(ticket.status);
  const showClose = canClose && ticket.status === 'RESOLVED';
  const mediation = mediationEnabled();
  const paths = mediation
    ? ResolutionPath.options
    : ResolutionPath.options.filter((path) => path !== 'MEDIATION');

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-6">
      <h3 id={headingId} className="text-base font-semibold">
        Resolução
      </h3>
      {ticket.status === 'CLOSED' ? (
        <p className="text-sm text-muted-foreground">Este caso está encerrado.</p>
      ) : showResolve || showClose ? (
        <>
          {showResolve && (
            <>
              {mediation && <ChoosePathBlock ticketId={ticket.id} />}
              {mediation && <MediationBlock ticketId={ticket.id} />}
              <ResolveBlock ticketId={ticket.id} paths={paths} />
            </>
          )}
          {showClose && <CloseBlock ticketId={ticket.id} />}
        </>
      ) : (
        <p className="text-sm text-muted-foreground">
          {ticket.status === 'RESOLVED'
            ? 'Caso resolvido. Aguardando o encerramento.'
            : 'O caso pode ser resolvido depois que alguém assumir o atendimento.'}
        </p>
      )}
    </section>
  );
}

function ErrorText({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-sm text-destructive">
      {message}
    </p>
  );
}

function ActionFeedback({
  failed,
  error,
  succeeded,
  successMessage,
  failureMessage,
}: {
  failed: boolean;
  error: unknown;
  succeeded: boolean;
  successMessage: string;
  failureMessage: string;
}) {
  if (failed) {
    return (
      <Alert variant="destructive">
        <AlertDescription>{messageForError(error, failureMessage)}</AlertDescription>
      </Alert>
    );
  }
  if (succeeded) {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        {successMessage}
      </p>
    );
  }
  return null;
}

function ResolutionPathSelect({
  id,
  label,
  value,
  error,
  onChange,
  options = ResolutionPath.options,
}: {
  id: string;
  label: string;
  value: string;
  error: string | undefined;
  onChange: (value: string) => void;
  options?: readonly ResolutionPath[];
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <NativeSelect
        id={id}
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        onChange={(event) => onChange(event.target.value)}
      >
        <NativeSelectOption value="">Escolha…</NativeSelectOption>
        {options.map((path) => (
          <NativeSelectOption key={path} value={path}>
            {resolutionPathLabels[path]}
          </NativeSelectOption>
        ))}
      </NativeSelect>
      <ErrorText id={`${id}-error`} message={error} />
    </div>
  );
}

/** A staff note: internal unless the box is ticked, as the andamento shows it. */
function NoteField({
  id,
  value,
  onChange,
}: {
  id: string;
  value: Note;
  onChange: (value: Note) => void;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>Observação (opcional)</Label>
      <Textarea
        id={id}
        rows={2}
        maxLength={NOTE_MAX_LENGTH}
        value={value.text}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
      />
      <div className="flex items-center gap-2">
        <Checkbox
          id={`${id}-public`}
          checked={value.isPublic}
          onCheckedChange={(checked) => onChange({ ...value, isPublic: checked })}
        />
        <Label htmlFor={`${id}-public`} className="font-normal">
          Mostrar esta observação ao consumidor
        </Label>
      </div>
      <p className="text-xs text-muted-foreground">
        Sem marcar, só a equipe vê a observação no andamento.
      </p>
    </div>
  );
}

function ChoosePathBlock({ ticketId }: { ticketId: string }) {
  const id = useId();
  const titleId = `${id}-title`;
  const mutation = useChooseResolutionPath(ticketId);
  const [path, setPath] = useState('');
  const [note, setNote] = useState<Note>(EMPTY_NOTE);
  const [errors, setErrors] = useState<FieldErrors>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(ChooseResolutionPathRequest, { path, ...optionalNote(note) });
    if (result.errors !== null) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    mutation.mutate(result.data, {
      onSuccess: () => {
        setPath('');
        setNote(EMPTY_NOTE);
      },
    });
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h4 id={titleId} className="text-sm font-semibold">
        Caminho de resolução
      </h4>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <ResolutionPathSelect
          id={`${id}-path`}
          label="Como será resolvido?"
          value={path}
          error={errors.path}
          onChange={setPath}
        />
        <NoteField id={`${id}-note`} value={note} onChange={setNote} />
        <div>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Registrar caminho'}
          </Button>
        </div>
      </form>
      <ActionFeedback
        failed={mutation.isError}
        error={mutation.error}
        succeeded={mutation.isSuccess}
        successMessage="Caminho registrado."
        failureMessage="Não foi possível registrar o caminho de resolução. Tente de novo."
      />
    </section>
  );
}

function MediationBlock({ ticketId }: { ticketId: string }) {
  const id = useId();
  const titleId = `${id}-title`;
  const mutation = useForwardToMediation(ticketId);
  const [note, setNote] = useState<Note>(EMPTY_NOTE);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(ForwardToMediationRequest, optionalNote(note));
    if (result.errors !== null) return;
    mutation.mutate(result.data, {
      onSuccess: () => setNote(EMPTY_NOTE),
    });
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h4 id={titleId} className="text-sm font-semibold">
        Mediação
      </h4>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <NoteField id={`${id}-note`} value={note} onChange={setNote} />
        <div>
          <Button type="submit" variant="outline" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Encaminhar à mediação'}
          </Button>
        </div>
      </form>
      <ActionFeedback
        failed={mutation.isError}
        error={mutation.error}
        succeeded={mutation.isSuccess}
        successMessage="Caso encaminhado à mediação."
        failureMessage="Não foi possível encaminhar o caso à mediação. Tente de novo."
      />
    </section>
  );
}

function ResolveBlock({ ticketId, paths }: { ticketId: string; paths: readonly ResolutionPath[] }) {
  const id = useId();
  const titleId = `${id}-title`;
  const mutation = useResolveTicket(ticketId);
  const [resolutionPath, setResolutionPath] = useState('');
  const [resolution, setResolution] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validate(ResolveTicketRequest, { resolutionPath, resolution });
    if (result.errors !== null) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    mutation.mutate(result.data, {
      onSuccess: () => {
        setResolutionPath('');
        setResolution('');
      },
    });
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h4 id={titleId} className="text-sm font-semibold">
        Resolver o caso
      </h4>
      <form noValidate onSubmit={submit} className="flex flex-col gap-4">
        <ResolutionPathSelect
          id={`${id}-path`}
          label="Caminho usado"
          value={resolutionPath}
          error={errors.resolutionPath}
          onChange={setResolutionPath}
          options={paths}
        />
        <div className="flex flex-col gap-1.5">
          <Label htmlFor={`${id}-resolution`}>Resolução</Label>
          <Textarea
            id={`${id}-resolution`}
            rows={4}
            maxLength={RESOLUTION_MAX_LENGTH}
            value={resolution}
            aria-invalid={errors.resolution ? true : undefined}
            aria-describedby={errors.resolution ? `${id}-resolution-error` : undefined}
            onChange={(event) => setResolution(event.target.value)}
          />
          <p className="text-sm text-muted-foreground">
            {`${resolution.length} de ${RESOLUTION_MAX_LENGTH} caracteres`}
          </p>
          <ErrorText id={`${id}-resolution-error`} message={errors.resolution} />
        </div>
        <div>
          <Button type="submit" disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Resolver caso'}
          </Button>
        </div>
      </form>
      <ActionFeedback
        failed={mutation.isError}
        error={mutation.error}
        succeeded={mutation.isSuccess}
        successMessage="Caso resolvido."
        failureMessage="Não foi possível registrar a resolução. Tente de novo."
      />
    </section>
  );
}

function CloseBlock({ ticketId }: { ticketId: string }) {
  const id = useId();
  const titleId = `${id}-title`;
  const mutation = useCloseTicket(ticketId);
  const [note, setNote] = useState<Note>(EMPTY_NOTE);
  const [confirming, setConfirming] = useState(false);

  // Closing is final for the team, so the first click only asks for confirmation.
  function close() {
    const result = validate(CloseTicketRequest, optionalNote(note));
    if (result.errors !== null) {
      setConfirming(false);
      return;
    }
    mutation.mutate(result.data, {
      onSuccess: () => {
        setNote(EMPTY_NOTE);
        setConfirming(false);
      },
    });
  }

  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-4">
      <h4 id={titleId} className="text-sm font-semibold">
        Encerrar o caso
      </h4>
      <NoteField id={`${id}-note`} value={note} onChange={setNote} />
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-sm font-medium">Confirmar encerramento?</p>
          <Button type="button" onClick={close} disabled={mutation.isPending}>
            {mutation.isPending ? 'Enviando…' : 'Sim, encerrar'}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirming(false)}
            disabled={mutation.isPending}
          >
            Cancelar
          </Button>
        </div>
      ) : (
        <div>
          <Button type="button" variant="outline" onClick={() => setConfirming(true)}>
            Encerrar caso
          </Button>
        </div>
      )}
      <ActionFeedback
        failed={mutation.isError}
        error={mutation.error}
        succeeded={mutation.isSuccess}
        successMessage="Caso encerrado."
        failureMessage="Não foi possível encerrar o caso. Tente de novo."
      />
    </section>
  );
}
