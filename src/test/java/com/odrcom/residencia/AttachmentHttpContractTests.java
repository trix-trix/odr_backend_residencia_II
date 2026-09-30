package com.odrcom.residencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.startsWith;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.oidcLogin;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.multipart;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.oauth2.core.oidc.OidcIdToken;
import org.springframework.session.data.redis.RedisSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.RequestBuilder;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

import com.odrcom.residencia.adapters.security.EmployeeOidcUser;
import com.odrcom.residencia.adapters.security.EmployeePrincipal;
import com.odrcom.residencia.core.domain.ActorKind;
import com.odrcom.residencia.core.domain.Category;
import com.odrcom.residencia.core.domain.Consumer;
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
import com.odrcom.residencia.core.service.ConsumerAccountService;

import jakarta.servlet.http.Cookie;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

/**
 * The attachment contract through the real HTTP stack: Spring Security, Redis
 * sessions, CSRF, PostgreSQL and the local storage adapter.
 *
 * <p>Limits come from application-test.yaml: 64KB per file, 3 files and 100KB per chamado.
 * MockMvc does not enforce the servlet container's multipart ceiling, so the
 * 413 exercised here is the service's own; the container's is covered by
 * MultipartLimitGuardTests at startup.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@ExtendWith(OutputCaptureExtension.class)
class AttachmentHttpContractTests {
    private static final String PASSWORD = "a-long-test-password";
    private static final int MAX_FILE = 64 * 1024;
    private static final byte[] PNG_MAGIC = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n'};
    private static final AtomicLong CPF_SEED = new AtomicLong(30_000_000_000L);

    @Autowired MockMvc mvc;
    @Autowired ObjectMapper json;
    @Autowired ConsumerAccountService accounts;
    @Autowired ConsumerRepository consumers;
    @Autowired EmployeeRepository employees;
    @Autowired RoleRepository roles;
    @Autowired SectorRepository sectors;
    @Autowired CategoryRepository categories;
    @Autowired TicketRepository tickets;
    @Autowired TicketEventRepository ticketEvents;
    @Autowired ConversationRepository conversations;
    @Autowired MessageRepository messages;
    @Autowired AttachmentRepository attachmentRows;
    @Autowired RedisSessionRepository sessions;

    private final List<String> sessionIds = new ArrayList<>();
    private Category category;

    @BeforeEach
    void setUp() {
        cleanDatabase();
        Instant now = Instant.now();
        Category created = new Category();
        created.setId(UUID.randomUUID());
        created.setName("Categoria " + UUID.randomUUID());
        created.setEnabled(true);
        created.setCreatedAt(now);
        created.setUpdatedAt(now);
        category = categories.save(created);
    }

    @AfterEach
    void tearDown() {
        cleanDatabase();
        sessionIds.forEach(sessions::deleteById);
    }

    // ---------------------------------------------------------------- write: authorization and state

    @Test
    void aRequestWithoutASessionIs401OnEverySingleRoute() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Message message = message(ticket, owner);
        String attachment = uploadOk(owner, ticketUrl(ticket.getId()), "a.png", png(50));

        Browser visitor = new Browser();
        visitor.csrf(); // a valid token, so the 401 is the authentication and not the CSRF filter

        for (Route route : routes(ticket.getId(), message.getId(), UUID.fromString(attachment))) {
            call(visitor, route).andExpect(status().isUnauthorized());
        }
    }

    @Test
    void anUploadWithoutTheCsrfHeaderIs403() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);

        owner.browser().perform(multipart(ticketUrl(ticket.getId()))
                        .file(new MockMultipartFile("file", "a.png", "image/png", png(50))), false)
                .andExpect(status().isForbidden());

        assertThat(attachmentRows.count()).isZero();
    }

    @Test
    void theOwnerUploadsToTheChamadoAndGets201WithLocationAndNoStorageKey() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        byte[] bytes = png(300);

        MvcResult result = owner.browser().upload(ticketUrl(ticket.getId()), "fatura.png", "image/png", bytes)
                .andExpect(status().isCreated())
                .andExpect(header().string("Location", startsWith("/api/attachments/")))
                .andExpect(jsonPath("$.ticketId").value(ticket.getId().toString()))
                .andExpect(jsonPath("$.messageId").isEmpty())
                .andExpect(jsonPath("$.filename").value("fatura.png"))
                .andExpect(jsonPath("$.contentType").value("image/png"))
                .andExpect(jsonPath("$.sizeBytes").value(300))
                .andExpect(jsonPath("$.sha256").value(sha256(bytes)))
                .andExpect(jsonPath("$.uploadedByKind").value("CONSUMER"))
                .andExpect(jsonPath("$.storageKey").doesNotExist())
                .andExpect(content().string(not(containsString("tickets/"))))
                .andReturn();

        String id = json.readTree(result.getResponse().getContentAsString()).get("id").asText();
        assertThat(result.getResponse().getHeader("Location")).endsWith(id);
    }

    @Test
    void theAuthorOfAMessageAttachesToItAndTheRowHasTheMessageAsItsOnlyOwner() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Message message = message(ticket, owner);

        owner.browser().upload(messageUrl(message.getId()), "prova.png", "image/png", png(80))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.messageId").value(message.getId().toString()))
                .andExpect(jsonPath("$.ticketId").isEmpty());
    }

    @Test
    void staffWhoCanReadTheChamadoStillCannotAttachToItDirectly() throws Exception {
        Person owner = person("Dono");
        Sector sector = sector();
        Employee mediator = employee(RoleCode.MEDIATOR, sector);
        Ticket ticket = ticket(owner.id(), sector, mediator);

        mvc.perform(multipart(ticketUrl(ticket.getId()))
                        .file(new MockMultipartFile("file", "a.png", "image/png", png(50)))
                        .with(asStaff(mediator)).with(csrf()))
                .andExpect(status().isForbidden());

        assertThat(attachmentRows.count()).isZero();
    }

    @Test
    void aClosedChamadoRefusesNewFilesButKeepsTheOldOnesReadable() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        byte[] bytes = png(120);
        String existing = uploadOk(owner, ticketUrl(ticket.getId()), "antes.png", bytes);

        close(ticket);

        owner.browser().upload(ticketUrl(ticket.getId()), "depois.png", "image/png", png(50))
                .andExpect(status().isConflict());
        MvcResult download = owner.browser().read(contentUrl(existing)).andExpect(status().isOk()).andReturn();
        assertThat(download.getResponse().getContentAsByteArray()).isEqualTo(bytes);
        assertThat(attachmentRows.count()).isEqualTo(1);
    }

    @Test
    void aClosedConversationRefusesNewFilesOnItsMessages() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Message message = message(ticket, owner);
        Conversation conversation = conversations.findById(message.getConversationId()).orElseThrow();
        conversation.setClosedAt(Instant.now());
        conversations.save(conversation);

        owner.browser().upload(messageUrl(message.getId()), "a.png", "image/png", png(50))
                .andExpect(status().isConflict());
    }

    @Test
    void aStrangerGets404IdenticalToAMissingIdOnEverySingleRoute() throws Exception {
        Person victim = person("Vitima");
        Person stranger = person("Estranho");
        Ticket ticket = ticket(victim.id(), null, null);
        Message message = message(ticket, victim);
        String attachment = uploadOk(victim, messageUrl(message.getId()), "prova.png", png(60));

        List<Route> real = routes(ticket.getId(), message.getId(), UUID.fromString(attachment));
        List<Route> missing = routes(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID());

        for (int i = 0; i < real.size(); i++) {
            MvcResult existing = call(stranger.browser(), real.get(i)).andReturn();
            MvcResult absent = call(stranger.browser(), missing.get(i)).andReturn();

            assertThat(existing.getResponse().getStatus()).as(real.get(i).url()).isEqualTo(404);
            assertThat(existing.getResponse().getContentAsString()).as(real.get(i).url())
                    .isEqualTo(absent.getResponse().getContentAsString());
        }
        assertThat(attachmentRows.count()).isEqualTo(1);
    }

    // ---------------------------------------------------------------- validation

    @Test
    void whateverTheFileIsCalledOrDeclaredOnlyItsBytesDecideAndNothingIsStored() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Map<String, byte[]> refused = new LinkedHashMap<>();
        refused.put("html", "<!DOCTYPE html><html><body>x".getBytes(StandardCharsets.UTF_8));
        refused.put("script", "<script>alert(1)</script>".getBytes(StandardCharsets.UTF_8));
        refused.put("svg", "<svg xmlns=\"http://www.w3.org/2000/svg\"/>".getBytes(StandardCharsets.UTF_8));
        refused.put("xml", "<?xml version=\"1.0\"?><a/>".getBytes(StandardCharsets.UTF_8));
        refused.put("exe", "MZ\u0090\u0000\u0003\u0000\u0000\u0000".getBytes(StandardCharsets.ISO_8859_1));
        refused.put("pdf with a leading newline", "\n%PDF-1.7\n".getBytes(StandardCharsets.US_ASCII));

        for (Map.Entry<String, byte[]> entry : refused.entrySet()) {
            owner.browser().upload(ticketUrl(ticket.getId()), "inocente.png", "image/png", entry.getValue())
                    .andExpect(status().isUnsupportedMediaType());
        }
        assertThat(attachmentRows.count()).isZero();
    }

    @Test
    void anEmptyFileAndAMissingPartAre400() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);

        owner.browser().upload(ticketUrl(ticket.getId()), "vazio.png", "image/png", new byte[0])
                .andExpect(status().isBadRequest());
        owner.browser().perform(multipart(ticketUrl(ticket.getId())).param("other", "x"), true)
                .andExpect(status().isBadRequest())
                .andExpect(jsonPath("$.fieldErrors.file").exists());
    }

    @Test
    void aFileExactlyAtTheLimitIsAcceptedAndOneByteOverIs413() throws Exception {
        Person owner = person("Dono");
        Ticket exact = ticket(owner.id(), null, null);
        Ticket over = ticket(owner.id(), null, null);

        owner.browser().upload(ticketUrl(exact.getId()), "limite.png", "image/png", png(MAX_FILE))
                .andExpect(status().isCreated());
        owner.browser().upload(ticketUrl(over.getId()), "passou.png", "image/png", png(MAX_FILE + 1))
                .andExpect(status().isPayloadTooLarge());
    }

    @Test
    void theFileCountLimitSumsIntakeAndMessagesTogether() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Message message = message(ticket, owner);

        uploadOk(owner, ticketUrl(ticket.getId()), "um.png", png(20));
        uploadOk(owner, ticketUrl(ticket.getId()), "dois.png", png(20));
        uploadOk(owner, messageUrl(message.getId()), "tres.png", png(20));

        owner.browser().upload(ticketUrl(ticket.getId()), "quatro.png", "image/png", png(20))
                .andExpect(status().isConflict());
        owner.browser().upload(messageUrl(message.getId()), "quatro.png", "image/png", png(20))
                .andExpect(status().isConflict());
        assertThat(attachmentRows.count()).isEqualTo(3);
    }

    @Test
    void theTotalSizeLimitIsEnforcedAcrossFiles() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);

        uploadOk(owner, ticketUrl(ticket.getId()), "grande.png", png(MAX_FILE));
        owner.browser().upload(ticketUrl(ticket.getId()), "outro.png", "image/png", png(40_000))
                .andExpect(status().isConflict());
        assertThat(attachmentRows.count()).isEqualTo(1);
    }

    @Test
    void parallelUploadsNeverExceedTheFileCountLimit() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Cookie cookie = owner.browser().cookie;
        String token = owner.browser().csrfToken;
        int attempts = 8;
        CountDownLatch start = new CountDownLatch(1);

        List<Integer> statuses = new ArrayList<>();
        try (var pool = Executors.newFixedThreadPool(attempts)) {
            List<Future<Integer>> results = new ArrayList<>();
            for (int i = 0; i < attempts; i++) {
                results.add(pool.submit(() -> {
                    start.await();
                    return mvc.perform(multipart(ticketUrl(ticket.getId()))
                                    .file(new MockMultipartFile("file", "c.png", "image/png", png(200)))
                                    .cookie(cookie).header("X-CSRF-TOKEN", token))
                            .andReturn().getResponse().getStatus();
                }));
            }
            start.countDown();
            for (Future<Integer> result : results) {
                statuses.add(result.get(30, TimeUnit.SECONDS));
            }
        }

        assertThat(statuses.stream().filter(s -> s == 201).count()).isEqualTo(3);
        assertThat(statuses.stream().filter(s -> s == 409).count()).isEqualTo(attempts - 3);
        assertThat(attachmentRows.countOnTicket(ticket.getId())).isEqualTo(3);
    }

    @Test
    void theNameIsSanitisedAndTheTypeAndDigestComeFromTheBytesNotTheClient() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        byte[] bytes = png(500);

        owner.browser().upload(ticketUrl(ticket.getId()), "../../programa.exe", "application/x-msdownload", bytes)
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.filename").value("programa.exe.png"))
                .andExpect(jsonPath("$.contentType").value("image/png"))
                .andExpect(jsonPath("$.sha256").value(sha256(bytes)));
    }

    // ---------------------------------------------------------------- read: authorization and download

    @Test
    void theOwnerDownloadsExactlyWhatWasSentWithTheFourSecurityHeaders() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        byte[] polyglot = concat(png(40), "<script>alert(1)</script>".getBytes(StandardCharsets.US_ASCII));
        String id = uploadOk(owner, ticketUrl(ticket.getId()), "x.html", polyglot);

        MvcResult result = owner.browser().read(contentUrl(id))
                .andExpect(status().isOk())
                .andExpect(header().string("Content-Disposition", startsWith("attachment")))
                .andExpect(header().string("Content-Security-Policy", "default-src 'none'; sandbox"))
                .andExpect(header().string("X-Content-Type-Options", "nosniff"))
                .andExpect(header().string("Cache-Control", "no-store, private"))
                .andExpect(header().string("Content-Type", "image/png"))
                .andReturn();

        assertThat(sha256(result.getResponse().getContentAsByteArray())).isEqualTo(sha256(polyglot));
    }

    @Test
    void metadataAndBothListingsFollowTheirOwner() throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        Message message = message(ticket, owner);

        String first = uploadOk(owner, ticketUrl(ticket.getId()), "primeiro.png", png(30));
        Thread.sleep(10);
        uploadOk(owner, ticketUrl(ticket.getId()), "segundo.png", png(30));
        uploadOk(owner, messageUrl(message.getId()), "da-mensagem.png", png(30));

        owner.browser().read(ticketUrl(ticket.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(2))
                .andExpect(jsonPath("$[0].filename").value("primeiro.png"))
                .andExpect(jsonPath("$[1].filename").value("segundo.png"));
        owner.browser().read(messageUrl(message.getId()))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.length()").value(1))
                .andExpect(jsonPath("$[0].filename").value("da-mensagem.png"));
        owner.browser().read("/api/attachments/" + first)
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.id").value(first))
                .andExpect(jsonPath("$.storageKey").doesNotExist());
    }

    @Test
    void staffReadsWhatTheirAssignmentAndScopeReachAndNothingElse() throws Exception {
        Person owner = person("Dono");
        Sector mine = sector();
        Sector theirs = sector();
        Employee assigned = employee(RoleCode.MEDIATOR, mine);
        Employee otherMediator = employee(RoleCode.MEDIATOR, theirs);
        Employee myManager = employee(RoleCode.MANAGER, mine);
        Employee theirManager = employee(RoleCode.MANAGER, theirs);
        Employee admin = employee(RoleCode.ADMIN, null);

        Ticket routed = ticket(owner.id(), mine, assigned);
        Ticket triage = ticket(owner.id(), null, null);
        String routedFile = uploadOk(owner, ticketUrl(routed.getId()), "a.png", png(50));
        String triageFile = uploadOk(owner, ticketUrl(triage.getId()), "b.png", png(50));

        // ATT-20: the assigned employee reads.
        readAsStaff(assigned, routedFile).andExpect(status().isOk());
        // A mediator of another sector, not assigned, is told it does not exist.
        readAsStaff(otherMediator, routedFile).andExpect(status().isNotFound());
        // ATT-21: sector scope reaches only its own sector's chamados.
        readAsStaff(myManager, routedFile).andExpect(status().isOk());
        readAsStaff(theirManager, routedFile).andExpect(status().isNotFound());
        // ATT-22: installation scope reaches everything.
        readAsStaff(admin, routedFile).andExpect(status().isOk());
        // ATT-23: a chamado in triage has no sector, so only installation scope reaches it.
        readAsStaff(myManager, triageFile).andExpect(status().isNotFound());
        readAsStaff(admin, triageFile).andExpect(status().isOk());
    }

    // ---------------------------------------------------------------- the tracking code is not a credential

    @Test
    void holdingATrackingCodeGrantsNothingOnAnyReadRoute() throws Exception {
        Person owner = person("Dono");
        Person stranger = person("Estranho");
        Ticket ticket = ticket(owner.id(), null, null);
        String attachment = uploadOk(owner, ticketUrl(ticket.getId()), "a.png", png(50));
        String code = ticket.getTrackingCode();
        List<String> readUrls = List.of(ticketUrl(ticket.getId()), "/api/attachments/" + attachment,
                contentUrl(attachment));

        for (String url : readUrls) {
            mvc.perform(get(url).header("X-Tracking-Code", code)).andExpect(status().isUnauthorized());
            mvc.perform(get(url).param("trackingCode", code)).andExpect(status().isUnauthorized());
            mvc.perform(get(url).header("Authorization", "Bearer " + code)).andExpect(status().isUnauthorized());
            stranger.browser().perform(get(url).param("trackingCode", code).header("X-Tracking-Code", code), false)
                    .andExpect(status().isNotFound());
        }

        Browser visitor = new Browser();
        visitor.csrf();
        visitor.perform(multipart(ticketUrl(ticket.getId()))
                        .file(new MockMultipartFile("file", "a.png", "image/png", png(50)))
                        .param("trackingCode", code), true)
                .andExpect(status().isUnauthorized());
    }

    @Test
    void anAnonymousReporterSignsBackInWithTheKeyAndReadsTheirOwnFile() throws Exception {
        Browser first = new Browser();
        first.csrf();
        JsonNode created = json.readTree(first.perform(post("/api/auth/anonymous"), true)
                .andExpect(status().isCreated()).andReturn().getResponse().getContentAsString());
        String key = created.get("accessKey").asText();
        UUID consumerId = UUID.fromString(created.get("account").get("id").asText());
        first.csrf();

        Ticket ticket = ticket(consumerId, null, null);
        byte[] bytes = png(90);
        String attachment = uploadOk(new Person(null, consumerId, first), ticketUrl(ticket.getId()), "denuncia.png", bytes);

        first.csrf();
        first.perform(post("/api/auth/logout"), true).andExpect(status().isNoContent());

        Browser returning = new Browser();
        returning.csrf();
        returning.perform(post("/api/auth/key").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("key", key))), true).andExpect(status().isOk());
        MvcResult download = returning.read(contentUrl(attachment)).andExpect(status().isOk()).andReturn();
        assertThat(download.getResponse().getContentAsByteArray()).isEqualTo(bytes);

        Browser wrong = new Browser();
        wrong.csrf();
        wrong.perform(post("/api/auth/key").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("key", key.substring(0, key.indexOf('.')) + ".wrong"))), true)
                .andExpect(status().isUnauthorized());
    }

    // ---------------------------------------------------------------- logs

    @Test
    void nothingLoggedDuringUploadsAndDownloadsNamesTheFileOrItsKey(CapturedOutput output) throws Exception {
        Person owner = person("Dono");
        Ticket ticket = ticket(owner.id(), null, null);
        byte[] pdf = "%PDF-1.7\n1 0 obj\n".getBytes(StandardCharsets.US_ASCII);

        String id = uploadOk(owner, ticketUrl(ticket.getId()), "joao-silva-assedio.pdf", pdf);
        owner.browser().read(contentUrl(id)).andExpect(status().isOk());
        owner.browser().upload(ticketUrl(ticket.getId()), "joao-silva-assedio.png", "image/png",
                "<html>x".getBytes(StandardCharsets.UTF_8)).andExpect(status().isUnsupportedMediaType());

        assertThat(output.getAll()).contains("attachment action=upload", "attachment action=download");
        assertThat(output.getAll()).doesNotContain("joao-silva").doesNotContain("assedio")
                .doesNotContain("tickets/" + ticket.getId());
    }

    // ---------------------------------------------------------------- helpers

    private record Route(boolean upload, String url) {
    }

    private record Person(Consumer account, UUID id, Browser browser) {
    }

    private static List<Route> routes(UUID ticketId, UUID messageId, UUID attachmentId) {
        return List.of(
                new Route(false, ticketUrl(ticketId)),
                new Route(true, ticketUrl(ticketId)),
                new Route(false, messageUrl(messageId)),
                new Route(true, messageUrl(messageId)),
                new Route(false, "/api/attachments/" + attachmentId),
                new Route(false, contentUrl(attachmentId.toString())));
    }

    private ResultActions call(Browser browser, Route route) throws Exception {
        return route.upload()
                ? browser.upload(route.url(), "novo.png", "image/png", png(40))
                : browser.read(route.url());
    }

    private ResultActions readAsStaff(Employee employee, String attachmentId) throws Exception {
        return mvc.perform(get(contentUrl(attachmentId)).with(asStaff(employee)));
    }

    private static String ticketUrl(UUID ticketId) {
        return "/api/tickets/" + ticketId + "/attachments";
    }

    private static String messageUrl(UUID messageId) {
        return "/api/messages/" + messageId + "/attachments";
    }

    private static String contentUrl(String attachmentId) {
        return "/api/attachments/" + attachmentId + "/content";
    }

    private String uploadOk(Person person, String url, String filename, byte[] bytes) throws Exception {
        MvcResult result = person.browser().upload(url, filename, "image/png", bytes)
                .andExpect(status().isCreated()).andReturn();
        return json.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    private Person person(String name) throws Exception {
        String email = name.toLowerCase() + "-" + UUID.randomUUID().toString().substring(0, 8) + "@example.com";
        Consumer account = accounts.register(name, email, PASSWORD);
        Browser browser = new Browser();
        browser.csrf();
        browser.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
                        .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))), true)
                .andExpect(status().isOk());
        browser.csrf(); // the token rotates on login
        return new Person(account, account.getId(), browser);
    }

    private Sector sector() {
        Instant now = Instant.now();
        Sector sector = new Sector();
        sector.setId(UUID.randomUUID());
        sector.setName("Setor " + UUID.randomUUID());
        sector.setEnabled(true);
        sector.setCreatedAt(now);
        sector.setUpdatedAt(now);
        return sectors.save(sector);
    }

    private Employee employee(RoleCode code, Sector sector) {
        Instant now = Instant.now();
        Role role = roles.findByCode(code).orElseThrow();
        Employee employee = new Employee();
        employee.setId(UUID.randomUUID());
        employee.setName(code.name());
        employee.setCpf(String.valueOf(CPF_SEED.incrementAndGet()));
        employee.setRoleId(role.getId());
        employee.setSectorId(sector == null ? null : sector.getId());
        employee.setEnabled(true);
        employee.setCreatedAt(now);
        employee.setUpdatedAt(now);
        return employees.save(employee);
    }

    private RequestPostProcessor asStaff(Employee employee) {
        Role role = roles.findById(employee.getRoleId()).orElseThrow();
        OidcIdToken token = new OidcIdToken("id-token", Instant.now(), Instant.now().plusSeconds(60),
                Map.of("sub", employee.getCpf()));
        return oidcLogin().oidcUser(new EmployeeOidcUser(new EmployeePrincipal(employee, role), token, null));
    }

    private Ticket ticket(UUID consumerId, Sector sector, Employee assignee) {
        Instant now = Instant.now();
        Ticket ticket = new Ticket();
        ticket.setId(UUID.randomUUID());
        ticket.setType(TicketType.RECLAMACAO);
        ticket.setCategoryId(category.getId());
        ticket.setProblem("Cobranca indevida");
        ticket.setStatus(sector == null ? TicketStatus.SUBMITTED : TicketStatus.ROUTED);
        ticket.setConsumerId(consumerId);
        ticket.setTrackingCode("TRK" + UUID.randomUUID().toString().replace("-", "").substring(0, 12).toUpperCase());
        ticket.setSectorId(sector == null ? null : sector.getId());
        ticket.setAssigneeId(assignee == null ? null : assignee.getId());
        ticket.setCreatedAt(now);
        ticket.setUpdatedAt(now);
        return tickets.save(ticket);
    }

    private void close(Ticket ticket) {
        ticket.setStatus(TicketStatus.CLOSED);
        ticket.setClosedAt(Instant.now());
        tickets.save(ticket);
    }

    private Message message(Ticket ticket, Person author) {
        Instant now = Instant.now();
        Conversation conversation = new Conversation();
        conversation.setId(UUID.randomUUID());
        conversation.setTicketId(ticket.getId());
        conversation.setType(ConversationType.ATTENDANCE);
        conversation.setOpenedAt(now);
        conversations.save(conversation);

        Message message = new Message();
        message.setId(UUID.randomUUID());
        message.setConversationId(conversation.getId());
        message.setAuthorKind(ActorKind.CONSUMER);
        message.setAuthorId(author.id());
        message.setContent("Segue a prova");
        message.setSentAt(now);
        return messages.save(message);
    }

    /** Children first, so no foreign key ever blocks a delete and other suites find a clean schema. */
    private void cleanDatabase() {
        attachmentRows.deleteAll();
        messages.deleteAll();
        conversations.deleteAll();
        ticketEvents.deleteAll();
        tickets.deleteAll();
        categories.deleteAll();
        employees.deleteAll();
        sectors.deleteAll();
        consumers.deleteAll();
    }

    private static byte[] png(int size) {
        byte[] bytes = new byte[Math.max(size, PNG_MAGIC.length)];
        System.arraycopy(PNG_MAGIC, 0, bytes, 0, PNG_MAGIC.length);
        return bytes;
    }

    private static byte[] concat(byte[] first, byte[] second) {
        byte[] out = new byte[first.length + second.length];
        System.arraycopy(first, 0, out, 0, first.length);
        System.arraycopy(second, 0, out, first.length, second.length);
        return out;
    }

    private static String sha256(byte[] bytes) throws Exception {
        return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
    }

    private String sessionId(Cookie cookie) {
        return new String(Base64.getDecoder().decode(cookie.getValue()), StandardCharsets.UTF_8);
    }

    private class Browser {
        private Cookie cookie;
        private String csrfToken;

        void csrf() throws Exception {
            MvcResult result = perform(get("/api/auth/csrf"), false).andExpect(status().isOk()).andReturn();
            csrfToken = json.readTree(result.getResponse().getContentAsString()).get("token").asText();
        }

        ResultActions upload(String url, String filename, String declaredType, byte[] bytes) throws Exception {
            return perform(multipart(url).file(new MockMultipartFile("file", filename, declaredType, bytes)), true);
        }

        ResultActions read(String url) throws Exception {
            return perform(MockMvcRequestBuilders.get(url), false);
        }

        /** Takes any request builder, so plain and multipart requests share the cookie and CSRF handling. */
        ResultActions perform(RequestBuilder builder, boolean withCsrf) throws Exception {
            RequestBuilder decorated = servletContext -> {
                MockHttpServletRequest request = builder.buildRequest(servletContext);
                if (cookie != null) {
                    request.setCookies(cookie);
                }
                if (withCsrf) {
                    request.addHeader("X-CSRF-TOKEN", csrfToken);
                }
                return request;
            };
            ResultActions result = mvc.perform(decorated);
            Cookie responseCookie = result.andReturn().getResponse().getCookie("SESSION");
            if (responseCookie != null) {
                cookie = responseCookie.getMaxAge() == 0 ? null : responseCookie;
                if (cookie != null) {
                    sessionIds.add(sessionId(cookie));
                }
            }
            return result;
        }
    }
}