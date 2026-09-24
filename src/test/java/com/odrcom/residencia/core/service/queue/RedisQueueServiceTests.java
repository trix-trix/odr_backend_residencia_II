package com.odrcom.residencia.core.service.queue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.redis.core.ListOperations;
import org.springframework.data.redis.core.StringRedisTemplate;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule;
import com.odrcom.residencia.config.RedisProperties;
import com.odrcom.residencia.core.domain.queue.QueueMessage;

class RedisQueueServiceTests {

  private StringRedisTemplate stringRedisTemplate;
  private ListOperations<String, String> listOperations;
  private ObjectMapper objectMapper;
  private RedisProperties properties;
  private RedisQueueService queueService;

  record TestPayload(String email, String title, int count) {}

  @BeforeEach
  @SuppressWarnings("unchecked")
  void setUp() {
    stringRedisTemplate = mock(StringRedisTemplate.class);
    listOperations = mock(ListOperations.class);
    when(stringRedisTemplate.opsForList()).thenReturn(listOperations);

    objectMapper = new ObjectMapper().registerModule(new JavaTimeModule());
    properties = new RedisProperties();
    properties.getQueue().setPrefix("residencia:queue:");
    properties.getQueue().setDlqSuffix(":dlq");

    queueService = new RedisQueueService(stringRedisTemplate, objectMapper, properties);
  }

  @Test
  void resolvesQueueAndDlqKeysWithConfiguredPrefix() {
    assertThat(queueService.resolveKey("notifications"))
        .isEqualTo("residencia:queue:notifications");
    assertThat(queueService.resolveDlqKey("notifications"))
        .isEqualTo("residencia:queue:notifications:dlq");
  }

  @Test
  void enqueuePushesSerializedQueueMessageToRedisList() {
    TestPayload payload = new TestPayload("user@example.com", "Ticket #123", 5);
    QueueMessage<TestPayload> message = queueService.enqueue("notifications", payload);

    assertThat(message.getId()).isNotNull();
    assertThat(message.getQueueName()).isEqualTo("notifications");
    assertThat(message.getPayload()).isEqualTo(payload);
    assertThat(message.getCreatedAt()).isBeforeOrEqualTo(Instant.now());
    assertThat(message.getAttempts()).isZero();

    ArgumentCaptor<String> jsonCaptor = ArgumentCaptor.forClass(String.class);
    verify(listOperations).leftPush(eq("residencia:queue:notifications"), jsonCaptor.capture());
    assertThat(jsonCaptor.getValue()).contains("user@example.com").contains("Ticket #123");
  }

  @Test
  void dequeueDeserializesJsonMessageCorrectly() throws Exception {
    TestPayload payload = new TestPayload("support@odr.com", "Resolved", 1);
    QueueMessage<TestPayload> original = QueueMessage.of("notifications", payload);
    String json = objectMapper.writeValueAsString(original);

    when(listOperations.rightPop("residencia:queue:notifications")).thenReturn(json);

    QueueMessage<TestPayload> dequeued = queueService.dequeue("notifications", TestPayload.class);

    assertThat(dequeued).isNotNull();
    assertThat(dequeued.getId()).isEqualTo(original.getId());
    assertThat(dequeued.getPayload().email()).isEqualTo("support@odr.com");
    assertThat(dequeued.getPayload().title()).isEqualTo("Resolved");
  }

  @Test
  void dequeueReturnsNullWhenQueueIsEmpty() {
    when(listOperations.rightPop("residencia:queue:notifications")).thenReturn(null);

    QueueMessage<TestPayload> dequeued = queueService.dequeue("notifications", TestPayload.class);
    assertThat(dequeued).isNull();
  }

  @Test
  void dequeueBlockingUsesSpecifiedTimeout() throws Exception {
    TestPayload payload = new TestPayload("blocking@odr.com", "Call Updated", 2);
    QueueMessage<TestPayload> original = QueueMessage.of("notifications", payload);
    String json = objectMapper.writeValueAsString(original);

    when(listOperations.rightPop(eq("residencia:queue:notifications"), eq(Duration.ofSeconds(5))))
        .thenReturn(json);

    QueueMessage<TestPayload> dequeued = queueService.dequeueBlocking("notifications", TestPayload.class, Duration.ofSeconds(5));
    assertThat(dequeued).isNotNull();
    assertThat(dequeued.getPayload().email()).isEqualTo("blocking@odr.com");
  }

  @Test
  void sendToDeadLetterIncrementsAttemptAndPushesToDlq() {
    QueueMessage<TestPayload> message = QueueMessage.of("notifications", new TestPayload("fail@test.com", "Error", 0));
    queueService.sendToDeadLetter("notifications", message, "Connection refused");

    assertThat(message.getAttempts()).isEqualTo(1);
    assertThat(message.getLastError()).isEqualTo("Connection refused");

    ArgumentCaptor<String> jsonCaptor = ArgumentCaptor.forClass(String.class);
    verify(listOperations).leftPush(eq("residencia:queue:notifications:dlq"), jsonCaptor.capture());
    assertThat(jsonCaptor.getValue()).contains("Connection refused");
  }

  @Test
  void requeueFromDlqMovesMessageBackToActiveQueue() throws Exception {
    TestPayload payload = new TestPayload("retry@odr.com", "Retry Ticket", 1);
    QueueMessage<TestPayload> dlqMessage = QueueMessage.of("notifications", payload);
    dlqMessage.incrementAttempt("Temporary timeout");
    String dlqJson = objectMapper.writeValueAsString(dlqMessage);

    when(listOperations.rightPop("residencia:queue:notifications:dlq")).thenReturn(dlqJson);

    boolean requeued = queueService.requeueFromDlq("notifications", TestPayload.class);
    assertThat(requeued).isTrue();

    verify(listOperations).leftPush(eq("residencia:queue:notifications"), any(String.class));
  }

  @Test
  void sizeAndClearOperateOnProperKeys() {
    when(listOperations.size("residencia:queue:notifications")).thenReturn(42L);
    when(listOperations.size("residencia:queue:notifications:dlq")).thenReturn(3L);

    assertThat(queueService.size("notifications")).isEqualTo(42L);
    assertThat(queueService.dlqSize("notifications")).isEqualTo(3L);

    queueService.clear("notifications");
    verify(stringRedisTemplate).delete("residencia:queue:notifications");

    queueService.clearDlq("notifications");
    verify(stringRedisTemplate).delete("residencia:queue:notifications:dlq");
  }
}
