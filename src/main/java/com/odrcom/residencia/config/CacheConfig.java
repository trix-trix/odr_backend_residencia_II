package com.odrcom.residencia.config;

import java.util.HashMap;
import java.util.Map;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.RedisSerializationContext;
import org.springframework.data.redis.serializer.RedisSerializer;

/**
 * Spring Cache configuration using Redis with JSON serialization, custom TTLs,
 * and key prefix isolation.
 */
@Configuration
@EnableCaching
@EnableConfigurationProperties(RedisProperties.class)
public class CacheConfig {

  @Bean
  public RedisCacheManager cacheManager(RedisConnectionFactory connectionFactory,
      RedisProperties properties) {
    RedisSerializer<Object> jsonSerializer = RedisSerializer.json();
    RedisSerializer<String> stringSerializer = RedisSerializer.string();

    RedisCacheConfiguration defaultConfig = RedisCacheConfiguration.defaultCacheConfig()
        .prefixCacheNameWith(properties.getCache().getPrefix())
        .entryTtl(properties.getCache().getDefaultTtl())
        .disableCachingNullValues()
        .serializeKeysWith(RedisSerializationContext.SerializationPair.fromSerializer(stringSerializer))
        .serializeValuesWith(RedisSerializationContext.SerializationPair.fromSerializer(jsonSerializer));

    Map<String, RedisCacheConfiguration> initialCacheConfigurations = new HashMap<>();
    properties.getCache().getTtls().forEach((cacheName, ttl) ->
        initialCacheConfigurations.put(cacheName, defaultConfig.entryTtl(ttl))
    );

    return RedisCacheManager.builder(connectionFactory)
        .cacheDefaults(defaultConfig)
        .withInitialCacheConfigurations(initialCacheConfigurations)
        .build();
  }
}
