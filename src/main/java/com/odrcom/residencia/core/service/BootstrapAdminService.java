package com.odrcom.residencia.core.service;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.domain.Role;
import com.odrcom.residencia.core.domain.RoleCode;
import com.odrcom.residencia.core.port.EmployeeRepository;
import com.odrcom.residencia.core.port.RoleRepository;

/**
 * Provisions the first administrator.
 *
 * <p>Staff sign in through Gov.br and their row must already exist, so without
 * this nobody could ever create the first one. The CPF comes from external
 * configuration rather than a migration, so no deployment ships with a
 * predictable administrator.
 *
 * <p>This only ever creates; it never raises an existing employee's role, so
 * setting the property cannot be used to escalate someone already provisioned.
 */
@Service
public class BootstrapAdminService {
  private static final Logger log = LoggerFactory.getLogger(BootstrapAdminService.class);

  private final EmployeeRepository employees;
  private final RoleRepository roles;

  public BootstrapAdminService(EmployeeRepository employees, RoleRepository roles) {
    this.employees = employees;
    this.roles = roles;
  }

  /** Creates the administrator if that CPF has no employee row yet. */
  public Optional<Employee> provision(String cpf, String name) {
    String normalizedCpf = EmployeeAccessService.normalizeCpf(cpf);
    if (normalizedCpf == null) {
      throw new IllegalArgumentException("Bootstrap administrator CPF must be 11 digits");
    }
    if (employees.findByCpf(normalizedCpf).isPresent()) {
      return Optional.empty();
    }
    Role admin = roles.findByCode(RoleCode.ADMIN)
        .orElseThrow(() -> new IllegalStateException(
            "Seeded ADMIN role is missing; check the role seed migration"));

    Instant now = Instant.now();
    Employee employee = new Employee();
    employee.setId(UUID.randomUUID());
    employee.setName(name == null || name.isBlank() ? "Administrador" : name.strip());
    employee.setCpf(normalizedCpf);
    employee.setRoleId(admin.getId());
    employee.setEnabled(true);
    employee.setCreatedAt(now);
    employee.setUpdatedAt(now);
    Employee saved = employees.save(employee);
    log.info("Provisioned bootstrap administrator {}; sign in through Gov.br with that CPF",
        saved.getId());
    return Optional.of(saved);
  }
}
