import type { ReactNode } from 'react';

import { Toaster } from '@/components/ui/toast';

/** Mounts the app's single toast viewport; render once near the root. */
export function AppToaster({ children }: { children?: ReactNode }) {
  // shortcut: 5s default, errors stay 8s in lib/notify.ts; revisit if toasts carry long text.
  return (
    <Toaster timeout={5000} limit={3}>
      {children}
    </Toaster>
  );
}
