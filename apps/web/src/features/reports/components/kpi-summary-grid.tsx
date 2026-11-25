import { ClockIcon, HandshakeIcon, InboxIcon, StarIcon, type LucideIcon } from 'lucide-react';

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
  icon: LucideIcon;
}

function KpiCard({ title, value, caption, icon: Icon }: KpiCardProps) {
  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardHeader className="flex flex-row items-center justify-between gap-3 pb-2">
        <h2 className="font-heading text-sm font-medium text-muted-foreground">{title}</h2>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
          <Icon aria-hidden="true" className="size-4" />
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-1">
        <p className="text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p>
        {caption ? <p className="text-xs text-muted-foreground">{caption}</p> : null}
      </CardContent>
    </Card>
  );
}

export function KpiSummaryGrid({ data }: { data: DashboardResponse }) {
  return (
    <section
      aria-label="Indicadores principais"
      className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
    >
      <KpiCard title="Total de chamados" value={data.total} icon={InboxIcon} />
      <KpiCard
        title="Tempo médio de 1ª resposta"
        value={formatDuration(data.avgResponseTimeSeconds)}
        icon={ClockIcon}
      />
      <KpiCard
        title="Taxa de acordo"
        value={formatPercent(data.agreementRate)}
        icon={HandshakeIcon}
      />
      <KpiCard
        title="Satisfação média"
        value={formatSatisfactionScore(data.satisfaction.average)}
        caption={formatSatisfactionResponses(data.satisfaction.responses)}
        icon={StarIcon}
      />
    </section>
  );
}
