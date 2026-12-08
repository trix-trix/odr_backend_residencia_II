import { StarIcon } from 'lucide-react';

import type { DashboardResponse } from '@residencia/contracts';

import { Card, CardContent, CardHeader } from '@/components/ui/card';

import {
  formatDuration,
  formatPercent,
  formatSatisfactionResponses,
  formatSatisfactionScore,
} from '../format';

interface KpiCardProps {
  title: string;
  value: string | number;
  caption?: string;
  rating?: number | null;
}

function KpiCard({ title, value, caption, rating }: KpiCardProps) {
  return (
    <Card className="consumer-surface">
      <CardHeader className="pb-2">
        <h2 className="font-heading text-sm font-medium text-muted-foreground">{title}</h2>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p>
        {typeof rating === 'number' && Number.isFinite(rating) && (
          <div className="flex gap-1 text-[var(--status-warn-ink)]" aria-hidden>
            {[0, 1, 2, 3, 4].map((index) => {
              const fill = Math.max(0, Math.min(1, rating - index)) * 100;
              return (
                <span key={index} className="relative block size-4">
                  <StarIcon className="size-4" />
                  <StarIcon
                    className="absolute inset-0 size-4 fill-current"
                    style={{ clipPath: `inset(0 ${100 - fill}% 0 0)` }}
                  />
                </span>
              );
            })}
          </div>
        )}
        {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
      </CardContent>
    </Card>
  );
}

export function KpiSummaryGrid({ data }: { data: DashboardResponse }) {
  return (
    <section aria-label="Indicadores principais" className="staff-kpi-grid">
      <KpiCard title="Total de chamados" value={data.total} />
      <KpiCard
        title="Tempo médio de 1ª resposta"
        value={formatDuration(data.avgResponseTimeSeconds)}
      />
      <KpiCard title="Taxa de acordo" value={formatPercent(data.agreementRate)} />
      <KpiCard
        title="Satisfação média"
        value={formatSatisfactionScore(data.satisfaction.average)}
        rating={data.satisfaction.average}
        caption={formatSatisfactionResponses(data.satisfaction.responses)}
      />
    </section>
  );
}
