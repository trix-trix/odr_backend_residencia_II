// Types are recognised from the leading bytes; the declared content type and
// the extension are never trusted. Deliberately short: HTML, SVG and XML can
// script whatever opens them and are never accepted.

export interface MediaType {
  readonly mimeType: string;
  readonly extension: string;
  readonly extensions: readonly string[];
  readonly matches: (head: Uint8Array) => boolean;
}

const startsWith = (head: Uint8Array, prefix: string | number[], offset = 0) => {
  const bytes = typeof prefix === 'string' ? Buffer.from(prefix, 'latin1') : prefix;
  return (
    head.length >= offset + bytes.length &&
    bytes.every((byte, index) => head[offset + index] === byte)
  );
};

export const MEDIA_TYPES: readonly MediaType[] = [
  {
    mimeType: 'image/jpeg',
    extension: 'jpg',
    extensions: ['jpg', 'jpeg'],
    matches: (h) => startsWith(h, [0xff, 0xd8, 0xff]),
  },
  {
    mimeType: 'image/png',
    extension: 'png',
    extensions: ['png'],
    matches: (h) => startsWith(h, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  },
  // A RIFF container whose form type is WEBP, so WAV or AVI do not pass.
  {
    mimeType: 'image/webp',
    extension: 'webp',
    extensions: ['webp'],
    matches: (h) => startsWith(h, 'RIFF') && startsWith(h, 'WEBP', 8),
  },
  // At byte zero, stricter than readers that scan the first kilobyte.
  {
    mimeType: 'application/pdf',
    extension: 'pdf',
    extensions: ['pdf'],
    matches: (h) => startsWith(h, '%PDF-'),
  },
];

/** Bytes `sniff` needs to tell every type apart. */
export const SNIFF_LENGTH = 12;

export const sniff = (head: Uint8Array) => MEDIA_TYPES.find((type) => type.matches(head)) ?? null;

export const mediaTypeFor = (mimeType: string) =>
  MEDIA_TYPES.find((type) => type.mimeType === mimeType.trim().toLowerCase()) ?? null;
