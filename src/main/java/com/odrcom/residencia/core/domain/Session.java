package com.odrcom.residencia.core.domain;

import java.util.UUID;

import lombok.*;

@Getter
@Setter
@AllArgsConstructor
public class Session {
  public UUID id;
  public Message[] messages;

  public String[] collaborator;
  public UUID client_id;
  public UUID call_id;
}
