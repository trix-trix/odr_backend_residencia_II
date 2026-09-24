package com.odrcom.residencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.test.context.ActiveProfiles;

import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Attachment;
import com.odrcom.residencia.core.domain.Category;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.ConversationType;
import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.domain.Message;
import com.odrcom.residencia.core.domain.ResolutionPath;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;
import com.odrcom.residencia.core.domain.Sector;
import com.odrcom.residencia.core.domain.Ticket;
import com.odrcom.residencia.core.domain.TicketEvent;
import com.odrcom.residencia.core.domain.TicketEventKind;
import com.odrcom.residencia.core.domain.TicketPriority;
import com.odrcom.residencia.core.domain.TicketStatus;
import com.odrcom.residencia.core.domain.TicketType;
import com.odrcom.residencia.core.domain.TrackingCode;
import com.odrcom.residencia.core.port.AttachmentRepository;
import com.odrcom.residencia.core.port.CategoryRepository;
import com.odrcom.residencia.core.port.ConsumerRepository;
import com.odrcom.residencia.core.port.ConversationRepository;
import com.odrcom.residencia.core.port.EmployeeRepository;
import com.odrcom.residencia.core.port.MessageRepository;
import com.odrcom.residencia.core.port.RoleRepository;
import com.odrcom.residencia.core.port.SectorRepository;
import com.odrcom.residencia.core.port.TicketEventRepository;
import com.odrcom.residencia.core.port.TicketRepository;

/**
 * Exercises the chamado schema against real PostgreSQL, because the rules that
 * matter here are database constraints rather than Java code: a Java assertion
 * that an attachment has one owner proves nothing about the column that has to
 * hold the line.
 */
@SpringBootTest
@ActiveProfiles("test")
class TicketPersistenceTests {
  @Autowired TicketRepository tickets;
  @Autowired TicketEventRepository events;
  @Autowired CategoryRepository categories;
  @Autowired SectorRepository sectors;
  @Autowired ConversationRepository conversations;
  @Autowired MessageRepository messages;
  @Autowired AttachmentRepository attachments;
  @Autowired ConsumerRepository consumers;
  @Autowired EmployeeRepository employees;
  @Autowired RoleRepository roles;

  private Consumer consumer;
  private Sector sector;
  private Category category;

  @BeforeEach
  void setUp() {
    clearEverything();
    sector = sector("Atendimento ao consumidor");
    category = category("Cobrança indevida", sector, TicketPriority.HIGH);
    consumer = anonymousConsumer();
  }

  @AfterEach
  void tearDown() {
    clearEverything();
  }

  /**
   * Deleting in dependency order, because the auth tests clear consumers and
   * employees wholesale and a leftover ticket would block them.
   */
  private void clearEverything() {
    attachments.deleteAll();
    messages.deleteAll();
    conversations.deleteAll();
    events.deleteAll();
    tickets.deleteAll();
    categories.deleteAll();
    employees.deleteAll();
    sectors.deleteAll();
    consumers.deleteAll();
  }

  @Test
  void aFiledChamadoRoundTripsWithEverythingIntakeCollected() {
    Ticket filed = tickets.save(ticket(consumer, category));

    Ticket found = tickets.findById(filed.getId()).orElseThrow();
    assertThat(found.getType()).isEqualTo(TicketType.RECLAMACAO);
    assertThat(found.getCategoryId()).isEqualTo(category.getId());
    assertThat(found.getProblem()).isEqualTo("Cobrado duas vezes pelo mesmo serviço");
    assertThat(found.getDetails()).contains("fatura");
    assertThat(found.getStatus()).isEqualTo(TicketStatus.SUBMITTED);
    assertThat(found.getConsumerId()).isEqualTo(consumer.getId());
    assertThat(TrackingCode.isWellFormed(found.getTrackingCode())).isTrue();
    assertThat(found.isRouted()).isFalse();
    assertThat(found.isAssigned()).isFalse();
    assertThat(found.isOpen()).isTrue();
    assertThat(found.getVersion()).isNotNull();
  }

  @Test
  void theCategoryCarriesTheSectorAndPriorityStaffApplyToAnArrivingChamado() {
    Category found = categories.findById(category.getId()).orElseThrow();

    assertThat(found.getDefaultSectorId()).isEqualTo(sector.getId());
    assertThat(found.getDefaultPriority()).isEqualTo(TicketPriority.HIGH);
    assertThat(found.suggestsRouting()).isTrue();

    // The default is a suggestion: nothing applies it on its own.
    Ticket filed = tickets.save(ticket(consumer, category));
    assertThat(filed.getSectorId()).isNull();
    assertThat(filed.getPriority()).isNull();

    filed.setSectorId(found.getDefaultSectorId());
    filed.setPriority(found.getDefaultPriority());
    filed.setStatus(TicketStatus.ROUTED);
    Ticket routed = tickets.save(filed);

    assertThat(routed.isRouted()).isTrue();
    assertThat(routed.getPriority()).isEqualTo(TicketPriority.HIGH);
  }

  @Test
  void theAndamentoReadsBackInTheOrderItHappened() {
    Ticket filed = tickets.save(ticket(consumer, category));
    Employee mediator = employee("52998224725", sector);
    Instant start = Instant.now().minus(3, ChronoUnit.HOURS);

    events.save(event(filed, TicketEventKind.SUBMITTED, ActorKind.CONSUMER,
        consumer.getId(), start));
    events.save(event(filed, TicketEventKind.ROUTED, ActorKind.SYSTEM, null,
        start.plus(1, ChronoUnit.HOURS)));
    events.save(event(filed, TicketEventKind.ASSIGNED, ActorKind.EMPLOYEE,
        mediator.getId(), start.plus(2, ChronoUnit.HOURS)));

    List<TicketEvent> andamento = events.findByTicketIdOrderByOccurredAtAsc(filed.getId());

    assertThat(andamento).extracting(TicketEvent::getKind).containsExactly(
        TicketEventKind.SUBMITTED, TicketEventKind.ROUTED, TicketEventKind.ASSIGNED);
    assertThat(andamento.get(1).isSystemGenerated()).isTrue();
    assertThat(andamento.get(2).getActorId()).isEqualTo(mediator.getId());
  }

  @Test
  void anEventClaimingAnActorMustNameOneAndTheSystemMustNot() {
    Ticket filed = tickets.save(ticket(consumer, category));

    TicketEvent unattributed = event(filed, TicketEventKind.REPLIED,
        ActorKind.CONSUMER, null, Instant.now());
    assertThat(causeChain(catchThrowable(() -> events.save(unattributed))))
        .contains("ticket_event_actor_id_matches_kind");

    TicketEvent systemWithActor = event(filed, TicketEventKind.ROUTED,
        ActorKind.SYSTEM, consumer.getId(), Instant.now());
    assertThat(causeChain(catchThrowable(() -> events.save(systemWithActor))))
        .contains("ticket_event_actor_id_matches_kind");
  }

  @Test
  void mediationKeepsItsOwnThreadSoWhatWasSaidThereStaysSeparable() {
    Ticket filed = tickets.save(ticket(consumer, category));
    Employee mediator = employee("52998224725", sector);

    Conversation attendance = conversations.save(
        conversation(filed, ConversationType.ATTENDANCE));
    Conversation mediation = conversations.save(
        conversation(filed, ConversationType.MEDIATION));

    messages.save(message(attendance, ActorKind.CONSUMER, consumer.getId(),
        "Ainda não recebi retorno."));
    messages.save(message(mediation, ActorKind.EMPLOYEE, mediator.getId(),
        "Proposta registrada na mediação."));

    assertThat(conversations.findByTicketId(filed.getId())).hasSize(2);
    assertThat(messages.countByConversationId(attendance.getId())).isEqualTo(1);
    assertThat(messages.countByConversationId(mediation.getId())).isEqualTo(1);
    assertThat(messages.findByConversationIdOrderBySentAtAsc(attendance.getId()))
        .singleElement()
        .satisfies(only -> assertThat(only.getContent()).isEqualTo("Ainda não recebi retorno."));

    assertThat(conversations.findByTicketIdAndType(filed.getId(), ConversationType.MEDIATION))
        .get().extracting(Conversation::getId).isEqualTo(mediation.getId());
  }

  @Test
  void aChamadoCannotHoldTwoThreadsOfTheSameKind() {
    Ticket filed = tickets.save(ticket(consumer, category));
    conversations.save(conversation(filed, ConversationType.ATTENDANCE));

    Conversation duplicate = conversation(filed, ConversationType.ATTENDANCE);

    assertThat(causeChain(catchThrowable(() -> conversations.save(duplicate))))
        .contains("conversation_ticket_type_unique");
  }

  @Test
  void mediaFilesAgainstEitherTheChamadoOrAMessageButNeverBoth() {
    Ticket filed = tickets.save(ticket(consumer, category));
    Conversation thread = conversations.save(conversation(filed, ConversationType.ATTENDANCE));
    Message reply = messages.save(message(thread, ActorKind.CONSUMER, consumer.getId(),
        "Segue a fatura."));

    Attachment atIntake = attachments.save(attachment(filed.getId(), null, "fatura.pdf"));
    Attachment inReply = attachments.save(attachment(null, reply.getId(), "print.png"));

    assertThat(atIntake.belongsToTicket()).isTrue();
    assertThat(inReply.belongsToMessage()).isTrue();
    assertThat(attachments.findByTicketIdOrderByUploadedAtAsc(filed.getId()))
        .extracting(Attachment::getFilename).containsExactly("fatura.pdf");
    assertThat(attachments.findByMessageIdOrderByUploadedAtAsc(reply.getId()))
        .extracting(Attachment::getFilename).containsExactly("print.png");

    Attachment orphan = attachment(null, null, "nowhere.pdf");
    assertThat(causeChain(catchThrowable(() -> attachments.save(orphan))))
        .contains("attachment_has_exactly_one_owner");

    Attachment both = attachment(filed.getId(), reply.getId(), "twice.pdf");
    assertThat(causeChain(catchThrowable(() -> attachments.save(both))))
        .contains("attachment_has_exactly_one_owner");
  }

  @Test
  void aClosedChamadoMustSayWhenItClosed() {
    Ticket filed = tickets.save(ticket(consumer, category));
    filed.setStatus(TicketStatus.CLOSED);

    assertThat(causeChain(catchThrowable(() -> tickets.save(filed))))
        .contains("ticket_closed_has_timestamp");
  }

  @Test
  void aResolvedChamadoRecordsTheRouteItTook() {
    Ticket filed = tickets.save(ticket(consumer, category));
    Instant resolved = Instant.now();
    filed.setResolutionPath(ResolutionPath.MEDIATION);
    filed.setResolution("Acordo formalizado: reembolso em 5 dias úteis.");
    filed.setStatus(TicketStatus.CLOSED);
    filed.setResolvedAt(resolved);
    filed.setClosedAt(resolved.plus(1, ChronoUnit.HOURS));

    Ticket closed = tickets.findById(tickets.save(filed).getId()).orElseThrow();

    assertThat(closed.isMediated()).isTrue();
    assertThat(closed.isOpen()).isFalse();
    assertThat(closed.getResolution()).startsWith("Acordo formalizado");
  }

  @Test
  void twoChamadosCannotShareATrackingCode() {
    Ticket first = tickets.save(ticket(consumer, category));

    Ticket second = ticket(consumer, category);
    second.setTrackingCode(first.getTrackingCode());

    assertThat(causeChain(catchThrowable(() -> tickets.save(second))))
        .contains("ticket_tracking_code_unique");
  }

  @Test
  void aChamadoIsFoundByItsTrackingCodeAndListedForItsConsumerAndAssignee() {
    Employee mediator = employee("52998224725", sector);
    Ticket filed = ticket(consumer, category);
    filed.setAssigneeId(mediator.getId());
    filed.setSectorId(sector.getId());
    filed.setStatus(TicketStatus.IN_SERVICE);
    tickets.save(filed);

    assertThat(tickets.findByTrackingCode(filed.getTrackingCode()))
        .get().extracting(Ticket::getId).isEqualTo(filed.getId());
    assertThat(tickets.existsByTrackingCode("ZZZZ-ZZZZ-ZZZZ")).isFalse();
    assertThat(tickets.findByConsumerIdOrderByCreatedAtDesc(consumer.getId()))
        .extracting(Ticket::getId).containsExactly(filed.getId());
    assertThat(tickets.findByAssigneeIdOrderByCreatedAtDesc(mediator.getId()))
        .extracting(Ticket::getId).containsExactly(filed.getId());
    assertThat(tickets.findBySectorIdAndStatusOrderByCreatedAtDesc(
        sector.getId(), TicketStatus.IN_SERVICE))
        .extracting(Ticket::getId).containsExactly(filed.getId());
  }

  @Test
  void aChamadoCannotBeFiledUnderACategoryThatDoesNotExist() {
    Ticket filed = ticket(consumer, category);
    filed.setCategoryId(UUID.randomUUID());

    // Saved once only: a failed insert leaves the version set, so a retry of
    // the same instance would be attempted as an update instead.
    assertThat(causeChain(catchThrowable(() -> tickets.save(filed))))
        .contains("ticket_category_fk");
  }

  private Ticket ticket(Consumer owner, Category under) {
    Instant now = Instant.now();
    Ticket ticket = new Ticket();
    ticket.setId(UUID.randomUUID());
    ticket.setType(TicketType.RECLAMACAO);
    ticket.setCategoryId(under.getId());
    ticket.setProblem("Cobrado duas vezes pelo mesmo serviço");
    ticket.setDetails("A fatura de agosto trouxe a mesma cobrança duas vezes.");
    ticket.setStatus(TicketStatus.SUBMITTED);
    ticket.setConsumerId(owner.getId());
    ticket.setTrackingCode(TrackingCode.generate());
    ticket.setCreatedAt(now);
    ticket.setUpdatedAt(now);
    return ticket;
  }

  private TicketEvent event(Ticket ticket, TicketEventKind kind, ActorKind actorKind,
      UUID actorId, Instant occurredAt) {
    TicketEvent event = new TicketEvent();
    event.setId(UUID.randomUUID());
    event.setTicketId(ticket.getId());
    event.setKind(kind);
    event.setActorKind(actorKind);
    event.setActorId(actorId);
    event.setOccurredAt(occurredAt);
    return event;
  }

  private Conversation conversation(Ticket ticket, ConversationType type) {
    Conversation conversation = new Conversation();
    conversation.setId(UUID.randomUUID());
    conversation.setTicketId(ticket.getId());
    conversation.setType(type);
    conversation.setOpenedAt(Instant.now());
    return conversation;
  }

  private Message message(Conversation conversation, ActorKind authorKind, UUID authorId,
      String content) {
    Message message = new Message();
    message.setId(UUID.randomUUID());
    message.setConversationId(conversation.getId());
    message.setAuthorKind(authorKind);
    message.setAuthorId(authorId);
    message.setContent(content);
    message.setSentAt(Instant.now());
    return message;
  }

  private Attachment attachment(UUID ticketId, UUID messageId, String filename) {
    Attachment attachment = new Attachment();
    attachment.setId(UUID.randomUUID());
    attachment.setTicketId(ticketId);
    attachment.setMessageId(messageId);
    attachment.setStorageKey("tickets/" + UUID.randomUUID());
    attachment.setFilename(filename);
    attachment.setContentType("application/octet-stream");
    attachment.setSizeBytes(2048L);
    attachment.setSha256("a".repeat(64));
    attachment.setUploadedByKind(ActorKind.CONSUMER);
    attachment.setUploadedById(consumer.getId());
    attachment.setUploadedAt(Instant.now());
    return attachment;
  }

  private Sector sector(String name) {
    Instant now = Instant.now();
    Sector sector = new Sector();
    sector.setId(UUID.randomUUID());
    sector.setName(name);
    sector.setEnabled(true);
    sector.setCreatedAt(now);
    sector.setUpdatedAt(now);
    return sectors.save(sector);
  }

  private Category category(String name, Sector defaultSector, TicketPriority defaultPriority) {
    Instant now = Instant.now();
    Category category = new Category();
    category.setId(UUID.randomUUID());
    category.setName(name);
    category.setDefaultSectorId(defaultSector.getId());
    category.setDefaultPriority(defaultPriority);
    category.setEnabled(true);
    category.setCreatedAt(now);
    category.setUpdatedAt(now);
    return categories.save(category);
  }

  private Consumer anonymousConsumer() {
    Instant now = Instant.now();
    Consumer consumer = new Consumer();
    consumer.setId(UUID.randomUUID());
    consumer.setAccessKey(com.odrcom.residencia.core.domain.AccessKey.generate());
    consumer.setEnabled(true);
    consumer.setCreatedAt(now);
    consumer.setUpdatedAt(now);
    return consumers.save(consumer);
  }

  private Employee employee(String cpf, Sector worksIn) {
    Role mediator = roles.findByCode(RoleCode.MEDIATOR).orElseThrow();
    Instant now = Instant.now();
    Employee employee = new Employee();
    employee.setId(UUID.randomUUID());
    employee.setName("Mediador de teste");
    employee.setCpf(cpf);
    employee.setRoleId(mediator.getId());
    employee.setSectorId(worksIn.getId());
    employee.setEnabled(true);
    employee.setCreatedAt(now);
    employee.setUpdatedAt(now);
    return employees.save(employee);
  }

  /** Constraint names surface through the cause chain, not the top message. */
  private static String causeChain(Throwable thrown) {
    StringBuilder chain = new StringBuilder();
    for (Throwable cause = thrown; cause != null; cause = cause.getCause()) {
      chain.append(cause.getMessage()).append('\n');
    }
    return chain.toString();
  }
}
