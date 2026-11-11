import { useState } from 'react';

import type { ConversationResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { messageForError } from '@/lib/error-messages';
import { conversationTypeLabels } from '@/lib/labels';

import { flattenMessages, useConversations, useMessages } from '../queries';
import { MessageComposer } from './message-composer';
import { MessageList } from './message-list';

/** The conversations of one chamado: attendance and, once it exists, mediation. */
export function ConversationPanel({
  ticketId,
  readOnly = null,
}: {
  ticketId: string;
  /** Why the viewer may not write; null when they may. */
  readOnly?: string | null;
}) {
  const conversations = useConversations(ticketId);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-lg font-semibold">Conversa</h2>

      {conversations.isPending ? (
        <SkeletonGroup className="flex flex-col gap-3">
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

      {conversations.data && conversations.data.length > 0 ? (
        <Conversations
          conversations={conversations.data}
          readOnly={readOnly}
          selectedId={selectedId}
          onSelect={setSelectedId}
        />
      ) : null}
    </section>
  );
}

function Conversations({
  conversations,
  selectedId,
  onSelect,
  readOnly,
}: {
  conversations: readonly ConversationResponse[];
  readOnly: string | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  // Falls back to the first one while nothing is chosen, or if the chosen one is gone.
  const current = conversations.find((c) => c.id === selectedId) ?? conversations[0];
  if (!current) return null;

  return (
    <div className="flex flex-col gap-4">
      {conversations.length > 1 ? (
        <div role="group" aria-label="Tipo de conversa" className="flex flex-wrap gap-2">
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

      {/* Keyed so each conversation keeps its own composer text and message pages. */}
      <ConversationView key={current.id} conversation={current} readOnly={readOnly} />
    </div>
  );
}

function ConversationView({
  conversation,
  readOnly,
}: {
  conversation: ConversationResponse;
  readOnly: string | null;
}) {
  const messages = useMessages(conversation.id);

  return (
    <div className="flex flex-col gap-4">
      <MessageList
        messages={flattenMessages(messages.data?.pages)}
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
      <MessageComposer
        conversationId={conversation.id}
        closed={conversation.closedAt !== null}
        readOnly={readOnly}
      />
    </div>
  );
}
