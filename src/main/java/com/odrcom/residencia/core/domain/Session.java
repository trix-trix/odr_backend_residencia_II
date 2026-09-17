package com.odrcom.residencia.core.domain;

import java.util.List;
import java.util.UUID;

import lombok.*;

@Getter
@Setter
@AllArgsConstructor
public class Session {
  private UUID id;
  private List<Message> messages;

  private List<String> collaborator;
  private UUID clientId;
  private UUID callId;
}
