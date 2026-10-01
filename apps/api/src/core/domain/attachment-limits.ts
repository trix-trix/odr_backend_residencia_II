import type { AttachmentMediaType } from './attachment-media-type';

/**
 * What an installation accepts as an attachment.
 *
 * The per-chamado totals count every file on the chamado, whether it was filed
 * at intake or sent in a message on any of its conversations: a limit a
 * consumer could sidestep by replying instead of attaching would not limit
 * anything.
 */
export interface AttachmentLimits {
  readonly maxFileBytes: number;
  readonly maxFilesPerTicket: number;
  readonly maxBytesPerTicket: number;
  readonly allowedTypes: ReadonlySet<AttachmentMediaType>;
}

export function attachmentLimits(limits: {
  maxFileBytes: number;
  maxFilesPerTicket: number;
  maxBytesPerTicket: number;
  allowedTypes: Iterable<AttachmentMediaType>;
}): AttachmentLimits {
  const { maxFileBytes, maxFilesPerTicket, maxBytesPerTicket } = limits;
  if (maxFileBytes <= 0 || maxFilesPerTicket <= 0 || maxBytesPerTicket <= 0) {
    throw new Error('Attachment limits must be positive');
  }
  if (maxFileBytes > maxBytesPerTicket) {
    throw new Error('A single file may not be allowed to exceed the per-chamado total');
  }
  const allowedTypes = new Set(limits.allowedTypes);
  if (allowedTypes.size === 0) {
    throw new Error('At least one attachment type must be allowed');
  }
  return { maxFileBytes, maxFilesPerTicket, maxBytesPerTicket, allowedTypes };
}
