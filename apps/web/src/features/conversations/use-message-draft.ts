import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';

import { conversationKeys } from './queries';

interface Draft {
  text: string;
  revision: string;
}

export function useMessageDraft(accountId: string | null, conversationId: string) {
  const queryClient = useQueryClient();
  const key = useMemo(
    () => conversationKeys.draft(accountId, conversationId),
    [accountId, conversationId],
  );
  const [local, setLocal] = useState<Draft>();

  // Keep authenticated drafts for the current company session. Logout clears the query cache.
  useQuery<Draft>({ queryKey: key, queryFn: skipToken, gcTime: Infinity, notifyOnChangeProps: [] });
  const subscribe = useCallback(
    (notify: () => void) => queryClient.getQueryCache().subscribe(notify),
    [queryClient],
  );
  const read = useCallback(() => queryClient.getQueryData<Draft>(key), [queryClient, key]);
  const cached = useSyncExternalStore(subscribe, read, read);
  const draft = accountId ? cached : local;

  const update = useCallback(
    (text: string) => {
      const value = { text, revision: crypto.randomUUID() };
      if (accountId) queryClient.setQueryData(key, value);
      else setLocal(value);
    },
    [accountId, key, queryClient],
  );

  function clearSent(sent: Draft | undefined) {
    const clear = (current: Draft | undefined) =>
      current && current.revision === sent?.revision ? { ...current, text: '' } : current;
    if (accountId) queryClient.setQueryData<Draft>(key, clear);
    else setLocal(clear);
  }

  return { draft, update, clearSent };
}
