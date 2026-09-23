package com.odrcom.residencia.adapters.web;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.Authentication;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.authentication.session.SessionAuthenticationStrategy;
import org.springframework.security.web.context.SecurityContextRepository;
import org.springframework.security.web.csrf.CsrfToken;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.adapters.security.ConsumerPrincipal;
import com.odrcom.residencia.adapters.web.dto.AccountResponse;
import com.odrcom.residencia.adapters.web.dto.AnonymousRegistrationResponse;
import com.odrcom.residencia.adapters.web.dto.AuthSessionResponse;
import com.odrcom.residencia.adapters.web.dto.CsrfResponse;
import com.odrcom.residencia.adapters.web.dto.KeyLoginRequest;
import com.odrcom.residencia.adapters.web.dto.LoginRequest;
import com.odrcom.residencia.adapters.web.dto.RegisterRequest;
import com.odrcom.residencia.core.domain.Consumer;
import com.odrcom.residencia.core.service.AnonymousRegistration;
import com.odrcom.residencia.core.service.ConsumerAccountService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final ConsumerAccountService consumers;
  private final AuthenticationManager authenticationManager;
  private final SecurityContextRepository contextRepository;
  private final SessionAuthenticationStrategy sessionStrategy;

  public AuthController(ConsumerAccountService consumers, AuthenticationManager authenticationManager,
      SecurityContextRepository contextRepository, SessionAuthenticationStrategy sessionStrategy) {
    this.consumers = consumers;
    this.authenticationManager = authenticationManager;
    this.contextRepository = contextRepository;
    this.sessionStrategy = sessionStrategy;
  }

  @GetMapping("/csrf")
  public CsrfResponse csrf(CsrfToken csrfToken) {
    return new CsrfResponse(csrfToken.getHeaderName(), csrfToken.getToken());
  }

  /** Public registration creates an identified consumer, never staff. */
  @PostMapping("/register")
  @ResponseStatus(HttpStatus.CREATED)
  public AccountResponse register(@Valid @RequestBody RegisterRequest request) {
    return AccountResponse.from(
        consumers.register(request.name(), request.email(), request.password()));
  }

  /**
   * Creates a consumer with no identifying detail and returns their key.
   *
   * <p>The key is shown here once and never again: only its hash is stored, and
   * there is no contact detail to recover it through.
   */
  @PostMapping("/anonymous")
  @ResponseStatus(HttpStatus.CREATED)
  public AnonymousRegistrationResponse registerAnonymous(HttpServletRequest request,
      HttpServletResponse response) {
    AnonymousRegistration registration = consumers.registerAnonymous();
    authenticate(new ConsumerPrincipal(registration.consumer()), request, response);
    return new AnonymousRegistrationResponse(
        AccountResponse.from(registration.consumer()), registration.key().presented());
  }

  @PostMapping("/login")
  public AccountResponse login(@Valid @RequestBody LoginRequest login, HttpServletRequest request,
      HttpServletResponse response) {
    Authentication authentication = authenticationManager.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated(login.email(), login.password()));
    establish(authentication, request, response);
    return AccountResponse.from((AccountPrincipal) authentication.getPrincipal());
  }

  /** Signs an anonymous consumer in with their access key. */
  @PostMapping("/key")
  public AccountResponse loginWithKey(@Valid @RequestBody KeyLoginRequest login,
      HttpServletRequest request, HttpServletResponse response) {
    Consumer consumer = consumers.authenticateWithKey(login.key())
        // A malformed key, an unknown selector and a wrong verifier are all
        // reported identically, so nothing reveals which keys exist.
        .orElseThrow(() -> new BadCredentialsException("Invalid access key"));
    ConsumerPrincipal principal = new ConsumerPrincipal(consumer);
    authenticate(principal, request, response);
    return AccountResponse.from(principal);
  }

  @GetMapping("/session")
  public AuthSessionResponse session(@AuthenticationPrincipal AccountPrincipal principal) {
    return principal == null
        ? new AuthSessionResponse(false, null)
        : new AuthSessionResponse(true, AccountResponse.from(principal));
  }

  @GetMapping("/me")
  public AccountResponse me(@AuthenticationPrincipal AccountPrincipal principal) {
    return AccountResponse.from(principal);
  }

  /** Establishes a session for a principal verified outside the provider chain. */
  private void authenticate(AccountPrincipal principal, HttpServletRequest request,
      HttpServletResponse response) {
    principal.eraseCredentials();
    establish(UsernamePasswordAuthenticationToken.authenticated(
        principal, null, principal.getAuthorities()), request, response);
  }

  /** Rotates the session ID and CSRF token, then saves the context to Redis. */
  private void establish(Authentication authentication, HttpServletRequest request,
      HttpServletResponse response) {
    sessionStrategy.onAuthentication(authentication, request, response);
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    contextRepository.saveContext(context, request, response);
  }
}
