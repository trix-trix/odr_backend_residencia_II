package com.odrcom.residencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.Comparator;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Stream;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.session.data.redis.RedisSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.AbstractMockHttpServletRequestBuilder;

import com.odrcom.residencia.adapters.security.EmployeeOidcUser;
import com.odrcom.residencia.adapters.security.EmployeePrincipal;
import com.odrcom.residencia.adapters.storage.LocalFileStorage;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Category;
import com.odrcom.residencia.core.domain.Conversation;
import com.odrcom.residencia.core.domain.ConversationType;
import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.domain.Message;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;
import com.odrcom.residencia.core.domain.Sector;
import com.odrcom.residencia.core.domain.Ticket;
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
import com.odrcom.residencia.core.port.StoragePort;
import com.odrcom.residencia.core.port.TicketEventRepository;
import com.odrcom.residencia.core.port.TicketRepository;

import jakarta.servlet.http.Cookie;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * Uploads and downloads through the HTTP contract, against real PostgreSQL,
 * Redis sessions and the local store.
 *
 * <p>Consumers are real anonymous accounts signed in through the API, so the
 * owner check runs against the principal a Redis session actually restores.
 * Staff cannot sign in through Gov.br here, so they arrive as an OIDC login
 * carrying a persisted employee's principal, as in the auth tests.
 *
 * <p>The test profile shrinks the limits to 64KB a file, three files and 100KB
 * a chamado.
 */
@SpringBootTest
@AutoConfigureMockMvc
@ActiveProfiles("test")
class AttachmentIntegrationTests {
  private static final int MAX_FILE_BYTES = 64 * 1024;

  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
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
  @Autowired StoragePort storage;
  @Autowired RedisSessionRepository sessions;

  private final List<String> sessionIds = new ArrayList<>();
  private Sector sector;
  private Sector otherSector;
  private Category category;

  @BeforeEach
  void setUp() throws IOException {
    clearEverything();
    sector = sector("Atendimento");
    otherSector = sector("Ouvidoria");
    category = category();
  }

  @AfterEach
  void tearDown() throws IOException {
    clearEverything();
    sessionIds.forEach(sessions::deleteById);
  }

  @Test
  void theOwnerGetsBackExactlyWhatTheyUploadedUnderHeadersThatKeepItInert() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));
    byte[] png = png(2048);

    MvcResult created = owner.perform(upload(ticketUploads(ticket), "../../tmp/foto‮gnp.exe",
        "application/x-msdownload", png), true)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.ticketId").value(ticket.getId().toString()))
        .andExpect(jsonPath("$.messageId").isEmpty())
        .andExpect(jsonPath("$.filename").value("fotognp.exe.png"))
        .andExpect(jsonPath("$.contentType").value("image/png"))
        .andExpect(jsonPath("$.sizeBytes").value(png.length))
        .andExpect(jsonPath("$.sha256").value(sha256(png)))
        .andExpect(jsonPath("$.uploadedByKind").value("CONSUMER"))
        .andExpect(jsonPath("$.storageKey").doesNotExist())
        .andReturn();
    String id = body(created).get("id").asText();
    assertThat(created.getResponse().getHeader("Location")).isEqualTo("/api/attachments/" + id);

    MvcResult download = owner.perform(get("/api/attachments/{id}/content", id), false)
        .andExpect(status().isOk())
        .andExpect(header().string("Content-Type", "image/png"))
        .andExpect(header().string("Content-Length", String.valueOf(png.length)))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"))
        .andReturn();
    assertThat(download.getResponse().getContentAsByteArray()).isEqualTo(png);
    assertThat(download.getResponse().getHeader("Content-Disposition"))
        .startsWith("attachment;").contains("fotognp.exe.png");
    assertThat(download.getResponse().getHeader("Cache-Control")).contains("no-store");

    owner.perform(get("/api/tickets/{id}/attachments", ticket.getId()), false)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].id").value(id));
    owner.perform(get("/api/attachments/{id}", id), false)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.filename").value("fotognp.exe.png"));

    // The key is built from identifiers; nothing the client named reaches disk.
    assertThat(storage.exists("tickets/" + ticket.getId() + "/" + id)).isTrue();
    assertThat(storedFiles()).hasSize(1);
  }

  @Test
  void theTypeIsJudgedByTheBytesNotByWhatTheClientDeclared() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));

    owner.perform(upload(ticketUploads(ticket), "foto.png", "image/png",
        "<html><script>alert(1)</script></html>".getBytes(StandardCharsets.UTF_8)), true)
        .andExpect(status().isUnsupportedMediaType())
        .andExpect(jsonPath("$.message").value("This file type is not accepted"));
    owner.perform(upload(ticketUploads(ticket), "desenho.svg", "image/svg+xml",
        "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8)), true)
        .andExpect(status().isUnsupportedMediaType());

    owner.perform(upload(ticketUploads(ticket), "foto.png", "image/png", pdf(512)), true)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.contentType").value("application/pdf"))
        .andExpect(jsonPath("$.filename").value("foto.png.pdf"));

    assertThat(storedFiles()).hasSize(1);
  }

  @Test
  void someoneWhoCannotReadTheChamadoIsToldNothingExists() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));
    String id = uploadedId(owner, ticket, png(256));
    Browser stranger = anonymousConsumer();

    stranger.perform(get("/api/attachments/{id}/content", id), false)
        .andExpect(status().isNotFound());
    stranger.perform(get("/api/attachments/{id}", id), false)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Attachment not found"));
    stranger.perform(get("/api/tickets/{id}/attachments", ticket.getId()), false)
        .andExpect(status().isNotFound());
    stranger.perform(upload(ticketUploads(ticket), "x.png", "image/png", png(256)), true)
        .andExpect(status().isNotFound());
    // Knowing the tracking code grants nothing either; there is no route that takes it.
    stranger.perform(get("/api/attachments/{id}/content", UUID.randomUUID()), false)
        .andExpect(status().isNotFound());

    mvc.perform(get("/api/attachments/{id}/content", id)).andExpect(status().isUnauthorized());
    owner.perform(upload(ticketUploads(ticket), "x.png", "image/png", png(256)), false)
        .andExpect(status().isForbidden());
    assertThat(storedFiles()).hasSize(1);
  }

  @Test
  void staffReadByAssignmentOrByTheirScopeAndDoNotFileOnTheConsumersBehalf() throws Exception {
    Browser owner = anonymousConsumer();
    EmployeeOidcUser assigned = staff(RoleCode.MEDIATOR, sector, "52998224725");
    EmployeeOidcUser colleague = staff(RoleCode.MEDIATOR, sector, "11144477735");
    EmployeeOidcUser manager = staff(RoleCode.MANAGER, sector, "39053344705");
    EmployeeOidcUser elsewhere = staff(RoleCode.MANAGER, otherSector, "15350946056");
    EmployeeOidcUser admin = staff(RoleCode.ADMIN, null, "71428793860");
    Ticket ticket = tickets.save(ticket(owner.id, sector, assigned.getId()));
    String content = "/api/attachments/" + uploadedId(owner, ticket, png(256)) + "/content";

    mvc.perform(get(content).with(oidcLogin().oidcUser(assigned))).andExpect(status().isOk());
    mvc.perform(get(content).with(oidcLogin().oidcUser(manager))).andExpect(status().isOk());
    mvc.perform(get(content).with(oidcLogin().oidcUser(admin))).andExpect(status().isOk());
    mvc.perform(get(content).with(oidcLogin().oidcUser(colleague))).andExpect(status().isNotFound());
    mvc.perform(get(content).with(oidcLogin().oidcUser(elsewhere))).andExpect(status().isNotFound());

    mvc.perform(upload(ticketUploads(ticket), "x.png", "image/png", png(256))
        .with(oidcLogin().oidcUser(assigned)).with(csrf()))
        .andExpect(status().isForbidden());
  }

  @Test
  void filesInAConversationBelongToTheMessageTheirAuthorWrote() throws Exception {
    Browser owner = anonymousConsumer();
    EmployeeOidcUser mediator = staff(RoleCode.MEDIATOR, sector, "52998224725");
    Ticket ticket = tickets.save(ticket(owner.id, sector, mediator.getId()));
    Conversation thread = conversations.save(conversation(ticket, ConversationType.ATTENDANCE));
    Message consumerReply = messages.save(message(thread, ActorKind.CONSUMER, owner.id));
    Message staffReply = messages.save(message(thread, ActorKind.EMPLOYEE, mediator.getId()));

    MvcResult sent = owner.perform(upload(messageUploads(consumerReply), "recibo.pdf",
        "application/pdf", pdf(1024)), true)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.ticketId").isEmpty())
        .andExpect(jsonPath("$.messageId").value(consumerReply.getId().toString()))
        .andReturn();
    mvc.perform(upload(messageUploads(staffReply), "resposta.pdf", "application/pdf", pdf(1024))
        .with(oidcLogin().oidcUser(mediator)).with(csrf()))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.uploadedByKind").value("EMPLOYEE"));

    // Neither side attaches to what the other wrote.
    owner.perform(upload(messageUploads(staffReply), "x.pdf", "application/pdf", pdf(64)), true)
        .andExpect(status().isForbidden());
    mvc.perform(upload(messageUploads(consumerReply), "x.pdf", "application/pdf", pdf(64))
        .with(oidcLogin().oidcUser(mediator)).with(csrf()))
        .andExpect(status().isForbidden());

    owner.perform(get("/api/messages/{id}/attachments", consumerReply.getId()), false)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].id").value(body(sent).get("id").asText()));
    // Message files are not filed with the chamado itself.
    owner.perform(get("/api/tickets/{id}/attachments", ticket.getId()), false)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(0));
    owner.perform(get("/api/attachments/{id}/content", body(sent).get("id").asText()), false)
        .andExpect(status().isOk());

    anonymousConsumer().perform(get("/api/messages/{id}/attachments", consumerReply.getId()), false)
        .andExpect(status().isNotFound());

    thread.setClosedAt(Instant.now());
    conversations.save(thread);
    owner.perform(upload(messageUploads(consumerReply), "x.pdf", "application/pdf", pdf(64)), true)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value("This conversation is closed"));
  }

  @Test
  void oneFileMayNotExceedTheSizeLimitNorBeEmpty() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));

    owner.perform(upload(ticketUploads(ticket), "grande.png", "image/png", png(MAX_FILE_BYTES + 1)),
        true)
        .andExpect(status().isContentTooLarge());
    owner.perform(upload(ticketUploads(ticket), "vazio.png", "image/png", new byte[0]), true)
        .andExpect(status().isBadRequest());
    owner.perform(multipart(ticketUploads(ticket)), true)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.file").value("is required"));
    owner.perform(upload(ticketUploads(ticket), "cabe.png", "image/png", png(MAX_FILE_BYTES)), true)
        .andExpect(status().isCreated());

    assertThat(storedFiles()).hasSize(1);
  }

  @Test
  void aChamadoHoldsLimitedFilesCountingThoseSentInItsConversations() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));
    Conversation thread = conversations.save(conversation(ticket, ConversationType.ATTENDANCE));
    Message reply = messages.save(message(thread, ActorKind.CONSUMER, owner.id));

    uploadedId(owner, ticket, png(1024));
    uploadedId(owner, ticket, png(1024));
    owner.perform(upload(messageUploads(reply), "3.png", "image/png", png(1024)), true)
        .andExpect(status().isCreated());

    owner.perform(upload(ticketUploads(ticket), "4.png", "image/png", png(1024)), true)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value("A chamado may hold at most 3 files"));
    owner.perform(upload(messageUploads(reply), "4.png", "image/png", png(1024)), true)
        .andExpect(status().isConflict());

    assertThat(storedFiles()).hasSize(3);
  }

  @Test
  void aChamadoHoldsLimitedBytes() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));

    uploadedId(owner, ticket, png(60 * 1024));
    owner.perform(upload(ticketUploads(ticket), "2.png", "image/png", png(60 * 1024)), true)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value("A chamado may hold at most 102400 bytes of files"));
    owner.perform(upload(ticketUploads(ticket), "2.png", "image/png", png(40 * 1024)), true)
        .andExpect(status().isCreated());

    assertThat(storedFiles()).hasSize(2);
  }

  @Test
  void aClosedChamadoAcceptsNoFilesButItsFilesStayReadable() throws Exception {
    Browser owner = anonymousConsumer();
    Ticket ticket = tickets.save(ticket(owner.id, sector, null));
    String id = uploadedId(owner, ticket, png(256));

    Instant now = Instant.now();
    ticket.setStatus(TicketStatus.CLOSED);
    ticket.setClosedAt(now);
    tickets.save(ticket);

    owner.perform(upload(ticketUploads(ticket), "tarde.png", "image/png", png(256)), true)
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.message").value("This chamado is closed"));
    owner.perform(get("/api/attachments/{id}/content", id), false).andExpect(status().isOk());
  }

  private String uploadedId(Browser owner, Ticket ticket, byte[] content) throws Exception {
    MvcResult result = owner.perform(upload(ticketUploads(ticket), "arquivo.png", "image/png",
        content), true).andExpect(status().isCreated()).andReturn();
    return body(result).get("id").asText();
  }

  private static String ticketUploads(Ticket ticket) {
    return "/api/tickets/" + ticket.getId() + "/attachments";
  }

  private static String messageUploads(Message message) {
    return "/api/messages/" + message.getId() + "/attachments";
  }

  private static AbstractMockHttpServletRequestBuilder<?> upload(String path, String filename,
      String declaredType, byte[] content) {
    return multipart(path).file(new MockMultipartFile("file", filename, declaredType, content));
  }

  /** A PNG signature followed by filler: enough for recognition, which is all that is checked. */
  private static byte[] png(int length) {
    byte[] content = filler(length);
    byte[] signature = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    System.arraycopy(signature, 0, content, 0, Math.min(signature.length, length));
    return content;
  }

  private static byte[] pdf(int length) {
    byte[] content = filler(length);
    byte[] signature = "%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII);
    System.arraycopy(signature, 0, content, 0, Math.min(signature.length, length));
    return content;
  }

  private static byte[] filler(int length) {
    byte[] content = new byte[length];
    for (int index = 0; index < length; index++) {
      content[index] = (byte) (index * 31);
    }
    return content;
  }

  private static String sha256(byte[] content) throws Exception {
    return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(content));
  }

  private JsonNode body(MvcResult result) throws Exception {
    return json.readTree(result.getResponse().getContentAsString());
  }

  private Path storageRoot() {
    return ((LocalFileStorage) storage).root();
  }

  private List<Path> storedFiles() throws IOException {
    Path tickets = storageRoot().resolve("tickets");
    if (!Files.exists(tickets)) {
      return List.of();
    }
    try (Stream<Path> files = Files.walk(tickets)) {
      return files.filter(Files::isRegularFile).toList();
    }
  }

  private void clearEverything() throws IOException {
    attachments.deleteAll();
    messages.deleteAll();
    conversations.deleteAll();
    events.deleteAll();
    tickets.deleteAll();
    categories.deleteAll();
    employees.deleteAll();
    sectors.deleteAll();
    consumers.deleteAll();
    Path tickets = storageRoot().resolve("tickets");
    if (Files.exists(tickets)) {
      try (Stream<Path> paths = Files.walk(tickets)) {
        for (Path path : paths.sorted(Comparator.reverseOrder()).toList()) {
          Files.delete(path);
        }
      }
    }
  }

  private Browser anonymousConsumer() throws Exception {
    Browser browser = new Browser();
    browser.csrf();
    MvcResult created = browser.perform(post("/api/auth/anonymous"), true)
        .andExpect(status().isCreated()).andReturn();
    browser.id = UUID.fromString(body(created).get("account").get("id").asText());
    // Signing in rotates the token.
    browser.csrf();
    return browser;
  }

  private EmployeeOidcUser staff(RoleCode code, Sector worksIn, String cpf) {
    Role role = roles.findByCode(code).orElseThrow();
    Instant now = Instant.now();
    Employee employee = new Employee();
    employee.setId(UUID.randomUUID());
    employee.setName("Staff " + code);
    employee.setCpf(cpf);
    employee.setRoleId(role.getId());
    employee.setSectorId(worksIn == null ? null : worksIn.getId());
    employee.setEnabled(true);
    employee.setCreatedAt(now);
    employee.setUpdatedAt(now);
    employees.save(employee);
    OidcIdToken token = new OidcIdToken("id-token", now, now.plusSeconds(60), Map.of("sub", cpf));
    return new EmployeeOidcUser(new EmployeePrincipal(employee, role), token, null);
  }

  private Ticket ticket(UUID consumerId, Sector routedTo, UUID assigneeId) {
    Instant now = Instant.now();
    Ticket ticket = new Ticket();
    ticket.setId(UUID.randomUUID());
    ticket.setType(TicketType.RECLAMACAO);
    ticket.setCategoryId(category.getId());
    ticket.setProblem("Cobrado duas vezes");
    ticket.setStatus(TicketStatus.IN_SERVICE);
    ticket.setConsumerId(consumerId);
    ticket.setTrackingCode(TrackingCode.generate());
    ticket.setSectorId(routedTo.getId());
    ticket.setAssigneeId(assigneeId);
    ticket.setCreatedAt(now);
    ticket.setUpdatedAt(now);
    return ticket;
  }

  private Conversation conversation(Ticket ticket, ConversationType type) {
    Conversation conversation = new Conversation();
    conversation.setId(UUID.randomUUID());
    conversation.setTicketId(ticket.getId());
    conversation.setType(type);
    conversation.setOpenedAt(Instant.now());
    return conversation;
  }

  private Message message(Conversation conversation, ActorKind authorKind, UUID authorId) {
    Message message = new Message();
    message.setId(UUID.randomUUID());
    message.setConversationId(conversation.getId());
    message.setAuthorKind(authorKind);
    message.setAuthorId(authorId);
    message.setContent("Segue o anexo.");
    message.setSentAt(Instant.now());
    return message;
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

  private Category category() {
    Instant now = Instant.now();
    Category category = new Category();
    category.setId(UUID.randomUUID());
    category.setName("Cobrança indevida");
    category.setEnabled(true);
    category.setCreatedAt(now);
    category.setUpdatedAt(now);
    return categories.save(category);
  }

  /** A consumer's browser: keeps the SESSION cookie and the current CSRF token. */
  private class Browser {
    private Cookie cookie;
    private String csrfToken;
    private UUID id;

    void csrf() throws Exception {
      MvcResult result = perform(get("/api/auth/csrf"), false).andExpect(status().isOk()).andReturn();
      csrfToken = body(result).get("token").asText();
    }

    ResultActions perform(AbstractMockHttpServletRequestBuilder<?> request, boolean withCsrf) throws Exception {
      if (cookie != null) {
        request.cookie(cookie);
      }
      if (withCsrf) {
        request.header("X-CSRF-TOKEN", csrfToken);
      }
      ResultActions result = mvc.perform(request);
      Cookie responseCookie = result.andReturn().getResponse().getCookie("SESSION");
      if (responseCookie != null) {
        cookie = responseCookie.getMaxAge() == 0 ? null : responseCookie;
        if (cookie != null) {
          sessionIds.add(new String(Base64.getDecoder().decode(cookie.getValue()),
              StandardCharsets.UTF_8));
        }
      }
      return result;
    }
  }
}
