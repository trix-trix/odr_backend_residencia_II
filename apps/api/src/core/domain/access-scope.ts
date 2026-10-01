import { AccessScope } from '@residencia/contracts';

/**
 * Whether `scope` covers everything `other` covers. Scopes are ordered from
 * narrowest to widest: SELF, SECTOR, FILIAL, INSTALLATION.
 *
 * A permission states the verb and the scope bounds the object, so services
 * must compare the actor's scope with the target record; the scope alone only
 * records the intent.
 */
export function scopeIncludes(scope: AccessScope, other: AccessScope): boolean {
  return AccessScope.options.indexOf(scope) >= AccessScope.options.indexOf(other);
}
