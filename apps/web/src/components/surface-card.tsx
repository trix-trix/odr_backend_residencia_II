import { cva, type VariantProps } from 'class-variance-authority';
import type { ComponentProps } from 'react';

import { cn } from '@/lib/utils';

const surfaceCardVariants = cva(
  'flex flex-col rounded-(--radius-surface) border text-card-foreground transition-[border-color,background-color] duration-150 ease-out',
  {
    variants: {
      variant: {
        default: 'border-(--border-subtle) bg-(--surface-elevated)',
        subtle: 'border-(--border-subtle) bg-(--surface-subtle)',
        interactive:
          'border-(--border-subtle) bg-(--surface-elevated) outline-none hover:border-(--border-strong) focus-within:border-(--border-strong) focus-visible:ring-3 focus-visible:ring-ring/50',
      },
      padding: { none: 'p-0', sm: 'gap-3 p-3', md: 'gap-4 p-4', lg: 'gap-6 p-6' },
    },
    defaultVariants: { variant: 'default', padding: 'md' },
  },
);

type SurfaceCardProps = ComponentProps<'div'> &
  VariantProps<typeof surfaceCardVariants> & {
    /** The element to render, so a panel can be a landmark `section` or a self-contained `article`. */
    as?: 'div' | 'section' | 'article';
  };

/** A surface on the page background: the plain container every panel and card builds on. */
export function SurfaceCard({
  as: Tag = 'div',
  variant,
  padding,
  className,
  ...props
}: SurfaceCardProps) {
  return (
    <Tag
      data-slot="surface-card"
      data-variant={variant ?? 'default'}
      className={cn(surfaceCardVariants({ variant, padding }), className)}
      {...props}
    />
  );
}
