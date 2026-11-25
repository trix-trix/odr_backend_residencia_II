import { format, subDays } from 'date-fns';
import { CalendarIcon, XIcon } from 'lucide-react';

import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface PeriodPreset {
  id: 'all' | '7d' | '30d' | '90d';
  label: string;
  days: number | null;
}

const PERIOD_PRESETS: readonly PeriodPreset[] = [
  { id: 'all', label: 'Todo o período', days: null },
  { id: '7d', label: 'Últimos 7 dias', days: 7 },
  { id: '30d', label: 'Últimos 30 dias', days: 30 },
  { id: '90d', label: 'Últimos 90 dias', days: 90 },
];

function presetRange(days: number | null): { from: string; to: string } {
  if (days === null) return { from: '', to: '' };
  const today = new Date();
  return {
    from: format(subDays(today, days - 1), 'yyyy-MM-dd'),
    to: format(today, 'yyyy-MM-dd'),
  };
}

interface ReportDateFilterProps {
  fromDate: string;
  toDate: string;
  invalidRange: boolean;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
  onSelectRange: (from: string, to: string) => void;
  onClear: () => void;
}

export function ReportDateFilter({
  fromDate,
  toDate,
  invalidRange,
  onFromDateChange,
  onToDateChange,
  onSelectRange,
  onClear,
}: ReportDateFilterProps) {
  const hasFilter = fromDate !== '' || toDate !== '';

  return (
    <Card className="border-border/80 bg-card shadow-sm">
      <CardContent className="flex flex-col gap-4">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-2">
            <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <CalendarIcon aria-hidden="true" className="size-3.5" />
              Período
            </span>
            <div role="group" aria-label="Períodos rápidos" className="flex flex-wrap gap-2">
              {PERIOD_PRESETS.map((preset) => {
                const target = presetRange(preset.days);
                const active = fromDate === target.from && toDate === target.to;
                return (
                  <Button
                    key={preset.id}
                    type="button"
                    size="sm"
                    variant={active ? 'default' : 'outline'}
                    aria-pressed={active}
                    onClick={() => onSelectRange(target.from, target.to)}
                  >
                    {preset.label}
                  </Button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-end gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-from-date">Data inicial</Label>
              <Input
                id="report-from-date"
                type="date"
                value={fromDate}
                aria-invalid={invalidRange || undefined}
                onChange={(event) => onFromDateChange(event.target.value)}
                className="w-40"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="report-to-date">Data final</Label>
              <Input
                id="report-to-date"
                type="date"
                value={toDate}
                aria-invalid={invalidRange || undefined}
                onChange={(event) => onToDateChange(event.target.value)}
                className="w-40"
              />
            </div>

            {hasFilter ? (
              <Button type="button" variant="ghost" size="sm" onClick={onClear}>
                <XIcon aria-hidden="true" className="size-4" />
                Limpar
              </Button>
            ) : null}
          </div>
        </div>

        {invalidRange ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            A data inicial não pode ser posterior à data final.
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
