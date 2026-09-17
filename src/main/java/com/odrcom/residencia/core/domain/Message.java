package com.odrcom.residencia.core.domain;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Message {
  private UUID id;
  private String content;
  private List<String> attachments;
  private Instant timestamp;
}
