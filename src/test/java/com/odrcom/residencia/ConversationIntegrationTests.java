package com.odrcom.residencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.delete;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.session.data.redis.RedisSessionRepository;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import com.odrcom.residencia.core.domain.User;
import com.odrcom.residencia.core.domain.UserRole;
import com.odrcom.residencia.core.port.ConversationRepository;
import com.odrcom.residencia.core.port.MessageRepository;
import com.odrcom.residencia.core.port.UserRepository;
import com.odrcom.residencia.core.service.AccountService;

import jakarta.servlet.http.Cookie;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
class ConversationIntegrationTests {
  private static final String PASSWORD = "a-long-test-password";
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired UserRepository users;
  @Autowired ConversationRepository conversations;
  @Autowired MessageRepository messages;
  @Autowired AccountService accounts;
  @Autowired RedisSessionRepository sessions;
  private final List<String> sessionIds = new ArrayList<>();

  @BeforeEach
  void clearTestData() {
    messages.deleteAll();
    conversations.deleteAll();
    users.deleteAll();
  }

  @AfterEach
  void clearTestSessions() {
    sessionIds.forEach(sessions::deleteById);
  }

  @Test
  void anonymousVisitorsCannotReachConversations() throws Exception {
    mvc.perform(get("/api/conversations")).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/conversations/" + UUID.randomUUID())).andExpect(status().isUnauthorized());
    Browser browser = new Browser();
    browser.csrf();
    browser.perform(post("/api/conversations").contentType(MediaType.APPLICATION_JSON)
        .content(subjectBody("Cobranca indevida")), true)
        .andExpect(status().isUnauthorized());
    assertThat(conversations.count()).isZero();
  }

  @Test
  void writesRequireTheCsrfTokenEvenWhenSignedIn() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    consumer.perform(post("/api/conversations").contentType(MediaType.APPLICATION_JSON)
        .content(subjectBody("Cobranca indevida")), false)
        .andExpect(status().isForbidden())
        .andExpect(jsonPath("$.message").value("Access denied"));
    assertThat(conversations.count()).isZero();
  }

  @Test
  void consumerOpensListsAndReadsOwnConversations() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    UUID ownerId = users.findByEmail("consumer@example.com").orElseThrow().getId();
    MvcResult created = consumer.open(" Cobranca indevida ")
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.subject").value("Cobranca indevida"))
        .andExpect(jsonPath("$.clientId").value(ownerId.toString()))
        .andExpect(jsonPath("$.createdAt").exists())
        .andReturn();
    String conversationId = json.readTree(created.getResponse().getContentAsString()).get("id").asText();

    consumer.perform(get("/api/conversations"), false).andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(1))
        .andExpect(jsonPath("$[0].id").value(conversationId));
    consumer.perform(get("/api/conversations/" + conversationId), false).andExpect(status().isOk())
        .andExpect(jsonPath("$.subject").value("Cobranca indevida"))
        .andExpect(jsonPath("$.messages").isEmpty());
    assertThat(conversations.count()).isEqualTo(1);
  }

  @Test
  void postingMessagesAppendsThemInOrderAndTouchesTheConversation() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    UUID authorId = users.findByEmail("consumer@example.com").orElseThrow().getId();
    String conversationId = consumer.openId("Produto com defeito");
    var opened = conversations.findById(UUID.fromString(conversationId)).orElseThrow();

    consumer.sendMessage(conversationId, " Primeira mensagem ").andExpect(status().isCreated())
        .andExpect(jsonPath("$.content").value("Primeira mensagem"))
        .andExpect(jsonPath("$.authorId").value(authorId.toString()))
        .andExpect(jsonPath("$.conversationId").value(conversationId));
    consumer.sendMessage(conversationId, "Segunda mensagem").andExpect(status().isCreated());

    consumer.perform(get("/api/conversations/" + conversationId), false).andExpect(status().isOk())
        .andExpect(jsonPath("$.messages.length()").value(2))
        .andExpect(jsonPath("$.messages[0].content").value("Primeira mensagem"))
        .andExpect(jsonPath("$.messages[1].content").value("Segunda mensagem"));
    consumer.perform(get("/api/conversations/" + conversationId + "/messages"), false)
        .andExpect(status().isOk()).andExpect(jsonPath("$.length()").value(2));

    var touched = conversations.findById(UUID.fromString(conversationId)).orElseThrow();
    assertThat(touched.getUpdatedAt()).isAfterOrEqualTo(opened.getUpdatedAt());
    assertThat(messages.count()).isEqualTo(2);
  }

  @Test
  void anotherConsumerCannotReadOrWriteAConversationTheyDoNotOwn() throws Exception {
    Browser owner = signedIn("owner@example.com");
    String conversationId = owner.openId("Assunto do dono");
    owner.sendMessage(conversationId, "Mensagem do dono").andExpect(status().isCreated());

    Browser intruder = signedIn("intruder@example.com");
    intruder.perform(get("/api/conversations"), false).andExpect(status().isOk())
        .andExpect(jsonPath("$.length()").value(0));
    intruder.perform(get("/api/conversations/" + conversationId), false)
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("Access denied"));
    intruder.perform(get("/api/conversations/" + conversationId + "/messages"), false)
        .andExpect(status().isForbidden());
    intruder.sendMessage(conversationId, "Mensagem intrusa").andExpect(status().isForbidden());
    intruder.perform(put("/api/conversations/" + conversationId)
        .contentType(MediaType.APPLICATION_JSON).content(subjectBody("Sequestrado")), true)
        .andExpect(status().isForbidden());
    intruder.perform(delete("/api/conversations/" + conversationId), true)
        .andExpect(status().isForbidden());

    assertThat(conversations.count()).isEqualTo(1);
    assertThat(messages.count()).isEqualTo(1);
  }

  @Test
  void administratorCanReadAnyConversation() throws Exception {
    Browser owner = signedIn("owner@example.com");
    String conversationId = owner.openId("Assunto do dono");
    owner.sendMessage(conversationId, "Mensagem do dono").andExpect(status().isCreated());

    User admin = accounts.registerConsumer("Admin", "admin@example.com", PASSWORD);
    admin.setRole(UserRole.ADMIN);
    users.save(admin);
    Browser administrator = new Browser();
    administrator.csrf();
    administrator.login("admin@example.com").andExpect(status().isOk());
    administrator.perform(get("/api/conversations/" + conversationId), false)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.messages.length()").value(1));
  }

  @Test
  void renamingAndDeletingApplyAndTheThreadGoesWithTheConversation() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    String conversationId = consumer.openId("Assunto original");
    consumer.sendMessage(conversationId, "Mensagem").andExpect(status().isCreated());

    consumer.perform(put("/api/conversations/" + conversationId)
        .contentType(MediaType.APPLICATION_JSON).content(subjectBody(" Assunto corrigido ")), true)
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.subject").value("Assunto corrigido"));

    consumer.perform(delete("/api/conversations/" + conversationId), true)
        .andExpect(status().isNoContent());
    consumer.perform(get("/api/conversations/" + conversationId), false)
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.message").value("Conversation not found"));
    assertThat(conversations.count()).isZero();
    assertThat(messages.count()).isZero();
  }

  @Test
  void invalidPayloadsReturnFieldErrorsAndPersistNothing() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    consumer.perform(post("/api/conversations").contentType(MediaType.APPLICATION_JSON)
        .content(subjectBody("   ")), true)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.subject").exists());

    String conversationId = consumer.openId("Assunto valido");
    consumer.sendMessage(conversationId, "   ").andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.content").exists());
    assertThat(messages.count()).isZero();
  }

  @Test
  void unknownConversationIsNotFoundOnEveryRoute() throws Exception {
    Browser consumer = signedIn("consumer@example.com");
    String absent = UUID.randomUUID().toString();
    consumer.perform(get("/api/conversations/" + absent), false).andExpect(status().isNotFound());
    consumer.sendMessage(absent, "Mensagem").andExpect(status().isNotFound());
    consumer.perform(delete("/api/conversations/" + absent), true).andExpect(status().isNotFound());
  }

  private Browser signedIn(String email) throws Exception {
    accounts.registerConsumer("Consumer", email, PASSWORD);
    Browser browser = new Browser();
    browser.csrf();
    browser.login(email).andExpect(status().isOk());
    browser.csrf(); // Login rotates the CSRF token.
    return browser;
  }

  private String subjectBody(String subject) {
    return json.writeValueAsString(Map.of("subject", subject));
  }

  private String contentBody(String content) {
    return json.writeValueAsString(Map.of("content", content));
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

    ResultActions login(String email) throws Exception {
      return perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
          .content(json.writeValueAsString(Map.of("email", email, "password", PASSWORD))), true);
    }

    ResultActions open(String subject) throws Exception {
      return perform(post("/api/conversations").contentType(MediaType.APPLICATION_JSON)
          .content(subjectBody(subject)), true);
    }

    String openId(String subject) throws Exception {
      MvcResult result = open(subject).andExpect(status().isCreated()).andReturn();
      return json.readTree(result.getResponse().getContentAsString()).get("id").asText();
    }

    ResultActions sendMessage(String conversationId, String content) throws Exception {
      return perform(post("/api/conversations/" + conversationId + "/messages")
          .contentType(MediaType.APPLICATION_JSON).content(contentBody(content)), true);
    }

    ResultActions perform(MockHttpServletRequestBuilder request, boolean withCsrf) throws Exception {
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
          sessionIds.add(sessionId(cookie));
        }
      }
      return result;
    }
  }
}
