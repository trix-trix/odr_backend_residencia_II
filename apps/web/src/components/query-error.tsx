import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

interface QueryErrorProps {
  message: string;
  onRetry?: () => void;
  className?: string;
}

/** The one failure block: an alert with the message and, when retrying makes sense, a button. */
export function QueryError({ message, onRetry, className }: QueryErrorProps) {
  return (
    <Alert
      role="alert"
      variant="destructive"
      className={cn('flex flex-col items-start gap-3', className)}
    >
      <AlertDescription>{message}</AlertDescription>
      {onRetry ? (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Tentar de novo
        </Button>
      ) : null}
    </Alert>
  );
}
