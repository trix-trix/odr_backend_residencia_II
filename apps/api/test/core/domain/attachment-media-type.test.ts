import { describe, expect, it } from 'vitest';

import {
  JPEG,
  PDF,
  PNG,
  WEBP,
  fromMimeType,
  sniff,
} from '../../../src/core/domain/attachment-media-type';

const bytes = (...values: number[]) => Uint8Array.from(values);
const latin1 = (text: string) => Buffer.from(text, 'latin1');

describe('attachment media types', () => {
  it('recognises each type from its leading bytes', () => {
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0x10))).toBe(JPEG);
    expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe(PNG);
    expect(sniff(latin1('RIFF\u0000\u0000\u0000\u0000WEBPVP8 '))).toBe(WEBP);
    expect(sniff(latin1('%PDF-1.7\n'))).toBe(PDF);
  });

  it('refuses what only looks like an allowed type, or would script its viewer', () => {
    // A RIFF container that is not WebP: WAV, AVI.
    expect(sniff(latin1('RIFF\u0000\u0000\u0000\u0000WAVEfmt '))).toBeNull();
    // PDF readers tolerate a late header; this does not.
    expect(sniff(latin1('junk%PDF-1.7'))).toBeNull();
    expect(sniff(latin1('<svg xmlns="http://www.w3.org/2000/svg">'))).toBeNull();
    expect(sniff(latin1('<!DOCTYPE html>'))).toBeNull();
    expect(sniff(bytes(0xff, 0xd8))).toBeNull();
    expect(sniff(new Uint8Array(0))).toBeNull();
  });

  it('names types in configuration by content type', () => {
    expect(fromMimeType('IMAGE/PNG')).toBe(PNG);
    expect(fromMimeType('image/svg+xml')).toBeNull();
  });
});
