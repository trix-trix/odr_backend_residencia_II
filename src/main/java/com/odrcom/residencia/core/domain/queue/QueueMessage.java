package com.odrcom.residencia.core.domain.queue;

import java.io.Serializable;
import java.time.Instant;
import java.util.UUID;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

/**
 * Standard envelope for messages enqueued into Redis.
 *
 * @param <T> payload type
 */
@Getter
@Setter
@Builder
@NoArgsConstructor
@AllArgsConstructor
public class QueueMessage<T> implements Serializable {

  @Builder.Default
  private UUID id = UUID.randomUUID();

  private String queueName;

  private T payload;

  @Builder.Default
  private Instant createdAt = Instant.now();

  @Builder.Default
  private int attempts = 0;

  private String lastError;

  public static <T> QueueMessage<T> of(String queueName, T payload) {
    return QueueMessage.<T>builder()
        .id(UUID.randomUUID())
        .queueName(queueName)
        .payload(payload)
        .createdAt(Instant.now())
        .attempts(0)
        .build();
  }

  public QueueMessage<T> incrementAttempt(String error) {
    this.attempts++;
    this.lastError = error;
    return this;
  }
}
