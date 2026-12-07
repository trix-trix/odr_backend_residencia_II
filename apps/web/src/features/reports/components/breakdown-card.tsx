import { Card, CardContent, CardHeader } from '@/components/ui/card';
import { cn } from '@/lib/utils';

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
}

const percentage = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

const palette = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-3)',
  'var(--chart-4)',
  'var(--chart-5)',
];

const statusColors: Record<string, string> = {
  SUBMITTED: 'var(--chart-status-submitted)',
  ROUTED: 'var(--chart-status-routed)',
  IN_SERVICE: 'var(--chart-status-in-service)',
  IN_NEGOTIATION: 'var(--chart-status-in-negotiation)',
  IN_MEDIATION: 'var(--chart-status-in-mediation)',
  RESOLVED: 'var(--chart-status-resolved)',
  CLOSED: 'var(--chart-status-closed)',
};

interface BreakdownCardProps {
  title: string;
  items: readonly BreakdownItem[];
  empty?: boolean;
  variant?: 'bars' | 'donut' | 'columns';
}

export function BreakdownCard({
  title,
  items,
  empty = false,
  variant = 'bars',
}: BreakdownCardProps) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const maximum = items.reduce((max, item) => Math.max(max, item.count), 1);
  const values = items.map((item, index) => {
    const color = statusColors[item.key] ?? palette[index % palette.length] ?? 'var(--chart-1)';
    const ratio = total > 0 ? (item.count / total) * 100 : 0;
    const previousCount = items.slice(0, index).reduce((sum, previous) => sum + previous.count, 0);
    const start = total > 0 ? (previousCount / total) * 100 : 0;
    return { ...item, color, ratio, stop: `${color} ${start}% ${start + ratio}%` };
  });

  return (
    <Card className="consumer-surface staff-chart">
      <CardHeader className="pb-2">
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
      </CardHeader>
      <CardContent>
        {empty || total === 0 ? (
          <p className="py-4 text-sm text-muted-foreground">Sem dados no período.</p>
        ) : (
          <div
            className={cn('staff-chart-body', variant === 'donut' && 'staff-chart-donut-layout')}
          >
            {variant === 'donut' && (
              <div
                className="staff-chart-donut"
                aria-hidden
                style={{
                  backgroundImage: `conic-gradient(${values.map(({ stop }) => stop).join(', ')})`,
                }}
              >
                <span>{total}</span>
              </div>
            )}
            {variant === 'columns' && (
              <div className="staff-chart-columns" aria-hidden>
                {values.map(({ key, label, color, count }, index) => (
                  <span key={key} title={label}>
                    <i style={{ height: `${(count / maximum) * 100}%`, backgroundColor: color }} />
                    <b>{index + 1}</b>
                  </span>
                ))}
              </div>
            )}
            <ul className="flex min-w-0 flex-col gap-3">
              {values.map(({ key, label, count, ratio, color }, index) => (
                <li key={key} className="flex flex-col gap-1.5">
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-baseline font-medium">
                      {variant === 'donut' && (
                        <i
                          className="staff-chart-dot shrink-0"
                          aria-hidden
                          style={{ backgroundColor: color }}
                        />
                      )}
                      {variant === 'columns' && (
                        <span className="consumer-caption mr-2 shrink-0" aria-hidden>
                          {index + 1}.
                        </span>
                      )}
                      <span className="min-w-0 whitespace-normal wrap-anywhere">{label}</span>
                    </span>
                    <span className="shrink-0 tabular-nums text-muted-foreground">
                      <strong className="font-semibold text-foreground">{count}</strong> (
                      {percentage.format(ratio)}%)
                    </span>
                  </div>
                  {variant === 'bars' && (
                    <div aria-hidden className="h-2 w-full overflow-hidden rounded-sm bg-muted">
                      <div
                        className={cn('h-full rounded-sm', count > 0 && 'min-w-1')}
                        style={{ width: `${ratio}%`, backgroundColor: color }}
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
