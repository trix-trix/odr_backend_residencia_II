import { useEffect } from 'react';

export const TITLE_SUFFIX = 'ODR';

export function formatTitle(page: string, company: string = TITLE_SUFFIX): string {
  return `${page} · ${company}`;
}

/** Sets the tab title for a screen the router does not render, such as the company entry. */
export function useDocumentTitle(page: string) {
  useEffect(() => {
    document.title = formatTitle(page);
  }, [page]);
}
