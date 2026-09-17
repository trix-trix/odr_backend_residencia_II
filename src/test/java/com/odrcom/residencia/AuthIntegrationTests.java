package com.odrcom.residencia;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;

import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.data.redis.RedisSessionRepository;
import org.springframework.session.Session;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.core.domain.UserRole;
import com.odrcom.residencia.core.exception.AccountConflictException;
import com.odrcom.residencia.core.port.UserRepository;
import com.odrcom.residencia.core.service.AccountService;

import jakarta.servlet.http.Cookie;
import tools.jackson.databind.ObjectMapper;

@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@AutoConfigureMockMvc
@ActiveProfiles("test")
@Import(AuthIntegrationTests.ProbeConfiguration.class)
class AuthIntegrationTests {
  private static final String PASSWORD = "a-long-test-password";
  @Autowired MockMvc mvc;
  @Autowired ObjectMapper json;
  @Autowired UserRepository users;
  @Autowired AccountService accounts;
  @Autowired PasswordEncoder encoder;
  @Autowired RedisSessionRepository sessions;
  private final List<String> sessionIds = new ArrayList<>();

  @BeforeEach
  void clearTestAccounts() {
    users.deleteAll();
  }

  @AfterEach
  void clearTestSessions() {
    sessionIds.forEach(sessions::deleteById);
  }

  @Test
  void anonymousVisitorsNeedNoAccountAndCannotAccessProtectedRoutes() throws Exception {
    mvc.perform(get("/api/auth/session"))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.authenticated").value(false))
        .andExpect(jsonPath("$.user").isEmpty())
        .andExpect(result -> assertThat(result.getResponse().getCookie("SESSION")).isNull());
    mvc.perform(get("/api/auth/me")).andExpect(status().isUnauthorized())
        .andExpect(jsonPath("$.message").value("Authentication required"));
    mvc.perform(get("/api/admin/probe")).andExpect(status().isUnauthorized());
    assertThat(users.count()).isZero();
  }

  @Test
  void csrfIsRequiredEvenForPublicLoginAndRegistration() throws Exception {
    mvc.perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
        .content(loginBody("consumer@example.com", PASSWORD)))
        .andExpect(status().isForbidden()).andExpect(jsonPath("$.message").value("Access denied"));
    mvc.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
        .content(registerBody("Consumer", "consumer@example.com", PASSWORD)))
        .andExpect(status().isForbidden());
    Browser browser = new Browser();
    browser.csrf();
    assertThat(browser.cookie.isHttpOnly()).isTrue();
    assertThat(browser.cookie.getAttribute("SameSite")).isEqualTo("Lax");
    assertThat(browser.cookie.getSecure()).isFalse(); // Test profile only.
    assertThat(sessions.findById(sessionId(browser.cookie))).isNotNull();
    browser.perform(post("/api/auth/login").header("X-CSRF-TOKEN", "invalid")
        .contentType(MediaType.APPLICATION_JSON).content(loginBody("consumer@example.com", PASSWORD)), false)
        .andExpect(status().isForbidden());
  }

  @Test
  void registrationPersistsOnlyAHashedPasswordAndCannotChoosePrivilegedRole() throws Exception {
    Browser browser = new Browser();
    browser.csrf();
    browser.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
        .content(json.writeValueAsString(Map.of("name", " Consumer ", "email", " CONSUMER@example.com ",
            "password", PASSWORD, "role", "ADMIN"))), true)
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.name").value("Consumer"))
        .andExpect(jsonPath("$.email").value("consumer@example.com"))
        .andExpect(jsonPath("$.role").value("CONSUMER"))
        .andExpect(jsonPath("$.password").doesNotExist())
        .andExpect(jsonPath("$.passwordHash").doesNotExist());
    var persisted = users.findByEmail("consumer@example.com").orElseThrow();
    assertThat(persisted.getPasswordHash()).isNotEqualTo(PASSWORD);
    assertThat(encoder.matches(PASSWORD, persisted.getPasswordHash())).isTrue();
    assertThat(persisted.getRole()).isEqualTo(UserRole.CONSUMER);
    assertThat(persisted.getVersion()).isNotNull();
    browser.perform(get("/api/auth/session"), false)
        .andExpect(jsonPath("$.authenticated").value(false));
    browser.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
        .content(registerBody("Another", "Consumer@Example.COM", PASSWORD)), true)
        .andExpect(status().isConflict());
    assertThat(users.count()).isEqualTo(1);
  }

  @Test
  void invalidRegistrationReturnsFieldErrorsWithoutSavingAccount() throws Exception {
    Browser browser = new Browser();
    browser.csrf();
    browser.perform(post("/api/auth/register").contentType(MediaType.APPLICATION_JSON)
        .content(registerBody(" ", "invalid-email", "short")), true)
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.fieldErrors.name").exists())
        .andExpect(jsonPath("$.fieldErrors.email").exists())
        .andExpect(jsonPath("$.fieldErrors.password").exists());
    assertThat(users.count()).isZero();
  }

  @Test
  void loginRotatesSessionAndCsrfAndPersistsCredentialFreeIdentityInRedis() throws Exception {
    var account = accounts.registerConsumer("Consumer", "consumer@example.com", PASSWORD);
    Browser browser = new Browser();
    browser.csrf();
    Cookie anonymousCookie = browser.cookie;
    browser.login("CONSUMER@example.com", PASSWORD).andExpect(status().isOk())
        .andExpect(jsonPath("$.id").value(account.getId().toString()));
    assertThat(browser.cookie.getValue()).isNotEqualTo(anonymousCookie.getValue());
    assertThat(sessions.findById(sessionId(anonymousCookie))).isNull();
    Session stored = sessions.findById(sessionId(browser.cookie));
    assertThat(stored).isNotNull();
    assertThat(stored.getMaxInactiveInterval()).isEqualTo(Duration.ofMinutes(30));
    SecurityContext context = stored.getAttribute(HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
    assertThat(context.getAuthentication().getCredentials()).isNull();
    var principal = (AccountPrincipal) context.getAuthentication().getPrincipal();
    assertThat(principal.getPassword()).isNull();
    assertThat(principal.getId()).isEqualTo(account.getId());
    browser.perform(get("/api/auth/me"), false).andExpect(status().isOk())
        .andExpect(jsonPath("$.email").value("consumer@example.com"))
        .andExpect(jsonPath("$.passwordHash").doesNotExist());
    browser.perform(get("/api/auth/session"), false)
        .andExpect(jsonPath("$.authenticated").value(true));
    browser.perform(post("/api/auth/logout"), true).andExpect(status().isForbidden());
    mvc.perform(get("/api/auth/me").cookie(anonymousCookie)).andExpect(status().isUnauthorized());
  }

  @Test
  void logoutRequiresFreshCsrfAndInvalidatesRedisSession() throws Exception {
    accounts.registerConsumer("Consumer", "consumer@example.com", PASSWORD);
    Browser browser = new Browser();
    browser.csrf();
    browser.login("consumer@example.com", PASSWORD).andExpect(status().isOk());
    browser.csrf();
    Cookie loggedInCookie = browser.cookie;
    browser.perform(post("/api/auth/logout"), false).andExpect(status().isForbidden());
    browser.perform(post("/api/auth/logout"), true).andExpect(status().isNoContent());
    assertThat(sessions.findById(sessionId(loggedInCookie))).isNull();
    mvc.perform(get("/api/auth/me").cookie(loggedInCookie)).andExpect(status().isUnauthorized());
    mvc.perform(get("/api/auth/session").cookie(loggedInCookie))
        .andExpect(jsonPath("$.authenticated").value(false));
  }

  @Test
  void invalidCredentialsAndDisabledAccountsHaveSameResponseAndNeverAuthenticate() throws Exception {
    var disabled = accounts.registerConsumer("Disabled", "disabled@example.com", PASSWORD);
    disabled.setEnabled(false);
    users.save(disabled);
    accounts.registerConsumer("Consumer", "consumer@example.com", PASSWORD);
    Browser browser = new Browser();
    browser.csrf();
    for (String email : List.of("absent@example.com", "disabled@example.com", "consumer@example.com")) {
      String password = email.startsWith("consumer") ? "wrong-password" : PASSWORD;
      browser.login(email, password).andExpect(status().isUnauthorized())
          .andExpect(jsonPath("$.message").value("Invalid email or password"));
      browser.perform(get("/api/auth/me"), false).andExpect(status().isUnauthorized());
    }
  }

  @Test
  void consumerCannotAccessAdminRoutesButAdministratorCan() throws Exception {
    var admin = accounts.registerConsumer("Admin", "admin@example.com", PASSWORD);
    admin.setRole(UserRole.ADMIN);
    users.save(admin);
    accounts.registerConsumer("Consumer", "consumer@example.com", PASSWORD);
    Browser consumer = new Browser();
    consumer.csrf();
    consumer.login("consumer@example.com", PASSWORD).andExpect(status().isOk());
    consumer.perform(get("/api/admin/probe"), false).andExpect(status().isForbidden());
    Browser administrator = new Browser();
    administrator.csrf();
    administrator.login("admin@example.com", PASSWORD).andExpect(status().isOk());
    administrator.perform(get("/api/admin/probe"), false).andExpect(status().isOk());
  }

  @Test
  void expiredRedisSessionCannotAuthenticate() throws Exception {
    accounts.registerConsumer("Consumer", "consumer@example.com", PASSWORD);
    Browser browser = new Browser();
    browser.csrf();
    browser.login("consumer@example.com", PASSWORD).andExpect(status().isOk());
    String key = "residencia:test:session:sessions:" + sessionId(browser.cookie);
    assertThat(sessions.getSessionRedisOperations().expire(key, Duration.ZERO)).isTrue();
    browser.perform(get("/api/auth/me"), false).andExpect(status().isUnauthorized());
  }

  @Test
  void concurrentRegistrationCreatesOneAccountAndReportsConflicts() throws Exception {
    CountDownLatch start = new CountDownLatch(1);
    try (var executor = Executors.newFixedThreadPool(4)) {
      List<Future<Boolean>> results = new ArrayList<>();
      for (int i = 0; i < 4; i++) {
        results.add(executor.submit(() -> {
          start.await();
          try {
            accounts.registerConsumer("Consumer", "race@example.com", PASSWORD);
            return true;
          } catch (AccountConflictException exception) {
            return false;
          }
        }));
      }
      start.countDown();
      int created = 0;
      for (Future<Boolean> result : results) {
        if (result.get(15, TimeUnit.SECONDS)) {
          created++;
        }
      }
      assertThat(created).isEqualTo(1);
      assertThat(users.count()).isEqualTo(1);
    }
  }

  private String registerBody(String name, String email, String password) {
    return json.writeValueAsString(Map.of("name", name, "email", email, "password", password));
  }

  private String loginBody(String email, String password) {
    return json.writeValueAsString(Map.of("email", email, "password", password));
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

    ResultActions login(String email, String password) throws Exception {
      return perform(post("/api/auth/login").contentType(MediaType.APPLICATION_JSON)
          .content(loginBody(email, password)), true);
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

  @TestConfiguration
  static class ProbeConfiguration {
    @Bean
    AdminProbe adminProbe() {
      return new AdminProbe();
    }
  }

  @RestController
  static class AdminProbe {
    @GetMapping("/api/admin/probe")
    Map<String, Boolean> probe() {
      return Map.of("allowed", true);
    }
  }
}
