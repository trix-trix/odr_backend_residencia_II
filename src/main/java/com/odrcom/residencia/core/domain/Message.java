package com.odrcom.residencia.core.domain;

import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Message {
  public UUID id;
  public String content;
  public String[] attachments;
  public String timestamp;
}
