package com.odrcom.residencia.core.service;

import org.springframework.stereotype.Component;

import com.odrcom.residencia.core.domain.AccessScope;
import com.odrcom.residencia.core.domain.Actor;
import com.odrcom.residencia.core.domain.Permission;
import com.odrcom.residencia.core.domain.Ticket;

/**
 * Who may read a chamado, and therefore everything filed with it.
 *
 * <p>A permission names the verb and {@link AccessScope} bounds the object, so
 * neither alone decides. A consumer reads only what they filed — anonymous or
 * not, since both hold an account. An employee reads what they are assigned,
 * and with {@link Permission#TICKET_VIEW_ALL} whatever their scope reaches:
 * their own sector's chamados at {@link AccessScope#SECTOR}, every chamado at
 * {@link AccessScope#INSTALLATION}.
 *
 * <p>Filiais are not modelled, so {@link AccessScope#FILIAL} reaches only the
 * employee's own sector for now. That is narrower than intended, never wider.
 * A chamado still in triage has no sector, so only installation scope reaches
 * it until it is routed.
 *
 * <p>Holding a tracking code grants nothing here: it is an identifier, not a
 * credential, and how an anonymous lookup pairs it with something else is
 * undecided.
 */
@Component
public class TicketAccessPolicy {
  public boolean canRead(Actor actor, Ticket ticket) {
    if (actor.isConsumer()) {
      return actor.can(Permission.TICKET_VIEW_OWN) && actor.id().equals(ticket.getConsumerId());
    }
    if (!actor.isEmployee()) {
      return false;
    }
    if (actor.can(Permission.TICKET_VIEW_ASSIGNED) && actor.id().equals(ticket.getAssigneeId())) {
      return true;
    }
    if (!actor.can(Permission.TICKET_VIEW_ALL)) {
      return false;
    }
    return switch (actor.scope()) {
      case INSTALLATION -> true;
      case SECTOR, FILIAL -> ticket.getSectorId() != null
          && ticket.getSectorId().equals(actor.sectorId());
      case SELF -> false;
    };
  }
}
