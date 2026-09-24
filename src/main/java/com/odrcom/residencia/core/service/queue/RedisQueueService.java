package com.odrcom.residencia.core.service.queue;

import java.time.Duration;

import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.stereotype.Service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JavaType;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.odrcom.residencia.config.RedisProperties;
import com.odrcom.residencia.core.domain.queue.QueueMessage;

import lombok.extern.slf4j.Slf4j;

/**
 * Service for managing point-to-point Redis queues, message polling, and Dead-Letter Queues (DLQ).
 */
@Slf4j
@Service
public class RedisQueueService {

  private final StringRedisTemplate redisTemplate;
  private final ObjectMapper objectMapper;
  private final RedisProperties properties;

  public RedisQueueService(StringRedisTemplate redisTemplate,
      ObjectMapper objectMapper,
      RedisProperties properties) {
    this.redisTemplate = redisTemplate;
    this.objectMapper = objectMapper;
    this.properties = properties;
  }

  /**
   * Resolves the full Redis key for the specified queue name.
   */
  public String resolveKey(String queueName) {
    return properties.getQueue().getPrefix() + queueName;
  }

  /**
   * Resolves the full Redis key for the Dead-Letter Queue of the specified queue name.
   */
  public String resolveDlqKey(String queueName) {
    return resolveKey(queueName) + properties.getQueue().getDlqSuffix();
  }

  /**
   * Enqueues a payload wrapped in a new {@link QueueMessage}.
   */
  public <T> QueueMessage<T> enqueue(String queueName, T payload) {
    QueueMessage<T> message = QueueMessage.of(queueName, payload);
    enqueue(message);
    return message;
  }

  /**
   * Enqueues an existing {@link QueueMessage}.
   */
  public <T> void enqueue(QueueMessage<T> message) {
    String key = resolveKey(message.getQueueName());
    try {
      String json = objectMapper.writeValueAsString(message);
      redisTemplate.opsForList().leftPush(key, json);
      log.debug("Enqueued message {} into {}", message.getId(), key);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException("Failed to serialize queue message " + message.getId(), e);
    }
  }

  /**
   * Non-blocking poll for the next message from the queue.
   *
   * @return deserialized message or null if queue is empty
   */
  public <T> QueueMessage<T> dequeue(String queueName, Class<T> payloadType) {
    String key = resolveKey(queueName);
    String json = redisTemplate.opsForList().rightPop(key);
    return deserialize(json, payloadType);
  }

  /**
   * Blocking poll for the next message from the queue with a timeout.
   *
   * @return deserialized message or null if timeout elapsed
   */
  public <T> QueueMessage<T> dequeueBlocking(String queueName, Class<T> payloadType, Duration timeout) {
    String key = resolveKey(queueName);
    String json = redisTemplate.opsForList().rightPop(key, timeout);
    return deserialize(json, payloadType);
  }

  /**
   * Routes a message to the Dead-Letter Queue (DLQ) after failure.
   */
  public <T> void sendToDeadLetter(String queueName, QueueMessage<T> message, String errorReason) {
    message.incrementAttempt(errorReason);
    String dlqKey = resolveDlqKey(queueName);
    try {
      String json = objectMapper.writeValueAsString(message);
      redisTemplate.opsForList().leftPush(dlqKey, json);
      log.warn("Sent message {} to DLQ {} due to: {}", message.getId(), dlqKey, errorReason);
    } catch (JsonProcessingException e) {
      log.error("Failed to serialize message {} for DLQ {}", message.getId(), dlqKey, e);
    }
  }

  /**
   * Dequeues a message from the Dead-Letter Queue.
   */
  public <T> QueueMessage<T> dequeueDlq(String queueName, Class<T> payloadType) {
    String dlqKey = resolveDlqKey(queueName);
    String json = redisTemplate.opsForList().rightPop(dlqKey);
    return deserialize(json, payloadType);
  }

  /**
   * Moves a message from DLQ back to the active queue for reprocessing.
   *
   * @return true if a message was requeued, false if DLQ was empty
   */
  public <T> boolean requeueFromDlq(String queueName, Class<T> payloadType) {
    QueueMessage<T> message = dequeueDlq(queueName, payloadType);
    if (message == null) {
      return false;
    }
    enqueue(message);
    return true;
  }

  /**
   * Returns the number of items in the queue.
   */
  public long size(String queueName) {
    Long size = redisTemplate.opsForList().size(resolveKey(queueName));
    return size != null ? size : 0L;
  }

  /**
   * Returns the number of items in the DLQ.
   */
  public long dlqSize(String queueName) {
    Long size = redisTemplate.opsForList().size(resolveDlqKey(queueName));
    return size != null ? size : 0L;
  }

  /**
   * Clears all items in the active queue.
   */
  public void clear(String queueName) {
    redisTemplate.delete(resolveKey(queueName));
  }

  /**
   * Clears all items in the Dead-Letter Queue.
   */
  public void clearDlq(String queueName) {
    redisTemplate.delete(resolveDlqKey(queueName));
  }

  private <T> QueueMessage<T> deserialize(String json, Class<T> payloadType) {
    if (json == null || json.isBlank()) {
      return null;
    }
    try {
      JavaType type = objectMapper.getTypeFactory().constructParametricType(QueueMessage.class, payloadType);
      return objectMapper.readValue(json, type);
    } catch (JsonProcessingException e) {
      log.error("Failed to deserialize queue message: {}", json, e);
      return null;
    }
  }
}
