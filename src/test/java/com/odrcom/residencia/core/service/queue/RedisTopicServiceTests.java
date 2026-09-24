package com.odrcom.residencia.core.service.queue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.redis.connection.MessageListener;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.data.redis.listener.ChannelTopic;
import org.springframework.data.redis.listener.RedisMessageListenerContainer;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.odrcom.residencia.config.RedisProperties;

class RedisTopicServiceTests {

  private StringRedisTemplate redisTemplate;
  private RedisMessageListenerContainer listenerContainer;
  private ObjectMapper objectMapper;
  private RedisProperties properties;
  private RedisTopicService topicService;

  record ChatNotification(String conversationId, String sender, String text) {}

  @BeforeEach
  void setUp() {
    redisTemplate = mock(StringRedisTemplate.class);
    listenerContainer = mock(RedisMessageListenerContainer.class);
    objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());
    properties = new RedisProperties();
    properties.getTopic().setPrefix("residencia:topic:");

    topicService = new RedisTopicService(redisTemplate, listenerContainer, objectMapper, properties);
  }

  @Test
  void resolvesChannelWithConfiguredPrefix() {
    assertThat(topicService.resolveChannel("chat:session-123"))
        .isEqualTo("residencia:topic:chat:session-123");
  }

  @Test
  void publishSerializesPayloadAndSendsToChannel() {
    ChatNotification notification = new ChatNotification("sess-1", "Mediator Ana", "Acordo homologado");
    topicService.publish("chat:session-1", notification);

    ArgumentCaptor<String> jsonCaptor = ArgumentCaptor.forClass(String.class);
    verify(redisTemplate).convertAndSend(eq("residencia:topic:chat:session-1"), jsonCaptor.capture());
    assertThat(jsonCaptor.getValue()).contains("Mediator Ana").contains("Acordo homologado");
  }

  @Test
  void subscribeRegistersListenerWithChannelTopic() {
    MessageListener listener = mock(MessageListener.class);
    topicService.subscribe("chat:events", listener);

    ArgumentCaptor<ChannelTopic> topicCaptor = ArgumentCaptor.forClass(ChannelTopic.class);
    verify(listenerContainer).addMessageListener(eq(listener), topicCaptor.capture());
    assertThat(topicCaptor.getValue().getTopic()).isEqualTo("residencia:topic:chat:events");
  }

  @Test
  void unsubscribeRemovesListener() {
    MessageListener listener = mock(MessageListener.class);
    topicService.unsubscribe(listener);

    verify(listenerContainer).removeMessageListener(listener);
  }
}
