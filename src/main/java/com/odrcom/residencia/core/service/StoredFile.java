package com.odrcom.residencia.core.service;

import java.io.InputStream;

import com.odrcom.residencia.core.domain.Attachment;

/**
 * An attachment the caller was allowed to read, with its bytes opened.
 * The caller closes {@code content}.
 */
public record StoredFile(Attachment attachment, InputStream content) {
}
