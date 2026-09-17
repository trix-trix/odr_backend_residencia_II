package com.odrcom.residencia.core.port;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.User;

public interface UserRepository extends CrudRepository<User, UUID> {
  Optional<User> findByEmail(String email);
}
