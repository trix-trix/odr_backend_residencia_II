import { useId } from 'react';

import type { CategoryResponse } from '@residencia/contracts';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription } from '@/components/ui/empty';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';

import type { StepProps } from './state';

type CategoryStepProps = StepProps & {
  categories: readonly CategoryResponse[];
  loading: boolean;
  loadError: string | null;
  onRetry: () => void;
};

export function CategoryStep({
  values,
  errors,
  onChange,
  categories,
  loading,
  loadError,
  onRetry,
}: CategoryStepProps) {
  const id = useId();
  const groupName = `${id}-category`;
  const errorId = `${id}-category-error`;
  const categoryError = errors.categoryId;
  const enabled = categories.filter((category) => category.enabled);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-lg font-semibold">Selecionar categoria</h2>
        <p className="text-sm text-muted-foreground">
          Escolha a categoria que mais se aproxima do seu problema. Se nenhuma servir, escolha
          Outros.
        </p>
      </div>

      {loading ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-14 w-full" />
        </div>
      ) : loadError ? (
        <Alert variant="destructive" className="flex flex-col items-start gap-3">
          <AlertDescription>{loadError}</AlertDescription>
          <Button variant="outline" size="sm" onClick={onRetry}>
            Tentar de novo
          </Button>
        </Alert>
      ) : enabled.length === 0 ? (
        <Empty>
          <EmptyDescription>Nenhuma categoria disponível no momento.</EmptyDescription>
        </Empty>
      ) : (
        // Native radios sharing one `name`: the browser handles arrow-key movement within the group.
        <fieldset
          aria-invalid={categoryError ? true : undefined}
          aria-describedby={categoryError ? errorId : undefined}
          className="flex flex-col gap-2"
        >
          <legend className="mb-1 text-sm font-medium">Categoria</legend>
          {enabled.map((category) => (
            <Label
              key={category.id}
              className="items-start gap-3 rounded-lg border p-3 leading-normal font-normal has-[:checked]:border-primary"
            >
              <input
                type="radio"
                name={groupName}
                value={category.id}
                checked={values.categoryId === category.id}
                onChange={() => onChange({ categoryId: category.id })}
                className="mt-0.5 size-4 accent-primary"
              />
              <span className="flex flex-col gap-0.5">
                <span className="text-sm font-medium">{category.name}</span>
                {category.description && (
                  <span className="text-sm text-muted-foreground">{category.description}</span>
                )}
              </span>
            </Label>
          ))}
          {categoryError && (
            <p id={errorId} className="text-sm text-destructive">
              {categoryError}
            </p>
          )}
        </fieldset>
      )}
    </section>
  );
}
