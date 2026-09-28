package com.odrcom.residencia.adapters.storage;

import java.util.regex.Pattern;

import com.odrcom.residencia.core.port.StoragePort.StorageException;

/**
 * The one shape of storage key every adapter accepts.
 *
 * <p>The application only ever generates lowercase identifiers joined by
 * slashes, so anything else — dots, empty segments, a leading slash — is
 * refused before it reaches a filesystem or a bucket, whatever that store
 * would have made of it.
 */
final class StorageKeys {
  /** Lowercase segments of letters, digits and hyphens, joined by slashes. */
  private static final Pattern KEY = Pattern.compile("[a-z0-9-]+(/[a-z0-9-]+)*");

  private StorageKeys() {
  }

  static String requireValid(String key) {
    if (key == null || !KEY.matcher(key).matches()) {
      throw new StorageException("Refusing malformed storage key");
    }
    return key;
  }
}
