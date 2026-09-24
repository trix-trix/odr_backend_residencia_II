package com.odrcom.residencia.core.service.queue;

import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;
import org.springframework.stereotype.Service;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.odrcom.residencia.config.RedisProperties;

import lombok.extern.slf4j.Slf4j;

/**
 * Service for publishing events and subscribing to Redis Pub/Sub topics.
 * Suitable for real-time messaging, WebSocket signaling, and cluster-wide notifications.
 */
@Slf4j
@Service
public class RedisTopicService {

  private final StringRedisTemplate redisTemplate;
  private final RedisMessageListenerContainer listenerContainer;
  private final ObjectMapper objectMapper;
  private final RedisProperties properties;

  public RedisTopicService(StringRedisTemplate redisTemplate,
      RedisMessageListenerContainer listenerContainer,
      ObjectMapper objectMapper,
      RedisProperties properties) {
    this.redisTemplate = redisTemplate;
    this.listenerContainer = listenerContainer;
    this.objectMapper = objectMapper;
    this.properties = properties;
  }

  /**
   * Resolves the full Redis channel name for the specified topic.
   */
  public String resolveChannel(String topicName) {
    return properties.getTopic().getPrefix() + topicName;
  }

  /**
   * Publishes an event object to the specified topic as JSON.
   */
  public void publish(String topicName, Object payload) {
    String channel = resolveChannel(topicName);
    try {
      String json = objectMapper.writeValueAsString(payload);
      redisTemplate.convertAndSend(channel, json);
      log.debug("Published event to Redis topic {}", channel);
    } catch (JsonProcessingException e) {
      throw new IllegalArgumentException("Failed to serialize topic message for channel " + channel, e);
    }
  }

  /**
   * Subscribes a listener to a specific topic channel.
   */
  public void subscribe(String topicName, MessageListener listener) {
    String channel = resolveChannel(topicName);
    listenerContainer.addMessageListener(listener, new ChannelTopic(channel));
    log.debug("Subscribed listener to Redis channel {}", channel);
  }

  /**
   * Removes a listener from all topic subscriptions.
   */
  public void unsubscribe(MessageListener listener) {
    listenerContainer.removeMessageListener(listener);
    log.debug("Unsubscribed listener from Redis channels");
  }
}
