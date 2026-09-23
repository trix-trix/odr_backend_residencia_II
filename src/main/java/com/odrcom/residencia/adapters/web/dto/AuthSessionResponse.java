package com.odrcom.residencia.adapters.web.dto;

public record AuthSessionResponse(boolean authenticated, AccountResponse user) {
}
