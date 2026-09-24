package com.odrcom.residencia.adapters.web.dto;

/**
 * Whether this request carries a signed-in account, for a client deciding which
 * UI to show. {@code account} is null for a visitor with no session at all,
 * which is not the same as an anonymous consumer: that one is signed in and
 * reports {@code anonymous: true}.
 */
public record AuthSessionResponse(boolean authenticated, AccountResponse account) {
}
