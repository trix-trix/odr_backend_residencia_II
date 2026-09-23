package com.odrcom.residencia.core.service;

import java.time.Instant;
import java.util.Optional;

import org.springframework.stereotype.Service;

import com.odrcom.residencia.core.domain.Employee;
import com.odrcom.residencia.core.port.EmployeeRepository;

/**
 * Resolves a federated Gov.br login onto a provisioned employee.
 *
 * <p>Gov.br proves who someone is; it grants nothing. Any citizen can hold an
 * account there, so a login only succeeds when an employee row already exists
 * for the verified CPF. Nothing here creates an employee.
 */
@Service
public class EmployeeAccessService {
  private final EmployeeRepository employees;

  public EmployeeAccessService(EmployeeRepository employees) {
    this.employees = employees;
  }

  /**
   * Finds the employee a Gov.br login belongs to, binding the subject on first
   * use so later logins no longer depend on the CPF claim being present.
   *
   * <p>Returns empty when no row is provisioned for the CPF, which is the
   * normal case for a citizen who is not staff.
   */
  public Optional<Employee> resolveGovLogin(String cpf, String govSub) {
    String normalizedCpf = normalizeCpf(cpf);
    Optional<Employee> bound = govSub == null ? Optional.empty() : employees.findByGovSub(govSub);
    Optional<Employee> employee = bound.or(() -> normalizedCpf == null
        ? Optional.empty()
        : employees.findByCpf(normalizedCpf));

    return employee.filter(Employee::isEnabled).map(found -> {
      if (govSub != null && !govSub.equals(found.getGovSub())) {
        found.setGovSub(govSub);
        found.setUpdatedAt(Instant.now());
        return employees.save(found);
      }
      return found;
    });
  }

  /** Reduces a CPF to its digits, so formatting differences never block a match. */
  public static String normalizeCpf(String cpf) {
    if (cpf == null) {
      return null;
    }
    String digits = cpf.replaceAll("\\D", "");
    return digits.length() == 11 ? digits : null;
  }
}
