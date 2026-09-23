package com.odrcom.residencia.core.domain;

import java.util.Collection;
import java.util.EnumSet;
import java.util.Set;

/**
 * Conversions between {@link Permission} sets and the persisted 64-bit mask.
 *
 * <p>{@link EnumSet} is itself a bit set over a {@code long}, so these helpers
 * only translate between the in-memory representation and the column value.
 */
public final class Permissions {
  /** An empty permission mask. */
  public static final long NONE = 0L;

  private Permissions() {
  }

  /** Packs permissions into a mask. */
  public static long toMask(Collection<Permission> permissions) {
    long mask = NONE;
    for (Permission permission : permissions) {
      mask |= permission.flag();
    }
    return mask;
  }

  /** Packs permissions into a mask. */
  public static long toMask(Permission... permissions) {
    long mask = NONE;
    for (Permission permission : permissions) {
      mask |= permission.flag();
    }
    return mask;
  }

  /**
   * Unpacks a mask.
   *
   * <p>Bits with no matching constant are ignored, so an older build reading a
   * row written by a newer one degrades to the permissions it understands
   * instead of failing.
   */
  public static EnumSet<Permission> fromMask(long mask) {
    EnumSet<Permission> permissions = EnumSet.noneOf(Permission.class);
    for (Permission permission : Permission.values()) {
      if ((mask & permission.flag()) != 0L) {
        permissions.add(permission);
      }
    }
    return permissions;
  }

  /** Whether a mask grants a permission. */
  public static boolean contains(long mask, Permission permission) {
    return (mask & permission.flag()) != 0L;
  }

  /** The mask bits that no current {@link Permission} constant claims. */
  public static long unknownBits(long mask) {
    return mask & ~toMask(EnumSet.allOf(Permission.class));
  }

  /** A defensive, unmodifiable copy for exposure outside the domain. */
  public static Set<Permission> copyOf(Set<Permission> permissions) {
    return Set.copyOf(permissions);
  }
}
