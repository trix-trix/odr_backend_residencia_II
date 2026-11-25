import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
}

interface BreakdownCardProps {
  title: string;
  items: readonly BreakdownItem[];
  empty?: boolean;
  barClassName?: string;
}

export function BreakdownCard({ title, items, empty = false, barClassName }: BreakdownCardProps) {
  const isEmpty = empty || items.length === 0;
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardHeader className="pb-2">
        <h2 className="font-heading text-base font-medium">{title}</h2>
      </CardHeader>
      <CardContent>
        {isEmpty ? (
          <p className="py-4 text-sm text-muted-foreground">Sem dados no período.</p>
        ) : (
          <ul className="flex flex-col gap-3">
            {items.map((item) => {
              const ratio = total > 0 ? (item.count / total) * 100 : 0;
              const share = Math.round(ratio);
              return (
                <li key={item.key} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium text-foreground">
                      {item.label}
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <strong className="font-semibold text-foreground">{item.count}</strong> (
                      {share}%)
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="h-2 w-full overflow-hidden rounded-full bg-muted"
                  >
                    <div
                      className={cn(
                        'h-full rounded-full bg-primary transition-[width]',
                        item.count > 0 && 'min-w-1',
                        barClassName,
                      )}
                      style={{ width: `${ratio}%` }}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
