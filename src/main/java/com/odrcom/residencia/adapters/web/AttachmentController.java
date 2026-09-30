package com.odrcom.residencia.adapters.web;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

import org.springframework.core.io.InputStreamResource;
import org.springframework.core.io.Resource;
import org.springframework.http.CacheControl;
import org.springframework.http.ContentDisposition;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.odrcom.residencia.adapters.security.AccountPrincipal;
import com.odrcom.residencia.adapters.web.dto.AttachmentResponse;
import com.odrcom.residencia.core.domain.Attachment;
import com.odrcom.residencia.core.service.AttachmentService;
import com.odrcom.residencia.core.service.IncomingFile;
import com.odrcom.residencia.core.service.StoredFile;

/**
 * Upload, listing and download of the files on a chamado.
 *
 * <p>One file per upload request, sent as the multipart part {@code file}.
 * Downloads are always served as attachments under a sandboxing policy, so a
 * stored file is saved rather than rendered in the application's origin.
 */
@RestController
@RequestMapping("/api")
public class AttachmentController {
  /** Nothing a downloaded file contains may run or load anything in this origin. */
  private static final String DOWNLOAD_POLICY = "default-src 'none'; sandbox";

  private final AttachmentService attachments;

  public AttachmentController(AttachmentService attachments) {
    this.attachments = attachments;
  }

  @PostMapping(path = "/tickets/{ticketId}/attachments",
      consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public ResponseEntity<AttachmentResponse> attachToTicket(
      @AuthenticationPrincipal AccountPrincipal principal, @PathVariable UUID ticketId,
      @RequestPart("file") MultipartFile file) {
    return created(attachments.attachToTicket(principal.toActor(), ticketId, incoming(file)));
  }

  @GetMapping("/tickets/{ticketId}/attachments")
  public List<AttachmentResponse> listForTicket(@AuthenticationPrincipal AccountPrincipal principal,
      @PathVariable UUID ticketId) {
    return attachments.listForTicket(principal.toActor(), ticketId).stream()
        .map(AttachmentResponse::from).toList();
  }

  @PostMapping(path = "/messages/{messageId}/attachments",
      consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
  public ResponseEntity<AttachmentResponse> attachToMessage(
      @AuthenticationPrincipal AccountPrincipal principal, @PathVariable UUID messageId,
      @RequestPart("file") MultipartFile file) {
    return created(attachments.attachToMessage(principal.toActor(), messageId, incoming(file)));
  }

  @GetMapping("/messages/{messageId}/attachments")
  public List<AttachmentResponse> listForMessage(@AuthenticationPrincipal AccountPrincipal principal,
      @PathVariable UUID messageId) {
    return attachments.listForMessage(principal.toActor(), messageId).stream()
        .map(AttachmentResponse::from).toList();
  }

  @GetMapping("/attachments/{attachmentId}")
  public AttachmentResponse get(@AuthenticationPrincipal AccountPrincipal principal,
      @PathVariable UUID attachmentId) {
    return AttachmentResponse.from(attachments.get(principal.toActor(), attachmentId));
  }

  @GetMapping("/attachments/{attachmentId}/content")
  public ResponseEntity<Resource> download(@AuthenticationPrincipal AccountPrincipal principal,
      @PathVariable UUID attachmentId) {
    StoredFile stored = attachments.open(principal.toActor(), attachmentId);
    Attachment attachment = stored.attachment();
    return ResponseEntity.ok()
            .contentType(MediaType.parseMediaType(attachment.getContentType()))
            .contentLength(attachment.getSizeBytes())
            .header(HttpHeaders.CONTENT_DISPOSITION, ContentDisposition.attachment().filename(attachment.getFilename(), StandardCharsets.UTF_8).build().toString())
            .header("Content-Security-Policy", DOWNLOAD_POLICY)
            .header("X-Content-Type-Options", "nosniff")
            .cacheControl(CacheControl.noStore().cachePrivate())
            .body(new InputStreamResource(stored.content()));
  }

  private static IncomingFile incoming(MultipartFile file) {
    return new IncomingFile(file.getOriginalFilename(), file.getSize(), file);
  }

  private static ResponseEntity<AttachmentResponse> created(Attachment attachment) {
    return ResponseEntity.created(URI.create("/api/attachments/" + attachment.getId()))
        .body(AttachmentResponse.from(attachment));
  }
}