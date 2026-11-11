import type { ComponentProps, ReactNode } from 'react';

import { Spinner } from '@/components/ui/spinner';

interface SkeletonGroupProps {
  /** What a screen reader announces while the placeholders are shown. */
  label?: string;
  className?: string;
  children: ReactNode;
}

/** Wraps skeleton placeholders so assistive technology hears that content is loading. */
export function SkeletonGroup({ label = 'Carregando…', className, children }: SkeletonGroupProps) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** The generated spinner announces itself as "Loading"; this one speaks Portuguese. */
export function LoadingSpinner(props: ComponentProps<typeof Spinner>) {
  return <Spinner aria-label="Carregando" {...props} />;
}
