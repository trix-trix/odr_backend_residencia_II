package com.odrcom.residencia.adapters.web;

import org.springframework.http.HttpStatus;
import org.springframework.security.authentication.AuthenticationManager;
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
import com.odrcom.residencia.adapters.web.dto.AuthSessionResponse;
import com.odrcom.residencia.adapters.web.dto.CsrfResponse;
import com.odrcom.residencia.adapters.web.dto.LoginRequest;
import com.odrcom.residencia.adapters.web.dto.RegisterRequest;
import com.odrcom.residencia.adapters.web.dto.UserResponse;
import com.odrcom.residencia.core.service.AccountService;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.Valid;

@RestController
@RequestMapping("/api/auth")
public class AuthController {
  private final AccountService accounts;
  private final AuthenticationManager authenticationManager;
  private final SecurityContextRepository contextRepository;
  private final SessionAuthenticationStrategy sessionStrategy;

  public AuthController(AccountService accounts, AuthenticationManager authenticationManager,
      SecurityContextRepository contextRepository, SessionAuthenticationStrategy sessionStrategy) {
    this.accounts = accounts;
    this.authenticationManager = authenticationManager;
    this.contextRepository = contextRepository;
    this.sessionStrategy = sessionStrategy;
  }

  @GetMapping("/csrf")
  public CsrfResponse csrf(CsrfToken csrfToken) {
    return new CsrfResponse(csrfToken.getHeaderName(), csrfToken.getToken());
  }

  @PostMapping("/register")
  @ResponseStatus(HttpStatus.CREATED)
  public UserResponse register(@Valid @RequestBody RegisterRequest request) {
    return UserResponse.from(accounts.registerConsumer(request.name(), request.email(), request.password()));
  }

  @PostMapping("/login")
  public UserResponse login(@Valid @RequestBody LoginRequest login, HttpServletRequest request,
      HttpServletResponse response) {
    Authentication authentication = authenticationManager.authenticate(
        UsernamePasswordAuthenticationToken.unauthenticated(login.email(), login.password()));
    sessionStrategy.onAuthentication(authentication, request, response);
    SecurityContext context = SecurityContextHolder.createEmptyContext();
    context.setAuthentication(authentication);
    SecurityContextHolder.setContext(context);
    contextRepository.saveContext(context, request, response);
    return UserResponse.from((AccountPrincipal) authentication.getPrincipal());
  }

  @GetMapping("/session")
  public AuthSessionResponse session(@AuthenticationPrincipal AccountPrincipal principal) {
    return principal == null
        ? new AuthSessionResponse(false, null)
        : new AuthSessionResponse(true, UserResponse.from(principal));
  }

  @GetMapping("/me")
  public UserResponse me(@AuthenticationPrincipal AccountPrincipal principal) {
    return UserResponse.from(principal);
  }
}
