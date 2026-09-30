package com.odrcom.residencia.adapters.web;

import java.util.LinkedHashMap;
import java.util.Map;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.AuthenticationException;
import org.springframework.validation.FieldError;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.MultipartException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;

import com.odrcom.residencia.adapters.web.dto.ApiError;
import com.odrcom.residencia.core.exception.NotFoundException;
import com.odrcom.residencia.core.exception.AccountConflictException;
import com.odrcom.residencia.core.exception.AttachmentTooLargeException;
import com.odrcom.residencia.core.exception.ConflictException;
import com.odrcom.residencia.core.exception.ForbiddenException;
import com.odrcom.residencia.core.exception.InvalidAttachmentException;
import com.odrcom.residencia.core.exception.UnsupportedAttachmentTypeException;
import com.odrcom.residencia.core.port.StoragePort.StorageException;

@RestControllerAdvice
public class RestExceptionHandler {
  private static final Logger log = LoggerFactory.getLogger(RestExceptionHandler.class);

  @ExceptionHandler(AuthenticationException.class)
  public ResponseEntity<ApiError> handleAuthentication(AuthenticationException exception) {
    return ResponseEntity.status(HttpStatus.UNAUTHORIZED)
            .body(new ApiError("Invalid email or password"));
  }

  @ExceptionHandler(AccountConflictException.class)
  public ResponseEntity<ApiError> handleAccountConflict(AccountConflictException exception) {
    return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(NotFoundException.class)
  public ResponseEntity<ApiError> handleNotFound(NotFoundException exception) {
    return ResponseEntity.status(HttpStatus.NOT_FOUND)
            .body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(ForbiddenException.class)
  public ResponseEntity<ApiError> handleForbidden(ForbiddenException exception) {
    return ResponseEntity.status(HttpStatus.FORBIDDEN).body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(ConflictException.class)
  public ResponseEntity<ApiError> handleConflict(ConflictException exception) {
    return ResponseEntity.status(HttpStatus.CONFLICT).body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(UnsupportedAttachmentTypeException.class)
  public ResponseEntity<ApiError> handleUnsupportedType(UnsupportedAttachmentTypeException exception) {
    return ResponseEntity.status(HttpStatus.UNSUPPORTED_MEDIA_TYPE)
            .body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(AttachmentTooLargeException.class)
  public ResponseEntity<ApiError> handleTooLarge(AttachmentTooLargeException exception) {
    return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE)
            .body(new ApiError(exception.getMessage()));
  }

  /** The container refused the body before any handler saw it. */
  @ExceptionHandler(MaxUploadSizeExceededException.class)
  public ResponseEntity<ApiError> handleUploadTooLarge(MaxUploadSizeExceededException exception) {
    return ResponseEntity.status(HttpStatus.CONTENT_TOO_LARGE)
            .body(new ApiError("The upload is too large"));
  }

  @ExceptionHandler(InvalidAttachmentException.class)
  public ResponseEntity<ApiError> handleInvalidAttachment(InvalidAttachmentException exception) {
    return ResponseEntity.badRequest().body(new ApiError(exception.getMessage()));
  }

  @ExceptionHandler(MissingServletRequestPartException.class)
  public ResponseEntity<ApiError> handleMissingPart(MissingServletRequestPartException exception) {
    return ResponseEntity.badRequest().body(new ApiError("Request validation failed",
            Map.of(exception.getRequestPartName(), "is required")));
  }

  @ExceptionHandler(MultipartException.class)
  public ResponseEntity<ApiError> handleMultipart(MultipartException exception) {
    return ResponseEntity.badRequest().body(new ApiError("Malformed multipart request"));
  }

  /**
   * Storage messages name storage keys, paths or buckets, so none reaches the client
   * and none reaches the log either: only the exception classes are recorded.
   */
  @ExceptionHandler(StorageException.class)
  public ResponseEntity<ApiError> handleStorage(StorageException exception) {
    log.error("Attachment storage failed: {} (root cause: {})",
            exception.getClass().getSimpleName(), rootCauseName(exception));
    return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
            .body(new ApiError("The file could not be stored or read"));
  }

  @ExceptionHandler(MethodArgumentNotValidException.class)
  public ResponseEntity<ApiError> handleValidation(MethodArgumentNotValidException exception) {
    Map<String, String> fieldErrors = new LinkedHashMap<>();
    for (FieldError error : exception.getBindingResult().getFieldErrors()) {
      fieldErrors.putIfAbsent(error.getField(), error.getDefaultMessage());
    }
    return ResponseEntity.badRequest()
            .body(new ApiError("Request validation failed", fieldErrors));
  }

  private static String rootCauseName(Throwable throwable) {
    Throwable root = throwable;
    while (root.getCause() != null && root.getCause() != root) {
      root = root.getCause();
    }
    return root.getClass().getSimpleName();
  }
}