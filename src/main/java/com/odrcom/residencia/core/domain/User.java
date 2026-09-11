package com.odrcom.residencia.core.domain;

import java.util.UUID;

import lombok.*;

@Getter
@Setter
public class User {
  public UUID id;
  public String name;
  public Company company;
  public String created_at;
  public String updated_at;
}
