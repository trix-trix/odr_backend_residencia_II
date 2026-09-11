package com.odrcom.residencia.core.domain;

import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Company {
  public UUID id;
  public String name;
  public CompanyStatus status;
  public String created_at;
  public String updated_at;
}
