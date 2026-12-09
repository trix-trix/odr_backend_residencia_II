import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Maximize2Icon, Minimize2Icon } from 'lucide-react';

import type { ConversationResponse } from '@residencia/contracts';

import { SkeletonGroup } from '@/components/loading';
import { QueryError } from '@/components/query-error';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { messageForError } from '@/lib/error-messages';
import { formatDateTime } from '@/lib/format';
import { conversationTypeLabels } from '@/lib/labels';

import { flattenMessages, useConversations, useMessages } from '../queries';
import { useConversationStream } from '../use-conversation-stream';
import { MessageComposer } from './message-composer';
import { MessageList } from './message-list';

/** The conversations of one chamado: attendance and, once it exists, mediation. */
export function ConversationPanel({
  ticketId,
  readOnly = null,
  viewerId = null,
  attendantName,
  visible = true,
  expandable = false,
}: {
  ticketId: string;
  /** Why the viewer may not write; null when they may. */
  readOnly?: string | null;
  viewerId?: string | null;
  attendantName?: string | null;
  visible?: boolean;
  /** Offers a button that opens the conversation over the whole window. */
  expandable?: boolean;
}) {
  const conversations = useConversations(ticketId);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [visited, setVisited] = useState<string[]>([]);
  const hasConversations = (conversations.data?.length ?? 0) > 0;

  return (
    <section className="chat-panel min-w-0">
      {/* The tab already shows this title; the heading stays for screen readers. */}
      <h2 className="sr-only">Conversa</h2>

      <div className="chat-panel-content flex min-h-0 flex-1 flex-col gap-4">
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
            viewerId={viewerId}
            attendantName={attendantName}
            visible={visible}
            expandable={expandable}
            selectedId={selectedId}
            visited={visited}
            onSelect={(id) => {
              setSelectedId(id);
              setVisited((previous) => Array.from(new Set([...previous, id])));
            }}
          />
        ) : null}
      </div>
    </section>
  );
}

function Conversations({
  conversations,
  selectedId,
  visited,
  onSelect,
  readOnly,
  viewerId,
  attendantName,
  visible,
  expandable,
}: {
  conversations: readonly ConversationResponse[];
  readOnly: string | null;
  selectedId: string | null;
  visited: readonly string[];
  onSelect: (id: string) => void;
  viewerId: string | null;
  attendantName?: string | null;
  visible: boolean;
  expandable: boolean;
}) {
  // Falls back to the first one while nothing is chosen, or if the chosen one is gone.
  const current = conversations.find((c) => c.id === selectedId) ?? conversations[0];
  if (!current) return null;

  return (
    <div className="chat-conversations flex min-h-0 flex-1 flex-col gap-4">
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

      {conversations
        .filter(
          (conversation) =>
            conversation === current ||
            conversation === conversations[0] ||
            visited.includes(conversation.id),
        )
        .map((conversation) => (
          <div
            key={conversation.id}
            hidden={conversation !== current}
            className="chat-conversation-view"
          >
            <ChatWorkspace
              conversation={conversation}
              viewerId={viewerId}
              active={conversation === current}
              visible={visible}
              expandable={expandable}
              participant={attendantName}
              composer={
                <MessageComposer
                  conversationId={conversation.id}
                  accountId={viewerId}
                  closed={conversation.closedAt !== null}
                  readOnly={readOnly}
                />
              }
            />
          </div>
        ))}
    </div>
  );
}

export function ChatWorkspace({
  conversation,
  viewerId,
  participant,
  title = conversationTypeLabels[conversation.type],
  active = true,
  visible = true,
  expandable = false,
  actions,
  composer,
}: {
  conversation: ConversationResponse;
  viewerId: string | null;
  participant?: string | null;
  title?: string;
  active?: boolean;
  visible?: boolean;
  /** Offers a button that opens the conversation over the whole window. */
  expandable?: boolean;
  actions?: ReactNode;
  composer: ReactNode;
}) {
  const [expanded, setExpanded] = useState(false);
  const isExpanded = expandable && expanded && active && visible;
  useExpandedView(isExpanded, setExpanded);
  const { live } = useConversationStream(active ? conversation.id : '', conversation.ticketId);
  const messages = useMessages(conversation.id, { live, active });
  const history = useMemo(() => flattenMessages(messages.data?.pages), [messages.data?.pages]);

  return (
    <section className="chat-workspace" aria-label={title} data-expanded={isExpanded}>
      <header className="chat-header">
        <div className="chat-title">
          <h3 className="font-semibold wrap-anywhere">{title}</h3>
          {participant && <p className="text-sm wrap-anywhere">{participant}</p>}
          <p className="text-xs text-muted-foreground">
            Aberta em {formatDateTime(conversation.openedAt)}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border px-2.5 py-1 text-xs font-medium">
            {conversation.closedAt ? 'Encerrada' : 'Aberta'}
          </span>
          <span role="status" className="text-xs text-muted-foreground">
            {live ? 'Tempo real' : 'Atualização periódica'}
          </span>
          {actions}
          {expandable ? (
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-pressed={isExpanded}
              aria-label={isExpanded ? 'Sair da tela cheia' : 'Abrir conversa em tela cheia'}
              title={isExpanded ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}
              onClick={() => setExpanded(!isExpanded)}
            >
              {isExpanded ? <Minimize2Icon aria-hidden /> : <Maximize2Icon aria-hidden />}
            </Button>
          ) : null}
        </div>
      </header>
      <MessageList
        messages={history}
        viewerId={viewerId}
        active={active && visible}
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
      <footer className="chat-footer">{composer}</footer>
    </section>
  );
}

/** While the conversation covers the window: no page scroll behind it, and Escape leaves. */
function useExpandedView(expanded: boolean, setExpanded: (expanded: boolean) => void) {
  useEffect(() => {
    if (!expanded) return;
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = 'hidden';
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      // Escape inside a popover or menu closes that popup, not the full view.
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('[role="dialog"], [role="menu"], [role="listbox"]')) return;
      setExpanded(false);
    }
    document.addEventListener('keydown', onKeyDown);
    return () => {
      root.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [expanded, setExpanded]);
}
