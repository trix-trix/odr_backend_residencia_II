package com.odrcom.residencia.core.port;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;

public interface RoleRepository extends CrudRepository<Role, UUID> {
  /** Finds a seeded role by its stable code. Custom roles have none. */
  Optional<Role> findByCode(RoleCode code);
}
