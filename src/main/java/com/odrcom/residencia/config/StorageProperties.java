package com.odrcom.residencia.config;

import java.nio.file.Path;
import java.util.List;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.util.unit.DataSize;

/**
 * Where attachment bytes are kept and what an upload may be.
 *
 * <p>The limits are defaults chosen to keep the feature usable, not product
 * rules anyone agreed; an installation overrides them here. The multipart
 * limits under {@code spring.servlet.multipart} must stay at or above
 * {@code max-file-size}, or the container refuses the request before these
 * checks can explain why.
 */
@ConfigurationProperties(prefix = "residencia.storage")
public class StorageProperties {
  /** Which adapter holds the bytes. Only {@code local} exists so far. */
  private String type = "local";
  private final Local local = new Local();
  /** The largest single file. */
  private DataSize maxFileSize = DataSize.ofMegabytes(10);
  /** How many files one chamado may hold, across intake and every message. */
  private int maxFilesPerTicket = 20;
  /** How many bytes one chamado may hold, across intake and every message. */
  private DataSize maxTotalSizePerTicket = DataSize.ofMegabytes(50);
  /**
   * Content types accepted, as recognised from the bytes. Only types the
   * application knows how to recognise may be listed; anything else stops the
   * application at startup rather than being silently ignored.
   */
  private List<String> allowedTypes =
      List.of("image/jpeg", "image/png", "image/webp", "application/pdf");

  public String getType() {
    return type;
  }

  public void setType(String type) {
    this.type = type;
  }

  public Local getLocal() {
    return local;
  }

  public DataSize getMaxFileSize() {
    return maxFileSize;
  }

  public void setMaxFileSize(DataSize maxFileSize) {
    this.maxFileSize = maxFileSize;
  }

  public int getMaxFilesPerTicket() {
    return maxFilesPerTicket;
  }

  public void setMaxFilesPerTicket(int maxFilesPerTicket) {
    this.maxFilesPerTicket = maxFilesPerTicket;
  }

  public DataSize getMaxTotalSizePerTicket() {
    return maxTotalSizePerTicket;
  }

  public void setMaxTotalSizePerTicket(DataSize maxTotalSizePerTicket) {
    this.maxTotalSizePerTicket = maxTotalSizePerTicket;
  }

  public List<String> getAllowedTypes() {
    return allowedTypes;
  }

  public void setAllowedTypes(List<String> allowedTypes) {
    this.allowedTypes = allowedTypes;
  }

  public static class Local {
    /** Directory the local adapter writes under; created when missing. */
    private Path root = Path.of("data", "attachments");

    public Path getRoot() {
      return root;
    }

    public void setRoot(Path root) {
      this.root = root;
    }
  }
}
