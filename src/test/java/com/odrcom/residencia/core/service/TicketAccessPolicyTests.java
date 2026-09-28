package com.odrcom.residencia.core.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Set;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.domain.RoleCode;
import com.odrcom.residencia.core.domain.Ticket;

class TicketAccessPolicyTests {
  private final TicketAccessPolicy policy = new TicketAccessPolicy();
  private final UUID sector = UUID.randomUUID();
  private final UUID otherSector = UUID.randomUUID();

  @Test
  void aConsumerReadsOnlyWhatTheyFiled() {
    Actor owner = consumer();
    Ticket ticket = ticket(owner.id(), sector, null);

    assertThat(policy.canRead(owner, ticket)).isTrue();
    assertThat(policy.canRead(consumer(), ticket)).isFalse();
  }

  @Test
  void aMediatorReadsWhatTheyAreAssignedAndNothingElseInTheirSector() {
    Actor mediator = staff(RoleCode.MEDIATOR, sector);

    assertThat(policy.canRead(mediator, ticket(UUID.randomUUID(), sector, mediator.id()))).isTrue();
    assertThat(policy.canRead(mediator, ticket(UUID.randomUUID(), sector, null))).isFalse();
  }

  @Test
  void aManagerReadsTheirOwnSectorOnly() {
    Actor manager = staff(RoleCode.MANAGER, sector);

    assertThat(policy.canRead(manager, ticket(UUID.randomUUID(), sector, null))).isTrue();
    assertThat(policy.canRead(manager, ticket(UUID.randomUUID(), otherSector, null))).isFalse();
    // Still in triage: no sector yet, so sector scope does not reach it.
    assertThat(policy.canRead(manager, ticket(UUID.randomUUID(), null, null))).isFalse();
  }

  @Test
  void anAdministratorReadsEverything() {
    Actor admin = staff(RoleCode.ADMIN, null);

    assertThat(policy.canRead(admin, ticket(UUID.randomUUID(), otherSector, null))).isTrue();
    assertThat(policy.canRead(admin, ticket(UUID.randomUUID(), null, null))).isTrue();
  }

  @Test
  void anEmployeeIdThatHappensToMatchTheConsumerGrantsNothing() {
    UUID shared = UUID.randomUUID();
    Actor employee = new Actor(ActorKind.EMPLOYEE, shared, AccessScope.SECTOR,
        RoleCode.MEDIATOR.defaultPermissions(), sector);

    assertThat(policy.canRead(employee, ticket(shared, otherSector, null))).isFalse();
  }

  @Test
  void theSystemIsNeverACaller() {
    Actor system = new Actor(ActorKind.SYSTEM, UUID.randomUUID(), AccessScope.INSTALLATION,
        Set.of(), null);

    assertThat(policy.canRead(system, ticket(UUID.randomUUID(), sector, null))).isFalse();
  }

  private Actor consumer() {
    return new Actor(ActorKind.CONSUMER, UUID.randomUUID(), AccessScope.SELF, Consumer.PERMISSIONS,
        null);
  }

  private Actor staff(RoleCode code, UUID sectorId) {
    return new Actor(ActorKind.EMPLOYEE, UUID.randomUUID(), code.scope(), code.defaultPermissions(),
        sectorId);
  }

  private Ticket ticket(UUID consumerId, UUID sectorId, UUID assigneeId) {
    Ticket ticket = new Ticket();
    ticket.setId(UUID.randomUUID());
    ticket.setConsumerId(consumerId);
    ticket.setSectorId(sectorId);
    ticket.setAssigneeId(assigneeId);
    return ticket;
  }
}
