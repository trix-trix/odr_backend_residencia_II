import { useState } from 'react';

import type { ConversationResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { conversationTypeLabels } from '@/lib/labels';
import { cn } from '@/lib/utils';

import { flattenMessages, useConversations, useMessages } from '../queries';
import { useConversationStream } from '../use-conversation-stream';
import { MessageComposer } from './message-composer';
import { MessageList } from './message-list';

/** The conversations of one chamado: attendance and, once it exists, mediation. */
export function ConversationPanel({
  ticketId,
  readOnly = null,
  viewer = 'CONSUMER',
  viewerId = null,
  attendantName,
}: {
  ticketId: string;
  /** Why the viewer may not write; null when they may. */
  readOnly?: string | null;
  viewer?: 'CONSUMER' | 'EMPLOYEE';
  viewerId?: string | null;
  attendantName?: string | null;
}) {
  const conversations = useConversations(ticketId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const hasConversations = (conversations.data?.length ?? 0) > 0;

  return (
    <section
      className={cn(
        'flex min-w-0 flex-col gap-4',
        hasConversations && 'h-[min(68dvh,52rem)] min-h-[26rem] max-h-[calc(100dvh-8rem)]',
      )}
    >
      <h2 className="shrink-0 text-lg font-semibold">Conversa</h2>

      <div className="flex min-h-0 flex-1 flex-col gap-4">
        {conversations.isPending ? (
          <SkeletonGroup className="flex min-h-0 flex-1 flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </SkeletonGroup>
        ) : null}

        {conversations.isError ? (
          <QueryError
            message={messageForError(
              conversations.error,
              'Não foi possível carregar a conversa. Use o botão Tentar de novo.',
            )}
            onRetry={() => void conversations.refetch()}
          />
        ) : null}

        {conversations.data?.length === 0 ? (
          <Empty>
            <EmptyDescription>Ainda não há conversa neste caso.</EmptyDescription>
          </Empty>
        ) : null}

        {hasConversations ? (
          <Conversations
            conversations={conversations.data ?? []}
            readOnly={readOnly}
            viewer={viewer}
            viewerId={viewerId}
            attendantName={attendantName}
            selectedId={selectedId}
            onSelect={setSelectedId}
          />
        ) : null}
      </div>
    </section>
  );
}

function Conversations({
  conversations,
  selectedId,
  onSelect,
  readOnly,
  viewer,
  viewerId,
  attendantName,
}: {
  conversations: readonly ConversationResponse[];
  readOnly: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  viewer: 'CONSUMER' | 'EMPLOYEE';
  viewerId: string | null;
  attendantName?: string | null;
}) {
  // Falls back to the first one while nothing is chosen, or if the chosen one is gone.
  const current = conversations.find((c) => c.id === selectedId) ?? conversations[0];
  if (!current) return null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {conversations.length > 1 ? (
        <div role="group" aria-label="Tipo de conversa" className="flex shrink-0 flex-wrap gap-2">
          {conversations.map((conversation) => (
            <Button
              key={conversation.id}
              type="button"
              size="sm"
              variant={conversation.id === current.id ? 'default' : 'outline'}
              aria-pressed={conversation.id === current.id}
              onClick={() => onSelect(conversation.id)}
            >
              {conversationTypeLabels[conversation.type]}
            </Button>
          ))}
        </div>
      ) : null}

      <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border bg-muted/20 px-4 py-3">
        <div className="min-w-0">
          <p className="font-medium">{conversationTypeLabels[current.type]}</p>
          {attendantName && <p className="text-sm wrap-anywhere">{attendantName}</p>}
          <p className="text-xs text-muted-foreground">
            Aberta em {formatDateTime(current.openedAt)}
          </p>
        </div>
        <span className="rounded-full border px-2.5 py-1 text-xs font-medium text-muted-foreground">
          {current.closedAt ? 'Encerrada' : 'Aberta'}
        </span>
      </header>

      {/* Keyed so each conversation keeps its own composer text and message pages. */}
      <ConversationView
        key={current.id}
        conversation={current}
        readOnly={readOnly}
        viewer={viewer}
        viewerId={viewerId}
      />
    </div>
  );
}

function ConversationView({
  conversation,
  readOnly,
  viewer,
  viewerId,
}: {
  conversation: ConversationResponse;
  readOnly: string | null;
  viewer: 'CONSUMER' | 'EMPLOYEE';
  viewerId: string | null;
}) {
  const { live } = useConversationStream(conversation.id, conversation.ticketId);
  const messages = useMessages(conversation.id, { live });

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {live ? (
        <span
          role="status"
          aria-label="Conversa em tempo real"
          className="w-fit rounded-full border border-emerald-600/30 bg-emerald-600/10 px-2.5 py-1 text-xs font-medium text-emerald-800"
        >
          Tempo real
        </span>
      ) : viewer === 'CONSUMER' ? (
        <span role="status" className="text-xs text-muted-foreground">
          Atualização periódica
        </span>
      ) : null}
      <MessageList
        messages={flattenMessages(messages.data?.pages)}
        viewer={viewer}
        viewerId={viewerId}
        loading={messages.isPending}
        error={
          messages.isError
            ? messageForError(
                messages.error,
                'Não foi possível carregar as mensagens. Use o botão Tentar de novo.',
              )
            : null
        }
        onRetry={() => void messages.refetch()}
        hasMore={messages.hasNextPage}
        loadingMore={messages.isFetchingNextPage}
        onLoadMore={() => void messages.fetchNextPage()}
      />
      <div className="shrink-0">
        <MessageComposer
          conversationId={conversation.id}
          closed={conversation.closedAt !== null}
          readOnly={readOnly}
        />
      </div>
    </div>
  );
}
