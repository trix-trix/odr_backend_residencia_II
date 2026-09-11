package com.odrcom.residencia.core.domain;

import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Sector {
  public UUID id;
  public String name;
  public Integer hierarchy;
  public Company company;
  public String created_at;
  public String updated_at;
}
