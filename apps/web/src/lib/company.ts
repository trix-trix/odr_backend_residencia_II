import { CompanySlug } from '@residencia/contracts';

const PATH_PREFIX = '/e/';

/** The company named by `/e/<slug>/…` in the address bar, or null when there is none. */
export function companyFromPath(pathname: string): string | null {
  if (!pathname.startsWith(PATH_PREFIX)) return null;
  const segment = pathname.slice(PATH_PREFIX.length).split('/')[0] ?? '';
  const parsed = CompanySlug.safeParse(segment);
  return parsed.success ? parsed.data : null;
}

export function selectedCompany(): string | null {
  if (typeof window === 'undefined') return null;
  return companyFromPath(window.location.pathname);
}

/** The router's base path for a company; every in-app path lives beneath it. */
export function companyBasepath(slug: string): string {
  return `${PATH_PREFIX}${CompanySlug.parse(slug)}`;
}

/** For a plain `<a href>` or `window.location` that must stay inside the company. */
export function companyPath(path: string): string {
  const slug = selectedCompany();
  return slug ? `${companyBasepath(slug)}${path}` : path;
}

export function govbrLoginUrl(slug: string): string {
  return `/oauth2/authorization/govbr?${new URLSearchParams({ company: CompanySlug.parse(slug) })}`;
}
