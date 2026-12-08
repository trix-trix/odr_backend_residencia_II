import type { AiModerationResult } from '@residencia/contracts';
import { ShieldAlertIcon, TriangleAlertIcon } from 'lucide-react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';

/** The moderation verdict of an AI result; nothing when it found nothing. */
export function ModerationAlert({
  moderation,
  blockedTitle = 'Texto bloqueado pela moderação',
  cautionTitle = 'Revise antes de usar',
}: {
  moderation: AiModerationResult;
  blockedTitle?: string;
  cautionTitle?: string;
}) {
  if (moderation.status === 'NONE') return null;
  const blocked = moderation.status === 'BLOCKED';
  return (
    <Alert
      variant={blocked ? 'destructive' : 'default'}
      className={
        blocked
          ? undefined
          : 'border-(--status-warn-border) bg-(--status-warn-bg) text-(--status-warn-ink)'
      }
    >
      {blocked ? <ShieldAlertIcon aria-hidden="true" /> : <TriangleAlertIcon aria-hidden="true" />}
      <AlertTitle>{blocked ? blockedTitle : cautionTitle}</AlertTitle>
      <AlertDescription>
        <ul className="flex list-disc flex-col gap-1 pl-4">
          {moderation.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      </AlertDescription>
    </Alert>
  );
}
