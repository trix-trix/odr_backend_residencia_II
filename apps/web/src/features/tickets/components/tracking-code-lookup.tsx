import { useNavigate } from '@tanstack/react-router';
import { SearchIcon } from 'lucide-react';
import { useState, type FormEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getTicketByTrackingCode } from '@/features/tickets/api';
import { ApiRequestError } from '@/lib/api/client';
import { messageForError } from '@/lib/error-messages';

const NOT_FOUND = 'Nenhum caso encontrado com esse código de acompanhamento.';

export function TrackingCodeLookupForm() {
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = code.trim();
    if (!value) {
      setError('Informe o código de acompanhamento.');
      return;
    }
    setPending(true);
    setError(null);
    try {
      const ticket = await getTicketByTrackingCode(value);
      void navigate({ to: '/reclamacoes/$ticketId', params: { ticketId: ticket.id } });
    } catch (failure) {
      setError(
        failure instanceof ApiRequestError && failure.status === 404
          ? NOT_FOUND
          : messageForError(failure, 'Não foi possível consultar o código. Tente novamente.'),
      );
    } finally {
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} className="consumer-surface consumer-code-lookup">
      <span className="consumer-icon hidden sm:inline-grid">
        <SearchIcon aria-hidden />
      </span>
      <div className="min-w-0 flex flex-col gap-2">
        <Label htmlFor="tracking-code-lookup">Código de acompanhamento</Label>
        <Input
          id="tracking-code-lookup"
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Ex.: K7QM-4TXP-92HD"
          autoComplete="off"
          spellCheck={false}
          aria-invalid={error !== null || undefined}
          aria-describedby={error ? 'tracking-code-error' : undefined}
        />
      </div>
      <Button type="submit" disabled={pending} className="consumer-action self-end">
        {pending ? 'Consultando…' : 'Consultar'}
      </Button>
      {error ? (
        <Alert variant="destructive" id="tracking-code-error" className="col-span-full">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
    </form>
  );
}
