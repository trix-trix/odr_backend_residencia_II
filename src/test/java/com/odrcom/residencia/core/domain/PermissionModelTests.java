package com.odrcom.residencia.core.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.EnumSet;
import java.util.HashMap;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

class PermissionModelTests {

  /**
   * Bit positions are persisted in app_user.permission_mask, so moving one
   * silently regrants stored permissions as something else. This pins them:
   * adding a constant means adding a line here, never editing one.
   */
  @Test
  void permissionBitsArePinned() {
    Map<Permission, Integer> expected = new HashMap<>();
    expected.put(Permission.TICKET_SUBMIT, 0);
    expected.put(Permission.TICKET_VIEW_OWN, 1);
    expected.put(Permission.TICKET_REPLY, 2);
    expected.put(Permission.SURVEY_RESPOND, 3);
    expected.put(Permission.TICKET_VIEW_ASSIGNED, 4);
    expected.put(Permission.TICKET_VIEW_ALL, 5);
    expected.put(Permission.TICKET_RESPOND, 6);
    expected.put(Permission.TICKET_ASSIGN, 7);
    expected.put(Permission.TICKET_PRIORITIZE, 8);
    expected.put(Permission.TICKET_CLOSE, 9);
    expected.put(Permission.MEDIATION_CONDUCT, 10);
    expected.put(Permission.MEDIATION_FORMALIZE, 11);
    expected.put(Permission.STAFF_VIEW, 12);
    expected.put(Permission.STAFF_MANAGE, 13);
    expected.put(Permission.STAFF_PERMISSIONS, 14);
    expected.put(Permission.SECTOR_MANAGE, 15);
    expected.put(Permission.CATEGORY_MANAGE, 16);
    expected.put(Permission.INSTALLATION_CONFIGURE, 17);
    expected.put(Permission.REPORT_VIEW, 18);
    expected.put(Permission.REPORT_EXPORT, 19);

    assertThat(Permission.values())
        .as("every permission must be pinned in this test")
        .allSatisfy(permission -> assertThat(expected).containsKey(permission));
    expected.forEach((permission, bit) -> assertThat(permission.bit()).isEqualTo(bit));
  }

  @Test
  void bitsAreUniqueAndFitInTheMask() {
    long assigned = 0L;
    for (Permission permission : Permission.values()) {
      assertThat(permission.bit()).isBetween(0, Long.SIZE - 1);
      assertThat(assigned & permission.flag()).as("duplicate bit for %s", permission).isZero();
      assigned |= permission.flag();
    }
  }

  @Test
  void maskRoundTripsThroughEveryPermission() {
    Set<Permission> all = EnumSet.allOf(Permission.class);
    assertThat(Permissions.fromMask(Permissions.toMask(all))).isEqualTo(all);
    assertThat(Permissions.fromMask(Permissions.NONE)).isEmpty();

    long mask = Permissions.toMask(Permission.TICKET_RESPOND, Permission.STAFF_MANAGE);
    assertThat(Permissions.contains(mask, Permission.TICKET_RESPOND)).isTrue();
    assertThat(Permissions.contains(mask, Permission.STAFF_MANAGE)).isTrue();
    assertThat(Permissions.contains(mask, Permission.TICKET_ASSIGN)).isFalse();
  }

  @Test
  void unknownBitsAreIgnoredRatherThanFailing() {
    // A row written by a build that knows more permissions than this one.
    long future = Permissions.toMask(Permission.TICKET_RESPOND) | (1L << 63);

    assertThat(Permissions.fromMask(future)).containsExactly(Permission.TICKET_RESPOND);
    assertThat(Permissions.unknownBits(future)).isEqualTo(1L << 63);
  }

  @Test
  void seededRoleDefaultsMatchTheAgreedCargos() {
    assertThat(RoleCode.MEDIATOR.scope()).isEqualTo(AccessScope.SECTOR);
    assertThat(RoleCode.MANAGER.scope()).isEqualTo(AccessScope.SECTOR);
    assertThat(RoleCode.ADMIN.scope()).isEqualTo(AccessScope.INSTALLATION);

    // The gerente is the mediator plus staff access control.
    assertThat(RoleCode.MANAGER.defaultPermissions())
        .containsAll(RoleCode.MEDIATOR.defaultPermissions())
        .contains(Permission.STAFF_MANAGE, Permission.STAFF_PERMISSIONS)
        .doesNotContain(Permission.INSTALLATION_CONFIGURE);

    // Mediators work cases but do not administer staff.
    assertThat(RoleCode.MEDIATOR.defaultPermissions())
        .contains(Permission.MEDIATION_CONDUCT, Permission.TICKET_RESPOND)
        .doesNotContain(Permission.STAFF_MANAGE, Permission.TICKET_ASSIGN);

    assertThat(RoleCode.ADMIN.defaultPermissions()).isEqualTo(EnumSet.allOf(Permission.class));
  }

  /**
   * V3__create_role.sql seeds these masks as literal bit arithmetic. Pinning
   * the numbers here catches a drift between the seed and the enum, which would
   * otherwise only show up as a role quietly holding the wrong permissions.
   */
  @Test
  void seededMasksMatchTheValuesInTheMigration() {
    assertThat(RoleCode.MEDIATOR.defaultMask()).isEqualTo(3_920L);
    assertThat(RoleCode.MANAGER.defaultMask()).isEqualTo(819_184L);
    assertThat(RoleCode.ADMIN.defaultMask()).isEqualTo((1L << 20) - 1);
  }

  /**
   * Consumers do not reference the role table, so no administrator edit can
   * reach them. Their capabilities are fixed here instead.
   */
  @Test
  void consumerCapabilitiesAreFixedInCodeAndHoldNothingStaffOnly() {
    assertThat(Consumer.PERMISSIONS)
        .containsExactlyInAnyOrder(Permission.TICKET_SUBMIT, Permission.TICKET_VIEW_OWN,
            Permission.TICKET_REPLY, Permission.SURVEY_RESPOND);

    for (RoleCode code : RoleCode.values()) {
      assertThat(Consumer.PERMISSIONS)
          .as("consumers must not share a staff-only capability with %s", code)
          .doesNotContain(Permission.TICKET_VIEW_ALL, Permission.STAFF_MANAGE,
              Permission.INSTALLATION_CONFIGURE, Permission.MEDIATION_CONDUCT);
    }
  }

  @Test
  void roleCarriesItsOwnPermissionsAndCanBeEdited() {
    Role mediator = seeded(RoleCode.MEDIATOR, "Mediador");

    assertThat(mediator.isStaff()).isTrue();
    assertThat(mediator.isCustom()).isFalse();
    assertThat(mediator.matchesSeededDefaults()).isTrue();
    assertThat(mediator.hasPermission(Permission.MEDIATION_CONDUCT)).isTrue();
    assertThat(mediator.hasPermission(Permission.TICKET_ASSIGN)).isFalse();

    // Moving a capability between cargos is a row edit, not a migration.
    mediator.grant(Permission.TICKET_ASSIGN);
    assertThat(mediator.hasPermission(Permission.TICKET_ASSIGN)).isTrue();
    assertThat(mediator.matchesSeededDefaults()).isFalse();

    mediator.revoke(Permission.TICKET_ASSIGN);
    assertThat(mediator.matchesSeededDefaults()).isTrue();

    // Revoking something already absent is a no-op rather than a flip.
    mediator.revoke(Permission.TICKET_ASSIGN);
    assertThat(mediator.matchesSeededDefaults()).isTrue();
  }

  @Test
  void installationDefinedRolesHaveNoCode() {
    Role custom = new Role();
    custom.setId(UUID.randomUUID());
    custom.setName("Analista de Compliance");
    custom.setScope(AccessScope.FILIAL);
    custom.setPermissions(EnumSet.of(Permission.TICKET_VIEW_ALL, Permission.REPORT_EXPORT));

    assertThat(custom.isCustom()).isTrue();
    assertThat(custom.isStaff()).isTrue();
    assertThat(custom.matchesSeededDefaults()).isFalse();
    assertThat(custom.permissions())
        .containsExactly(Permission.TICKET_VIEW_ALL, Permission.REPORT_EXPORT);
  }

  @Test
  void widerScopesIncludeNarrowerOnes() {
    assertThat(AccessScope.INSTALLATION.includes(AccessScope.SECTOR)).isTrue();
    assertThat(AccessScope.SECTOR.includes(AccessScope.SELF)).isTrue();
    assertThat(AccessScope.SECTOR.includes(AccessScope.INSTALLATION)).isFalse();
    assertThat(AccessScope.SELF.includes(AccessScope.SELF)).isTrue();
  }

  private static Role seeded(RoleCode code, String name) {
    Role role = new Role();
    role.setId(UUID.randomUUID());
    role.setCode(code);
    role.setName(name);
    role.setScope(code.scope());
    role.setPermissions(code.defaultPermissions());
    role.setSystemRole(true);
    return role;
  }
}
