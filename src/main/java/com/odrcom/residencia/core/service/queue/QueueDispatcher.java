package com.odrcom.residencia.core.service.queue;

import org.springframework.stereotype.Component;

import com.odrcom.residencia.config.RedisProperties;
import com.odrcom.residencia.core.domain.queue.QueueMessage;

import lombok.extern.slf4j.Slf4j;

/**
 * Executes queue message processing for workers, handling retries and DLQ routing.
 */
@Slf4j
@Component
public class QueueDispatcher {

  private final RedisQueueService queueService;
  private final RedisProperties properties;

  public QueueDispatcher(RedisQueueService queueService, RedisProperties properties) {
    this.queueService = queueService;
    this.properties = properties;
  }

  /**
   * Polls and processes a single message for the given worker.
   *
   * @return true if a message was dequeued and processed, false if queue was empty
   */
  public <T> boolean processNext(QueueWorker<T> worker) {
    String queueName = worker.getQueueName();
    QueueMessage<T> message = queueService.dequeue(queueName, worker.getPayloadType());
    if (message == null) {
      return false;
    }

    try {
      worker.process(message);
      log.debug("Successfully processed message {} from queue {}", message.getId(), queueName);
    } catch (Exception e) {
      log.warn("Error processing message {} from queue {}: {}", message.getId(), queueName, e.getMessage());
      int maxAttempts = properties.getQueue().getMaxAttempts();
      if (message.getAttempts() + 1 >= maxAttempts) {
        queueService.sendToDeadLetter(queueName, message, e.getMessage());
      } else {
        message.incrementAttempt(e.getMessage());
        queueService.enqueue(message);
      }
    }
    return true;
  }
}
