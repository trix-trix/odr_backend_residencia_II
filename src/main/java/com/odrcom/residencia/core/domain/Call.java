package com.odrcom.residencia.core.domain;

import java.util.UUID;
import lombok.*;

@Getter
@Setter
public class Call {
  private UUID id;
  private CallType type;
}
