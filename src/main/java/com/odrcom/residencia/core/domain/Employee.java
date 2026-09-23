package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.UUID;

import org.springframework.data.annotation.Id;
import org.springframework.data.annotation.Version;
import org.springframework.data.relational.core.mapping.Table;

import lombok.*;

/**
 * A staff member: mediator, gerente or administrador.
 *
 * <p>Employees hold no password, because they authenticate through Gov.br.
 * That federation only proves who someone is — any citizen can hold a Gov.br
 * account — so the row must be provisioned in advance and matched on the
 * verified {@code cpf} claim. Matching on email would let a self-asserted,
 * mutable value grant staff access.
 *
 * <p>{@code govSub} is the provider's subject identifier, bound on first login
 * so later logins do not depend on the CPF claim remaining present.
 */
@Getter
@Setter
@Table("employee")
public class Employee {
  @Id
  private UUID id;
  @Version
  private Long version;
  private String name;
  /** The verified identifier Gov.br logins are matched against. */
  private String cpf;
  /** Informational only; never a credential or a login match key. */
  private String email;
  /** Gov.br subject, bound on first successful login. */
  private String govSub;
  private UUID roleId;
  /** The sector this employee works in. */
  private UUID sectorId;
  private boolean enabled;
  private Instant createdAt;
  private Instant updatedAt;

  /** Whether a Gov.br identity has been bound to this row yet. */
  public boolean isLinked() {
    return govSub != null;
  }
}
