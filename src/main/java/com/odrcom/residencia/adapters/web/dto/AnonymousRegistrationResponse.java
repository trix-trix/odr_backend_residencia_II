package com.odrcom.residencia.adapters.web.dto;

/**
 * The one and only time an anonymous consumer's access key is shown.
 *
 * <p>Only a hash of the key is stored, so it cannot be shown again or
 * recovered. Clients must tell the consumer to keep it: losing it means losing
 * access to their calls, because no contact detail is attached to reset it.
 */
public record AnonymousRegistrationResponse(AccountResponse account, String accessKey) {
}
