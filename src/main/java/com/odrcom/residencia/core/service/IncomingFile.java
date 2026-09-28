package com.odrcom.residencia.core.service;

import org.springframework.core.io.InputStreamSource;

/**
 * An upload as the core sees it, independent of the multipart request it
 * arrived in.
 *
 * @param filename what the uploader called it; a label only, never trusted
 * @param size the byte count the transport measured
 * @param content the bytes, opened once
 */
public record IncomingFile(String filename, long size, InputStreamSource content) {
}
