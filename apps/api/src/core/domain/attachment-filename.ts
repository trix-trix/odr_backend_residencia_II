import { type AttachmentMediaType, hasExtension } from './attachment-media-type';

/** What a file is called when nothing usable survives. */
export const FALLBACK_FILENAME = 'anexo';

/** Code points kept before the extension, well inside the 255-character column. */
export const MAX_BASE_LENGTH = 150;

/** Reserved on Windows, where a consumer is likely to save the download. */
const RESERVED = new Set('<>:"/\\|?*');

/** Separators and the ASCII whitespace controls; collapsed into one space. */
// eslint-disable-next-line no-control-regex -- the controls are what this matches.
const WHITESPACE = /^[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r\u001C-\u001F]$/u;

/** Control, format (including bidi overrides), surrogate, private-use and unassigned. */
const UNSAFE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]$/u;

/**
 * Turns the filename an uploader supplied into one safe to store and to offer
 * back in a download.
 *
 * The result is only ever a label. Storage keys are generated and never derived
 * from it, so sanitising here is not what keeps a file inside its directory; it
 * is what keeps a name from misleading the person who later saves it. That
 * means dropping any path the client sent, removing control and formatting
 * characters (including the bidirectional overrides that make "fotogpj.exe"
 * display as "fotoexe.jpg"), and making the extension agree with the type the
 * bytes were recognised as, so a PNG never downloads as `.exe`.
 */
export function sanitizeFilename(
  supplied: string | null | undefined,
  type: AttachmentMediaType,
): string {
  let name = supplied ? lastPathSegment(supplied) : '';
  name = name.normalize('NFC');
  name = stripUnsafeCharacters(name);
  name = trimDots(name);

  let base = name;
  const dot = name.lastIndexOf('.');
  if (dot > 0 && hasExtension(type, name.slice(dot + 1))) {
    base = name.slice(0, dot);
  }
  base = trimDots(truncate(base, MAX_BASE_LENGTH));
  if (base === '') {
    base = FALLBACK_FILENAME;
  }
  return `${base}.${type.extension}`;
}

function lastPathSegment(name: string): string {
  const separator = Math.max(name.lastIndexOf('/'), name.lastIndexOf('\\'));
  return name.slice(separator + 1);
}

function stripUnsafeCharacters(name: string): string {
  let kept = '';
  let pendingSpace = false;
  for (const character of name) {
    if (WHITESPACE.test(character)) {
      pendingSpace = kept.length > 0;
      continue;
    }
    if (RESERVED.has(character) || UNSAFE.test(character)) {
      continue;
    }
    if (pendingSpace) {
      kept += ' ';
      pendingSpace = false;
    }
    kept += character;
  }
  return kept;
}

/** Leading dots hide a file on Unix; trailing dots and spaces are dropped by Windows. */
function trimDots(name: string): string {
  return name.replace(/^[. ]+/, '').replace(/[. ]+$/, '');
}

/** Cuts by code point, so a character outside the BMP is never split in half. */
function truncate(name: string, maxCodePoints: number): string {
  const codePoints = Array.from(name);
  return codePoints.length <= maxCodePoints ? name : codePoints.slice(0, maxCodePoints).join('');
}
