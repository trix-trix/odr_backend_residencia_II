package com.odrcom.residencia.core.service;

import com.odrcom.residencia.core.domain.AccessKey;
import com.odrcom.residencia.core.domain.Consumer;

/**
 * A freshly created anonymous consumer and the key that reaches it.
 *
 * <p>The key exists in plaintext only here, on the way to the one response that
 * shows it. Only its hash is persisted, and it cannot be recovered afterwards.
 */
public record AnonymousRegistration(Consumer consumer, AccessKey key) {
}
