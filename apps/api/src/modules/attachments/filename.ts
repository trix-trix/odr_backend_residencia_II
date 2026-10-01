import type { MediaType } from './media-type';

// The stored filename is only a label (keys come from ids), but it is offered
// back on download, so it must not mislead: no path, no control or bidi
// characters (which make "fotogpj.exe" display as "fotoexe.jpg"), and an
// extension that matches the recognised type.

export const MAX_BASE_LENGTH = 150;
const FALLBACK = 'anexo';

const RESERVED = new Set('<>:"/\\|?*');
// eslint-disable-next-line no-control-regex -- matching the controls is the point.
const WHITESPACE = /^[\p{Zs}\p{Zl}\p{Zp}\t\n\v\f\r\u001C-\u001F]$/u;
const UNSAFE = /^[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}]$/u;

// Leading dots hide a file on Unix; trailing dots and spaces vanish on Windows.
const trimDots = (name: string) => name.replace(/^[. ]+/, '').replace(/[. ]+$/, '');

export function sanitizeFilename(supplied: string | null | undefined, type: MediaType): string {
  const lastSegment = (supplied ?? '').split(/[/\\]/).pop() ?? '';
  let name = '';
  let pendingSpace = false;
  for (const character of lastSegment.normalize('NFC')) {
    if (WHITESPACE.test(character)) {
      pendingSpace = name.length > 0;
    } else if (!RESERVED.has(character) && !UNSAFE.test(character)) {
      name += (pendingSpace ? ' ' : '') + character;
      pendingSpace = false;
    }
  }
  name = trimDots(name);

  const dot = name.lastIndexOf('.');
  const ownExtension = dot > 0 && type.extensions.includes(name.slice(dot + 1).toLowerCase());
  const base = trimDots(
    Array.from(ownExtension ? name.slice(0, dot) : name)
      .slice(0, MAX_BASE_LENGTH)
      .join(''),
  );
  return `${base || FALLBACK}.${type.extension}`;
}
