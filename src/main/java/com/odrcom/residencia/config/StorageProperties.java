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
  /** Which adapter holds the bytes: {@code local} or {@code s3}. */
  private String type = "local";
  private final Local local = new Local();
  private final S3 s3 = new S3();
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

  public S3 getS3() {
    return s3;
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

  /**
   * An S3 bucket, or an S3-compatible store such as MinIO.
   *
   * <p>Leave the keys blank to use the SDK's default credential chain —
   * environment, profile, or an instance or container role — which is what a
   * production deployment on AWS should do. Set them for MinIO.
   */
  public static class S3 {
    /** Required. One bucket per installation; it must already exist. */
    private String bucket;
    private String region = "us-east-1";
    /** Blank for AWS itself; the store's URL for MinIO or another provider. */
    private String endpoint;
    /** MinIO and most self-hosted stores need path-style addressing. */
    private boolean pathStyleAccess;
    private String accessKey;
    private String secretKey;

    public String getBucket() {
      return bucket;
    }

    public void setBucket(String bucket) {
      this.bucket = bucket;
    }

    public String getRegion() {
      return region;
    }

    public void setRegion(String region) {
      this.region = region;
    }

    public String getEndpoint() {
      return endpoint;
    }

    public void setEndpoint(String endpoint) {
      this.endpoint = endpoint;
    }

    public boolean isPathStyleAccess() {
      return pathStyleAccess;
    }

    public void setPathStyleAccess(boolean pathStyleAccess) {
      this.pathStyleAccess = pathStyleAccess;
    }

    public String getAccessKey() {
      return accessKey;
    }

    public void setAccessKey(String accessKey) {
      this.accessKey = accessKey;
    }

    public String getSecretKey() {
      return secretKey;
    }

    public void setSecretKey(String secretKey) {
      this.secretKey = secretKey;
    }
  }
}
