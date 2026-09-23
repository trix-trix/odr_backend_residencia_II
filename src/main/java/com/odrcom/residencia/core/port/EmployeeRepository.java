package com.odrcom.residencia.core.port;

import java.util.Optional;
import java.util.UUID;

import org.springframework.data.repository.CrudRepository;

import com.odrcom.residencia.core.domain.Employee;

public interface EmployeeRepository extends CrudRepository<Employee, UUID> {
  /** The Gov.br login match key. */
  Optional<Employee> findByCpf(String cpf);

  Optional<Employee> findByGovSub(String govSub);
}
