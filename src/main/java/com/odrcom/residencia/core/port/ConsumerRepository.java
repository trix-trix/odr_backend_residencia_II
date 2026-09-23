package com.odrcom.residencia.core.port;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Consumer;

public interface ConsumerRepository extends CrudRepository<Consumer, UUID> {
  Optional<Consumer> findByEmail(String email);

  /** Looks an anonymous consumer up by the clear half of their access key. */
  Optional<Consumer> findByKeySelector(String keySelector);
}
