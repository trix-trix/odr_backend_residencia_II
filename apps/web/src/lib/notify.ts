import type { ReactNode } from 'react';

import { toast } from '@/components/ui/toast';

type NotifyType = 'success' | 'error' | 'info' | 'warning';

export interface NotifyOptions {
  description?: ReactNode;
  /** Milliseconds; 0 keeps the toast until dismissed. */
  timeout?: number;
}

function show(type: NotifyType, title: ReactNode, options: NotifyOptions = {}): string {
  // Without a mounted Toaster the manager has no listener, so this is a harmless no-op.
  return toast.add({
    type,
    title,
    description: options.description,
    timeout: options.timeout ?? (type === 'error' ? 8000 : undefined),
    priority: type === 'error' || type === 'warning' ? 'high' : 'low',
  });
}

/** Shows a toast. Each returns the toast id, usable with `toast.close(id)`. */
export const notify = {
  success: (title: ReactNode, options?: NotifyOptions) => show('success', title, options),
  error: (title: ReactNode, options?: NotifyOptions) => show('error', title, options),
  info: (title: ReactNode, options?: NotifyOptions) => show('info', title, options),
  warning: (title: ReactNode, options?: NotifyOptions) => show('warning', title, options),
};
