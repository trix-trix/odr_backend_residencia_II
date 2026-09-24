package com.odrcom.residencia.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;

import java.time.Duration;

import org.junit.jupiter.api.Test;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.core.RedisTemplate;

class RedisConfigurationTests {

  @Test
  void redisPropertiesExposeConfiguredDefaults() {
    RedisProperties properties = new RedisProperties();

    assertThat(properties.getCache().getPrefix()).isEqualTo("residencia:cache:");
    assertThat(properties.getCache().getDefaultTtl()).isEqualTo(Duration.ofMinutes(30));

    assertThat(properties.getQueue().getPrefix()).isEqualTo("residencia:queue:");
    assertThat(properties.getQueue().getDlqSuffix()).isEqualTo(":dlq");
    assertThat(properties.getQueue().getMaxAttempts()).isEqualTo(3);

    assertThat(properties.getTopic().getPrefix()).isEqualTo("residencia:topic:");
  }

  @Test
  void cacheConfigBuildsManagerWithPrefixAndCustomTtls() {
    RedisConnectionFactory connectionFactory = mock(RedisConnectionFactory.class);
    RedisProperties properties = new RedisProperties();
    properties.getCache().setDefaultTtl(Duration.ofMinutes(45));
    properties.getCache().getTtls().put("roles", Duration.ofHours(2));
    properties.getCache().getTtls().put("sectors", Duration.ofHours(1));

    CacheConfig cacheConfig = new CacheConfig();
    RedisCacheManager manager = cacheConfig.cacheManager(connectionFactory, properties);
    manager.afterPropertiesSet();

    assertThat(manager).isNotNull();
    assertThat(manager.getCacheConfigurations()).containsKey("roles");
    assertThat(manager.getCacheConfigurations()).containsKey("sectors");
    assertThat(manager.getCacheConfigurations().get("roles").getTtlFunction().getTimeToLive("roles", null))
        .isEqualTo(Duration.ofHours(2));
    assertThat(manager.getCacheConfigurations().get("sectors").getTtlFunction().getTimeToLive("sectors", null))
        .isEqualTo(Duration.ofHours(1));
  }

  @Test
  void redisConfigConfiguresRedisTemplateSerializers() {
    RedisConnectionFactory connectionFactory = mock(RedisConnectionFactory.class);

    RedisConfig redisConfig = new RedisConfig();
    RedisTemplate<String, Object> template = redisConfig.redisTemplate(connectionFactory);

    assertThat(template).isNotNull();
    assertThat(template.getKeySerializer()).isNotNull();
    assertThat(template.getValueSerializer()).isNotNull();
    assertThat(template.getHashKeySerializer()).isNotNull();
    assertThat(template.getHashValueSerializer()).isNotNull();
  }
}
