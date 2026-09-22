package com.odrcom.residencia.adapters.web;

import java.util.List;
import java.util.UUID;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.adapters.web.dto.ConversationCreateRequest;
import com.odrcom.residencia.adapters.web.dto.ConversationDetailResponse;
import com.odrcom.residencia.adapters.web.dto.ConversationResponse;
import com.odrcom.residencia.adapters.web.dto.ConversationUpdateRequest;
import com.odrcom.residencia.adapters.web.dto.MessageCreateRequest;
import com.odrcom.residencia.adapters.web.dto.MessageResponse;
import com.odrcom.residencia.core.service.ConversationService;

import jakarta.validation.Valid;

/**
 * Every route requires authentication through the default rule in SecurityConfig,
 * and writes require the CSRF token like the rest of the API.
 */
@RestController
@RequestMapping("/api/conversations")
public class ConversationController {
  private final ConversationService conversations;

  public ConversationController(ConversationService conversations) {
    this.conversations = conversations;
  }

  @PostMapping
  @ResponseStatus(HttpStatus.CREATED)
  public ConversationResponse open(@Valid @RequestBody ConversationCreateRequest request,
      @AuthenticationPrincipal AccountPrincipal principal) {
    return ConversationResponse.from(conversations.open(principal.getId(), request.subject()));
  }

  @GetMapping
  public List<ConversationResponse> mine(@AuthenticationPrincipal AccountPrincipal principal) {
    return conversations.listOwnedBy(principal.getId()).stream()
        .map(ConversationResponse::from).toList();
  }

  @GetMapping("/{id}")
  public ConversationDetailResponse detail(@PathVariable UUID id,
      @AuthenticationPrincipal AccountPrincipal principal) {
    var thread = conversations.readThread(id, principal.getId(), principal.getRole());
    return ConversationDetailResponse.from(thread.conversation(), thread.messages());
  }

  @PutMapping("/{id}")
  public ConversationResponse rename(@PathVariable UUID id,
      @Valid @RequestBody ConversationUpdateRequest request,
      @AuthenticationPrincipal AccountPrincipal principal) {
    return ConversationResponse.from(
        conversations.rename(id, request.subject(), principal.getId(), principal.getRole()));
  }

  @DeleteMapping("/{id}")
  @ResponseStatus(HttpStatus.NO_CONTENT)
  public void delete(@PathVariable UUID id, @AuthenticationPrincipal AccountPrincipal principal) {
    conversations.delete(id, principal.getId(), principal.getRole());
  }

  @GetMapping("/{id}/messages")
  public List<MessageResponse> messages(@PathVariable UUID id,
      @AuthenticationPrincipal AccountPrincipal principal) {
    return conversations.messagesOf(id, principal.getId(), principal.getRole()).stream()
        .map(MessageResponse::from).toList();
  }

  @PostMapping("/{id}/messages")
  @ResponseStatus(HttpStatus.CREATED)
  public MessageResponse post(@PathVariable UUID id,
      @Valid @RequestBody MessageCreateRequest request,
      @AuthenticationPrincipal AccountPrincipal principal) {
    return MessageResponse.from(
        conversations.post(id, request.content(), principal.getId(), principal.getRole()));
  }
}
