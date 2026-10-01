import { describe, expect, it } from 'vitest';

import { MAX_BASE_LENGTH, sanitizeFilename } from '../../../src/core/domain/attachment-filename';
import { JPEG, PDF, PNG } from '../../../src/core/domain/attachment-media-type';

describe('sanitizeFilename', () => {
  it('keeps an ordinary name whose extension matches', () => {
    expect(sanitizeFilename('Fatura de agosto.PDF', PDF)).toBe('Fatura de agosto.pdf');
    expect(sanitizeFilename('foto.jpeg', JPEG)).toBe('foto.jpg');
  });

  it('drops any path the client sent', () => {
    expect(sanitizeFilename('../../etc/passwd.png', PNG)).toBe('passwd.png');
    expect(sanitizeFilename('C:\\Users\\ana\\recibo.pdf', PDF)).toBe('recibo.pdf');
  });

  it('makes the extension agree with the recognised type', () => {
    expect(sanitizeFilename('programa.exe', PNG)).toBe('programa.exe.png');
    expect(sanitizeFilename('sem extensao', PDF)).toBe('sem extensao.pdf');
  });

  it('removes characters that disguise or break a name', () => {
    // U+202E reverses the display order, so this would show as "fotoexe.png".
    expect(sanitizeFilename('foto\u202Egnp.exe', PNG)).toBe('fotognp.exe.png');
    expect(sanitizeFilename('a\u0000b\r\nc<>:"|?*.png', PNG)).toBe('ab c.png');
    expect(sanitizeFilename('  muitos\t\tespaços  .png', PNG)).toBe('muitos espaços.png');
  });

  it('falls back to a plain name when nothing usable is left', () => {
    expect(sanitizeFilename('.htaccess', PDF)).toBe('htaccess.pdf');
    expect(sanitizeFilename('...', PDF)).toBe('anexo.pdf');
    expect(sanitizeFilename(null, PDF)).toBe('anexo.pdf');
    expect(sanitizeFilename('\u202E\u200B', PNG)).toBe('anexo.png');
  });

  it('cuts long names without splitting a character', () => {
    const emoji = '\u{1F4F7}';
    const sanitized = sanitizeFilename(emoji.repeat(400) + '.png', PNG);

    expect(sanitized.endsWith('.png')).toBe(true);
    const base = sanitized.slice(0, -'.png'.length);
    expect(Array.from(base)).toHaveLength(MAX_BASE_LENGTH);
    expect(base).toBe(emoji.repeat(MAX_BASE_LENGTH));
  });

  it('composes decomposed accents so names compare equal', () => {
    expect(sanitizeFilename('reclamac\u0327a\u0303o.pdf', PDF)).toBe('reclamação.pdf');
  });
});
