package com.odrcom.residencia.core.service.queue;

import com.odrcom.residencia.core.domain.queue.QueueMessage;

/**
 * Interface representing a worker that consumes and processes messages from a designated queue.
 *
 * @param <T> payload type
 */
public interface QueueWorker<T> {

  /**
   * Name of the queue this worker listens to.
   */
  String getQueueName();

  /**
   * Target payload class for deserialization.
   */
  Class<T> getPayloadType();

  /**
   * Processes a single message dequeued from the queue.
   *
   * @param message envelope containing the payload
   * @throws Exception if processing fails and retry or DLQ routing is needed
   */
  void process(QueueMessage<T> message) throws Exception;
}
