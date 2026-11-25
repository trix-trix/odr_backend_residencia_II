/** One outbound e-mail. Plain text only for now; the worker builds these from notifications. */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
}

/**
 * Sends mail. Injected into the app like Storage and the Gov.br client, so a test passes a fake and
 * no real transport is needed. A throw tells the dispatch worker to retry (and eventually dead-letter).
 */
export interface Mailer {
  send(message: MailMessage): Promise<void>;
  close?(): Promise<void> | void;
}
