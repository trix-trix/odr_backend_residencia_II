import { describe, expect, it } from 'vitest';

import { MAX_BASE_LENGTH, sanitizeFilename } from '../../../src/modules/attachments/filename';
import { mediaTypeFor, sniff } from '../../../src/modules/attachments/media-type';

const type = (mimeType: string) => {
  const found = mediaTypeFor(mimeType);
  if (!found) {
    throw new Error(mimeType);
  }
  return found;
};
const PNG = type('image/png');
const PDF = type('application/pdf');
const JPEG = type('image/jpeg');
const latin1 = (text: string) => Buffer.from(text, 'latin1');

describe('sniff', () => {
  it('recognises each type from its leading bytes', () => {
    expect(sniff(Uint8Array.of(0xff, 0xd8, 0xff, 0xe0))).toBe(JPEG);
    expect(sniff(Uint8Array.of(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe(PNG);
    expect(sniff(latin1('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))?.mimeType).toBe('image/webp');
    expect(sniff(latin1('%PDF-1.7\n'))).toBe(PDF);
  });

  it('refuses look-alikes and anything that could script its viewer', () => {
    expect(sniff(latin1('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull();
    expect(sniff(latin1('junk%PDF-1.7'))).toBeNull();
    expect(sniff(latin1('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniff(latin1('<!DOCTYPE html>'))).toBeNull();
    expect(sniff(new Uint8Array(0))).toBeNull();
  });

  it('names configured types by content type', () => {
    expect(mediaTypeFor('IMAGE/PNG')).toBe(PNG);
    expect(mediaTypeFor('image/svg+xml')).toBeNull();
  });
});

describe('sanitizeFilename', () => {
  it('keeps an ordinary name and normalises its extension', () => {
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

  it('cuts long names without splitting a character, and composes accents', () => {
    const emoji = '\u{1F4F7}';
    expect(sanitizeFilename(emoji.repeat(400) + '.png', PNG)).toBe(
      `${emoji.repeat(MAX_BASE_LENGTH)}.png`,
    );
    expect(sanitizeFilename('reclamac\u0327a\u0303o.pdf', PDF)).toBe('reclamação.pdf');
  });
});
