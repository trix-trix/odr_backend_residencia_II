package com.odrcom.residencia.config;

import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * Configuration properties for Redis cache, queues, and pub/sub topics.
 */
@ConfigurationProperties(prefix = "residencia.redis")
public class RedisProperties {
  private CacheProperties cache = new CacheProperties();
  private QueueProperties queue = new QueueProperties();
  private TopicProperties topic = new TopicProperties();

  public CacheProperties getCache() {
    return cache;
  }

  public void setCache(CacheProperties cache) {
    this.cache = cache;
  }

  public QueueProperties getQueue() {
    return queue;
  }

  public void setQueue(QueueProperties queue) {
    this.queue = queue;
  }

  public TopicProperties getTopic() {
    return topic;
  }

  public void setTopic(TopicProperties topic) {
    this.topic = topic;
  }

  public static class CacheProperties {
    private String prefix = "residencia:cache:";
    private Duration defaultTtl = Duration.ofMinutes(30);
    private Map<String, Duration> ttls = new HashMap<>();

    public String getPrefix() {
      return prefix;
    }

    public void setPrefix(String prefix) {
      this.prefix = prefix;
    }

    public Duration getDefaultTtl() {
      return defaultTtl;
    }

    public void setDefaultTtl(Duration defaultTtl) {
      this.defaultTtl = defaultTtl;
    }

    public Map<String, Duration> getTtls() {
      return ttls;
    }

    public void setTtls(Map<String, Duration> ttls) {
      this.ttls = ttls;
    }
  }

  public static class QueueProperties {
    private String prefix = "residencia:queue:";
    private String dlqSuffix = ":dlq";
    private int maxAttempts = 3;

    public String getPrefix() {
      return prefix;
    }

    public void setPrefix(String prefix) {
      this.prefix = prefix;
    }

    public String getDlqSuffix() {
      return dlqSuffix;
    }

    public void setDlqSuffix(String dlqSuffix) {
      this.dlqSuffix = dlqSuffix;
    }

    public int getMaxAttempts() {
      return maxAttempts;
    }

    public void setMaxAttempts(int maxAttempts) {
      this.maxAttempts = maxAttempts;
    }
  }

  public static class TopicProperties {
    private String prefix = "residencia:topic:";

    public String getPrefix() {
      return prefix;
    }

    public void setPrefix(String prefix) {
      this.prefix = prefix;
    }
  }
}
