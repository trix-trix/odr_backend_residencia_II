package com.odrcom.residencia.core.service.queue;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.odrcom.residencia.config.RedisProperties;
import com.odrcom.residencia.core.domain.queue.QueueMessage;

class QueueDispatcherTests {

  private RedisQueueService queueService;
  private RedisProperties properties;
  private QueueDispatcher dispatcher;

  record EmailTask(String recipient, String body) {}

  @BeforeEach
  void setUp() {
    queueService = mock(RedisQueueService.class);
    properties = new RedisProperties();
    properties.getQueue().setMaxAttempts(3);
    dispatcher = new QueueDispatcher(queueService, properties);
  }

  @Test
  void returnsFalseWhenQueueIsEmpty() {
    @SuppressWarnings("unchecked")
    QueueWorker<EmailTask> worker = mock(QueueWorker.class);
    when(worker.getQueueName()).thenReturn("emails");
    when(worker.getPayloadType()).thenReturn(EmailTask.class);

    when(queueService.dequeue("emails", EmailTask.class)).thenReturn(null);

    boolean processed = dispatcher.processNext(worker);
    assertThat(processed).isFalse();
  }

  @Test
  void processesMessageSuccessfully() throws Exception {
    @SuppressWarnings("unchecked")
    QueueWorker<EmailTask> worker = mock(QueueWorker.class);
    when(worker.getQueueName()).thenReturn("emails");
    when(worker.getPayloadType()).thenReturn(EmailTask.class);

    QueueMessage<EmailTask> message = QueueMessage.of("emails", new EmailTask("a@b.com", "Hello"));
    when(queueService.dequeue("emails", EmailTask.class)).thenReturn(message);

    boolean processed = dispatcher.processNext(worker);

    assertThat(processed).isTrue();
    verify(worker).process(message);
  }

  @Test
  void retriesMessageWhenWorkerThrowsAndAttemptsBelowMax() throws Exception {
    @SuppressWarnings("unchecked")
    QueueWorker<EmailTask> worker = mock(QueueWorker.class);
    when(worker.getQueueName()).thenReturn("emails");
    when(worker.getPayloadType()).thenReturn(EmailTask.class);

    QueueMessage<EmailTask> message = QueueMessage.of("emails", new EmailTask("fail@test.com", "Test"));
    message.setAttempts(0);
    when(queueService.dequeue("emails", EmailTask.class)).thenReturn(message);

    doThrow(new RuntimeException("SMTP timeout")).when(worker).process(message);

    boolean processed = dispatcher.processNext(worker);

    assertThat(processed).isTrue();
    assertThat(message.getAttempts()).isEqualTo(1);
    assertThat(message.getLastError()).isEqualTo("SMTP timeout");
    verify(queueService).enqueue(message);
  }

  @Test
  void routesToDeadLetterQueueWhenWorkerThrowsAndAttemptsExceedMax() throws Exception {
    @SuppressWarnings("unchecked")
    QueueWorker<EmailTask> worker = mock(QueueWorker.class);
    when(worker.getQueueName()).thenReturn("emails");
    when(worker.getPayloadType()).thenReturn(EmailTask.class);

    QueueMessage<EmailTask> message = QueueMessage.of("emails", new EmailTask("dlq@test.com", "Test"));
    message.setAttempts(2); // with 1 more it reaches maxAttempts (3)
    when(queueService.dequeue("emails", EmailTask.class)).thenReturn(message);

    doThrow(new RuntimeException("Fatal invalid address")).when(worker).process(message);

    boolean processed = dispatcher.processNext(worker);

    assertThat(processed).isTrue();
    verify(queueService).sendToDeadLetter("emails", message, "Fatal invalid address");
  }
}
