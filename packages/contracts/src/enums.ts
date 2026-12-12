import { z } from 'zod';

/**
 * A discrete capability. Clients branch on these names; the bit each one is
 * stored as is a database contract the API keeps to itself, so no client ever
 * depends on a position.
 *
 * Declaration order is the order permissions are listed in responses.
 */
export const Permission = z.enum([
  // Consumer case participation.
  'TICKET_SUBMIT',
  'TICKET_VIEW_OWN',
  'TICKET_REPLY',
  'SURVEY_RESPOND',
  // Staff case handling.
  'TICKET_VIEW_ASSIGNED',
  'TICKET_VIEW_ALL',
  'TICKET_RESPOND',
  'TICKET_ASSIGN',
  'TICKET_PRIORITIZE',
  'TICKET_CLOSE',
  // Mediation and resolution.
  'MEDIATION_CONDUCT',
  'MEDIATION_FORMALIZE',
  // Staff administration.
  'STAFF_VIEW',
  'STAFF_MANAGE',
  'STAFF_PERMISSIONS',
  // Installation configuration.
  'SECTOR_MANAGE',
  'CATEGORY_MANAGE',
  'INSTALLATION_CONFIGURE',
  // Reporting.
  'REPORT_VIEW',
  'REPORT_EXPORT',
  // Compliance.
  'DENUNCIATION_VIEW',
  // Staff climate survey: run cycles and read their aggregated results.
  'CLIMATE_SURVEY_MANAGE',
]);
export type Permission = z.infer<typeof Permission>;

/**
 * The breadth of records a permission reaches, narrowest first. A permission
 * names the verb and the scope bounds the object, so neither alone decides.
 */
export const AccessScope = z.enum(['SELF', 'SECTOR', 'FILIAL', 'INSTALLATION']);
export type AccessScope = z.infer<typeof AccessScope>;

/**
 * The stable key of a seeded staff role. Roles an installation defines have no
 * code, so clients branch on permissions, never on this.
 */
export const RoleCode = z.enum(['MEDIATOR', 'MANAGER', 'ADMIN']);
export type RoleCode = z.infer<typeof RoleCode>;

/** Which aggregate an authenticated caller comes from. */
export const AccountKind = z.enum(['CONSUMER', 'EMPLOYEE']);
export type AccountKind = z.infer<typeof AccountKind>;

/**
 * How staff can sign in on this installation, reported by the session endpoint so a client
 * offers the right control. `SIMULATED` is a development stand-in for Gov.br, never available
 * in production; `NONE` means staff cannot sign in at all.
 */
export const StaffSignIn = z.enum(['GOVBR', 'SIMULATED', 'NONE']);
export type StaffSignIn = z.infer<typeof StaffSignIn>;

/** Who did something: a consumer, an employee, or the installation itself. */
export const ActorKind = z.enum(['CONSUMER', 'EMPLOYEE', 'SYSTEM']);
export type ActorKind = z.infer<typeof ActorKind>;

/** Reclamação or denúncia: one chamado aggregate, two kinds. */
export const TicketType = z.enum(['RECLAMACAO', 'DENUNCIA']);
export type TicketType = z.infer<typeof TicketType>;

/**
 * The states the user flows draw. The API allows only the transitions its staff
 * actions define (see `modules/tickets/actions.ts`); clients should not infer
 * an action from a state alone.
 */
export const TicketStatus = z.enum([
  'SUBMITTED',
  'ROUTED',
  'IN_SERVICE',
  'IN_NEGOTIATION',
  'IN_MEDIATION',
  'RESOLVED',
  'CLOSED',
]);
export type TicketStatus = z.infer<typeof TicketStatus>;

export const TicketPriority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export type TicketPriority = z.infer<typeof TicketPriority>;

/** Computed first-response SLA indicator for a chamado. */
export const SlaStatus = z.enum(['ON_TRACK', 'DUE_TODAY', 'OVERDUE', 'MET']);
export type SlaStatus = z.infer<typeof SlaStatus>;

/** The route taken at "Como será resolvido?". OTHER is recorded, deliberately undefined. */
export const ResolutionPath = z.enum(['NEGOTIATION', 'MEDIATION', 'OTHER']);
export type ResolutionPath = z.infer<typeof ResolutionPath>;

/** A chamado holds at most one conversation of each type. */
export const ConversationType = z.enum(['ATTENDANCE', 'MEDIATION']);
export type ConversationType = z.infer<typeof ConversationType>;

/** One entry in a chamado's andamento. */
export const TicketEventKind = z.enum([
  'SUBMITTED',
  'ROUTED',
  'ASSIGNED',
  'PRIORITISED',
  'REPLIED',
  'STATUS_CHANGED',
  'RESOLUTION_PATH_CHOSEN',
  'MEDIATION_ACCEPTED',
  'MEDIATION_REFUSED',
  'AGREEMENT_RECORDED',
  'NO_AGREEMENT_RECORDED',
  'RESULT_FORMALISED',
  'RESOLVED',
  'CLOSED',
]);
export type TicketEventKind = z.infer<typeof TicketEventKind>;
