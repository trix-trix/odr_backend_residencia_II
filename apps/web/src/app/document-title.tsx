import { useMatches } from '@tanstack/react-router';
import { useEffect } from 'react';

import { useSession } from '@/features/auth/queries';
import { TITLE_SUFFIX } from '@/lib/document-title';

/**
 * Applies the deepest matched route's `head` title to the tab, with the company's name in place
 * of the generic suffix once the session has told us what it is.
 */
export function DocumentTitle() {
  const company = useSession().data?.company.name;
  const page = useMatches({
    select: (matches) => {
      for (const match of [...matches].reverse()) {
        for (const tag of match.meta ?? []) {
          if (tag && 'title' in tag && typeof tag.title === 'string') return tag.title;
        }
      }
      return null;
    },
  });

  useEffect(() => {
    if (page === null) return;
    const generic = ` · ${TITLE_SUFFIX}`;
    document.title =
      company && page.endsWith(generic) ? `${page.slice(0, -generic.length)} · ${company}` : page;
  }, [page, company]);

  return null;
}
