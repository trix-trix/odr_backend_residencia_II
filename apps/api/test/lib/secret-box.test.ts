import { describe, expect, it } from 'vitest';

import { open, seal } from '../../src/lib/secret-box';

const KEY = Buffer.alloc(32, 1);

describe('secret box', () => {
  it('opens what it sealed, with the same key and context', () => {
    const sealed = seal(KEY, 'sk-a-real-looking-key', 'company-a');
    expect(sealed).not.toContain('sk-a-real-looking-key');
    expect(open(KEY, sealed, 'company-a')).toBe('sk-a-real-looking-key');
  });

  it('seals the same text differently each time', () => {
    expect(seal(KEY, 'same', 'c')).not.toBe(seal(KEY, 'same', 'c'));
  });

  it('refuses another context, another key, and anything tampered with', () => {
    const sealed = seal(KEY, 'secret', 'company-a');
    expect(open(KEY, sealed, 'company-b')).toBeNull();
    expect(open(Buffer.alloc(32, 2), sealed, 'company-a')).toBeNull();
    const [version, iv, tag, body] = sealed.split('.');
    const flipped = `${body?.startsWith('A') ? 'B' : 'A'}${body?.slice(1) ?? ''}`;
    expect(open(KEY, [version, iv, tag, flipped].join('.'), 'company-a')).toBeNull();
    expect(open(KEY, 'v2.a.b.c', 'company-a')).toBeNull();
    expect(open(KEY, 'garbage', 'company-a')).toBeNull();
  });
});
