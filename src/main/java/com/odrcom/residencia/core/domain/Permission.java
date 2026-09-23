package com.odrcom.residencia.core.domain;

/**
 * A discrete capability granted to an account.
 *
 * <p>Permissions are stored as a 64-bit mask, so {@code bit} is part of the
 * database contract: never renumber an existing constant and never reuse the
 * bit of a retired one. Declaration order carries no meaning; only {@code bit}
 * is persisted, and gaps left by retired constants are intentional.
 *
 * <p>A permission answers what an account may do, never to whom. The object an
 * account may act upon is bounded separately by {@link AccessScope}.
 *
 * <p>The ticket permissions were named {@code CALL_*} when {@code Call} was the
 * name of the chamado aggregate. Only the bit is persisted, so the rename cost
 * nothing in the database, and {@code V3__create_role.sql} still lists the old
 * names: an applied migration is history and is not edited to match.
 */
public enum Permission {
  // Consumer case participation.
  TICKET_SUBMIT(0),
  TICKET_VIEW_OWN(1),
  TICKET_REPLY(2),
  SURVEY_RESPOND(3),

  // Staff case handling.
  TICKET_VIEW_ASSIGNED(4),
  TICKET_VIEW_ALL(5),
  TICKET_RESPOND(6),
  TICKET_ASSIGN(7),
  TICKET_PRIORITIZE(8),
  TICKET_CLOSE(9),

  // Mediation and resolution.
  MEDIATION_CONDUCT(10),
  MEDIATION_FORMALIZE(11),

  // Staff administration.
  STAFF_VIEW(12),
  STAFF_MANAGE(13),
  STAFF_PERMISSIONS(14),

  // Installation configuration.
  SECTOR_MANAGE(15),
  CATEGORY_MANAGE(16),
  INSTALLATION_CONFIGURE(17),

  // Reporting.
  REPORT_VIEW(18),
  REPORT_EXPORT(19);

  static {
    long assigned = 0L;
    for (Permission permission : values()) {
      if ((assigned & permission.flag) != 0L) {
        throw new IllegalStateException("Duplicate permission bit for " + permission);
      }
      assigned |= permission.flag;
    }
  }

  private final int bit;
  private final long flag;

  Permission(int bit) {
    if (bit < 0 || bit >= Long.SIZE) {
      throw new IllegalArgumentException("Permission bit out of range: " + bit);
    }
    this.bit = bit;
    this.flag = 1L << bit;
  }

  /** The persisted bit position. */
  public int bit() {
    return bit;
  }

  /** This permission as a single-bit mask. */
  public long flag() {
    return flag;
  }
}
