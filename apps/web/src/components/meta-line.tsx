import type { ReactNode } from 'react';

/** Secondary facts about a list item on one line, separated by dots: "Gerente · Financeiro". */
export function MetaLine({ items }: { items: ReactNode[] }) {
  const shown = items.filter((item) => item !== null && item !== undefined && item !== false);
  if (shown.length === 0) return null;
  return (
    <ul className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-sm text-muted-foreground">
      {shown.map((item, index) => (
        <li key={index} className="flex items-center gap-2">
          <span>{item}</span>
          {index < shown.length - 1 ? <span aria-hidden>·</span> : null}
        </li>
      ))}
    </ul>
  );
}
