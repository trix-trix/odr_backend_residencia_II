package com.odrcom.residencia.core.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.HashSet;
import java.util.UUID;

import org.junit.jupiter.api.Test;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Ticket;

class TicketAccessPolicyTest {
    private final TicketAccessPolicy policy = new TicketAccessPolicy();

    private final UUID owner = UUID.randomUUID();
    private final UUID stranger = UUID.randomUUID();
    private final UUID assignee = UUID.randomUUID();
    private final UUID sector = UUID.randomUUID();
    private final UUID otherSector = UUID.randomUUID();

    private final Ticket routed = ticket(owner, assignee, sector);
    private final Ticket inTriage = ticket(owner, null, null);

    @Test
    void theConsumerWhoFiledTheChamadoReadsIt() {
        assertThat(policy.canRead(consumer(owner, Permission.TICKET_VIEW_OWN), routed)).isTrue();
    }

    @Test
    void anotherConsumerDoesNot() {
        assertThat(policy.canRead(consumer(stranger, Permission.TICKET_VIEW_OWN), routed)).isFalse();
    }

    @Test
    void aConsumerWithoutTheViewPermissionDoesNotEvenForItsOwnChamado() {
        assertThat(policy.canRead(consumer(owner), routed)).isFalse();
    }

    @Test
    void theAssignedEmployeeReads() {
        Actor staff = employee(assignee, AccessScope.SECTOR, otherSector, Permission.TICKET_VIEW_ASSIGNED);
        assertThat(policy.canRead(staff, routed)).isTrue();
    }

    @Test
    void anEmployeeWhoIsNotAssignedAndCannotViewAllDoesNotRead() {
        Actor staff = employee(UUID.randomUUID(), AccessScope.SECTOR, sector, Permission.TICKET_VIEW_ASSIGNED);
        assertThat(policy.canRead(staff, routed)).isFalse();
    }

    @Test
    void assignmentWithoutTheAssignedPermissionGrantsNothing() {
        Actor staff = employee(assignee, AccessScope.SECTOR, sector);
        assertThat(policy.canRead(staff, routed)).isFalse();
    }

    @Test
    void sectorScopeReadsOnlyItsOwnSector() {
        Actor mine = employee(UUID.randomUUID(), AccessScope.SECTOR, sector, Permission.TICKET_VIEW_ALL);
        Actor theirs = employee(UUID.randomUUID(), AccessScope.SECTOR, otherSector, Permission.TICKET_VIEW_ALL);

        assertThat(policy.canRead(mine, routed)).isTrue();
        assertThat(policy.canRead(theirs, routed)).isFalse();
    }

    @Test
    void sectorScopeDoesNotReachAChamadoStillInTriage() {
        Actor manager = employee(UUID.randomUUID(), AccessScope.SECTOR, sector, Permission.TICKET_VIEW_ALL);
        assertThat(policy.canRead(manager, inTriage)).isFalse();
    }

    @Test
    void aSectorlessEmployeeNeverMatchesASectorlessChamado() {
        Actor manager = employee(UUID.randomUUID(), AccessScope.SECTOR, null, Permission.TICKET_VIEW_ALL);
        assertThat(policy.canRead(manager, inTriage)).isFalse();
    }

    @Test
    void installationScopeReadsEverythingIncludingTriage() {
        Actor admin = employee(UUID.randomUUID(), AccessScope.INSTALLATION, null, Permission.TICKET_VIEW_ALL);

        assertThat(policy.canRead(admin, routed)).isTrue();
        assertThat(policy.canRead(admin, inTriage)).isTrue();
    }

    @Test
    void filialScopeReachesOnlyTheOwnSectorForNow() {
        Actor mine = employee(UUID.randomUUID(), AccessScope.FILIAL, sector, Permission.TICKET_VIEW_ALL);
        Actor theirs = employee(UUID.randomUUID(), AccessScope.FILIAL, otherSector, Permission.TICKET_VIEW_ALL);

        assertThat(policy.canRead(mine, routed)).isTrue();
        assertThat(policy.canRead(theirs, routed)).isFalse();
    }

    @Test
    void selfScopeWithViewAllReachesNothing() {
        Actor odd = employee(UUID.randomUUID(), AccessScope.SELF, sector, Permission.TICKET_VIEW_ALL);
        assertThat(policy.canRead(odd, routed)).isFalse();
    }

    @Test
    void anEmployeeWithNoPermissionsReadsNothing() {
        Actor nobody = employee(assignee, AccessScope.INSTALLATION, sector);
        assertThat(policy.canRead(nobody, routed)).isFalse();
    }

    private static Actor consumer(UUID id, Permission... permissions) {
        return new Actor(ActorKind.CONSUMER, id, AccessScope.SELF,
                new HashSet<>(Arrays.asList(permissions)), null);
    }

    private static Actor employee(UUID id, AccessScope scope, UUID sectorId, Permission... permissions) {
        return new Actor(ActorKind.EMPLOYEE, id, scope,
                new HashSet<>(Arrays.asList(permissions)), sectorId);
    }

    private static Ticket ticket(UUID consumerId, UUID assigneeId, UUID sectorId) {
        Ticket ticket = mock(Ticket.class);
        when(ticket.getConsumerId()).thenReturn(consumerId);
        when(ticket.getAssigneeId()).thenReturn(assigneeId);
        when(ticket.getSectorId()).thenReturn(sectorId);
        return ticket;
    }
}