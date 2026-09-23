package com.odrcom.residencia.core.domain;

/**
 * What a {@link Conversation} is for.
 *
 * <p>A ticket's ordinary thread and its mediation are kept apart because
 * mediation is a distinct phase with its own participants and its own outcome.
 * Folding both into one thread would make "everything said during mediation" a
 * date range rather than a set of rows, which is the wrong shape to hang
 * access rules on later.
 */
public enum ConversationType {
  /** The thread between consumer and assignee. "Conversas" / "Chat". */
  ATTENDANCE,

  /** The mediation thread. "Troca de mensagens" under a mediator. */
  MEDIATION
}
