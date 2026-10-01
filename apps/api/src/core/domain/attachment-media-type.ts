/**
 * The file types an attachment may be, recognised from the bytes themselves.
 *
 * The content type a client declares, and the extension in its filename, are
 * whatever the client chose to send, so neither decides anything here. A file
 * is accepted only when its leading bytes carry one of these signatures, and
 * the stored content type is the one recognised, never the one declared.
 *
 * The list is deliberately short. Every type added is a parser some viewer
 * will run on untrusted input, and types that can script the page that opens
 * them (HTML, SVG, XML) are excluded outright rather than configured off.
 */
export interface AttachmentMediaType {
  readonly name: 'JPEG' | 'PNG' | 'WEBP' | 'PDF';
  /** The content type stored and served for this kind of file. */
  readonly mimeType: string;
  /** The extension given to a filename that does not already carry one of ours. */
  readonly extension: string;
  readonly extensions: readonly string[];
  readonly signature: Uint8Array;
}

const ascii = (text: string) => Uint8Array.from(text, (character) => character.charCodeAt(0));

export const JPEG: AttachmentMediaType = {
  name: 'JPEG',
  mimeType: 'image/jpeg',
  extension: 'jpg',
  extensions: ['jpg', 'jpeg'],
  signature: Uint8Array.of(0xff, 0xd8, 0xff),
};

export const PNG: AttachmentMediaType = {
  name: 'PNG',
  mimeType: 'image/png',
  extension: 'png',
  extensions: ['png'],
  signature: Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a),
};

/** A RIFF container whose form type, at offset 8, is WEBP. */
export const WEBP: AttachmentMediaType = {
  name: 'WEBP',
  mimeType: 'image/webp',
  extension: 'webp',
  extensions: ['webp'],
  signature: ascii('RIFF'),
};

/** Required at offset zero, stricter than readers that scan the first kilobyte. */
export const PDF: AttachmentMediaType = {
  name: 'PDF',
  mimeType: 'application/pdf',
  extension: 'pdf',
  extensions: ['pdf'],
  signature: ascii('%PDF-'),
};

export const ATTACHMENT_MEDIA_TYPES: readonly AttachmentMediaType[] = [JPEG, PNG, WEBP, PDF];

/** How many leading bytes `sniff` needs to tell every type apart. */
export const SNIFF_LENGTH = 12;

const WEBP_FORM = ascii('WEBP');

function startsWith(head: Uint8Array, prefix: Uint8Array, offset: number): boolean {
  if (head.length < offset + prefix.length) {
    return false;
  }
  return prefix.every((byte, index) => head[offset + index] === byte);
}

function matches(type: AttachmentMediaType, head: Uint8Array): boolean {
  if (!startsWith(head, type.signature, 0)) {
    return false;
  }
  return type !== WEBP || startsWith(head, WEBP_FORM, 8);
}

/** Recognises a file from its first bytes; null when it is none of these. */
export function sniff(head: Uint8Array): AttachmentMediaType | null {
  return ATTACHMENT_MEDIA_TYPES.find((type) => matches(type, head)) ?? null;
}

/** Finds a type by its content type, as written in configuration. */
export function fromMimeType(mimeType: string): AttachmentMediaType | null {
  const wanted = mimeType.trim().toLowerCase();
  return ATTACHMENT_MEDIA_TYPES.find((type) => type.mimeType === wanted) ?? null;
}

/** Whether a filename extension, compared case-insensitively, belongs to this type. */
export function hasExtension(type: AttachmentMediaType, candidate: string): boolean {
  return type.extensions.includes(candidate.toLowerCase());
}
