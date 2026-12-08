import { Bar, BarChart, CartesianGrid, Label, Pie, PieChart, XAxis, YAxis } from 'recharts';

import { Card, CardContent, CardHeader } from '@/components/ui/card';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from '@/components/ui/chart';
import { cn } from '@/lib/utils';

export interface BreakdownItem {
  key: string;
  label: string;
  count: number;
}

const percentage = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('pt-BR');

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
  // Satisfaction runs from amber (worst) through neutral gray to green (best).
  SCORE_1: 'var(--chart-4)',
  SCORE_2: 'var(--chart-3)',
  SCORE_3: 'var(--chart-5)',
  SCORE_4: 'var(--chart-1)',
  SCORE_5: 'var(--chart-2)',
};

const chartConfig = { count: { label: 'Quantidade' } } satisfies ChartConfig;

// Recharts 3.8 paints tick values with a fixed #666 that chart.tsx no longer targets.
const axisInk = '[&_.recharts-cartesian-axis-tick-value]:fill-muted-foreground';

interface BreakdownCardProps {
  title: string;
  items: readonly BreakdownItem[];
  empty?: boolean;
  variant?: 'bars' | 'donut' | 'columns';
}

interface ChartDatum extends BreakdownItem {
  rank: string;
  fill: string;
  ratio: number;
}

interface RankTickProps {
  x?: number | string;
  y?: number | string;
  payload?: { value?: string | number; index?: number };
}

// Axes show the item's number; the full label lives in the legend list and in a native SVG title.
function rankTick(data: readonly ChartDatum[]) {
  return function RankTick({ x = 0, y = 0, payload }: RankTickProps) {
    const datum = data[payload?.index ?? -1];
    return (
      <svg x={x} y={y} overflow="visible">
        {datum && <title>{datum.label}</title>}
        <text dy={12} textAnchor="middle" className="fill-muted-foreground tabular-nums">
          {payload?.value}
        </text>
      </svg>
    );
  };
}

function tooltipLabel(_: unknown, payload: readonly { payload?: unknown }[]) {
  return (payload[0]?.payload as ChartDatum | undefined)?.label;
}

export function BreakdownCard({
  title,
  items,
  empty = false,
  variant = 'bars',
}: BreakdownCardProps) {
  const total = items.reduce((sum, item) => sum + item.count, 0);
  const data: ChartDatum[] = items.map((item, index) => ({
    ...item,
    rank: String(index + 1),
    fill: statusColors[item.key] ?? palette[index % palette.length] ?? 'var(--chart-1)',
    ratio: total > 0 ? (item.count / total) * 100 : 0,
  }));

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
            {variant === 'donut' && <p className="sr-only">Total: {integer.format(total)}</p>}
            {/* The list below carries the same data for assistive technology. */}
            <div aria-hidden className="min-w-0">
              {variant === 'donut' ? (
                <ChartContainer config={chartConfig} className="staff-chart-donut aspect-square">
                  <PieChart accessibilityLayer={false}>
                    <ChartTooltip content={<ChartTooltipContent nameKey="label" hideLabel />} />
                    <Pie
                      data={data}
                      dataKey="count"
                      nameKey="label"
                      innerRadius="62%"
                      outerRadius="100%"
                      strokeWidth={2}
                      stroke="var(--surface-elevated)"
                    >
                      <Label
                        position="center"
                        value={integer.format(total)}
                        className="fill-foreground font-heading text-2xl font-semibold tabular-nums"
                      />
                    </Pie>
                  </PieChart>
                </ChartContainer>
              ) : variant === 'columns' ? (
                <ChartContainer
                  config={chartConfig}
                  className={cn(axisInk, 'aspect-auto h-44 w-full')}
                >
                  <BarChart data={data} accessibilityLayer={false} margin={{ top: 8 }}>
                    <CartesianGrid vertical={false} />
                    <XAxis
                      dataKey="rank"
                      tickLine={false}
                      axisLine={false}
                      interval={0}
                      tick={rankTick(data)}
                    />
                    <YAxis width={32} allowDecimals={false} tickLine={false} axisLine={false} />
                    <ChartTooltip
                      cursor={false}
                      content={<ChartTooltipContent labelFormatter={tooltipLabel} />}
                    />
                    <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ChartContainer>
              ) : (
                <ChartContainer
                  config={chartConfig}
                  className={cn(axisInk, 'aspect-auto w-full')}
                  style={{ height: data.length * 32 + 8 }}
                >
                  <BarChart
                    data={data}
                    layout="vertical"
                    accessibilityLayer={false}
                    margin={{ right: 8 }}
                  >
                    <CartesianGrid horizontal={false} />
                    <XAxis type="number" hide allowDecimals={false} />
                    <YAxis
                      type="category"
                      dataKey="rank"
                      width={28}
                      tickLine={false}
                      axisLine={false}
                    />
                    <ChartTooltip
                      cursor={false}
                      content={<ChartTooltipContent labelFormatter={tooltipLabel} />}
                    />
                    <Bar dataKey="count" radius={4} maxBarSize={20} minPointSize={2} />
                  </BarChart>
                </ChartContainer>
              )}
            </div>
            <ul className="flex min-w-0 flex-col gap-3">
              {data.map(({ key, label, count, ratio, fill, rank }) => (
                <li key={key} className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-baseline font-medium">
                    <i
                      className="staff-chart-dot shrink-0"
                      aria-hidden
                      style={{ backgroundColor: fill }}
                    />
                    {variant !== 'donut' && (
                      <span className="consumer-caption mr-2 shrink-0 tabular-nums" aria-hidden>
                        {rank}.
                      </span>
                    )}
                    <span className="min-w-0 whitespace-normal wrap-anywhere">{label}</span>
                  </span>
                  <span className="shrink-0 tabular-nums text-muted-foreground">
                    <strong className="font-semibold text-foreground">
                      {integer.format(count)}
                    </strong>{' '}
                    ({percentage.format(ratio)}%)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
