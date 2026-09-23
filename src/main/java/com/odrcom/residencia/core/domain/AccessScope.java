package com.odrcom.residencia.core.domain;

/**
 * The breadth of the records a {@link Permission} applies to.
 *
 * <p>A permission states the verb; the scope bounds the object. {@code
 * STAFF_MANAGE} at {@link #SECTOR} manages staff within the actor's own
 * sector, while the same permission at {@link #INSTALLATION} manages anyone.
 * Enforcement belongs in services, which must compare the actor's scope with
 * the target record; this enum only records the intent.
 *
 * <p>Ordered from narrowest to widest, so {@link #includes} can compare two.
 */
public enum AccessScope {
  /** Only records the account itself owns. */
  SELF,
  /** Records belonging to the account's own sector. */
  SECTOR,
  /** Records belonging to the account's own filial. */
  FILIAL,
  /** Every record in the installation. */
  INSTALLATION;

  /** Whether this scope covers everything {@code other} covers. */
  public boolean includes(AccessScope other) {
    return ordinal() >= other.ordinal();
  }
}
