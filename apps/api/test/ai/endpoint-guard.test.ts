import { describe, expect, it } from 'vitest';

import { customEndpointProblem, guardedFetch, isPublicAddress } from '../../src/ai/endpoint-guard';

describe('custom AI endpoints', () => {
  it('tells public addresses from private, local and reserved ones', () => {
    for (const address of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111']) {
      expect(isPublicAddress(address), address).toBe(true);
    }
    for (const address of [
      '127.0.0.1',
      '10.1.2.3',
      '172.16.0.1',
      '192.168.1.1',
      '169.254.169.254',
      '100.64.0.1',
      '0.0.0.0',
      '::1',
      'fd00::1',
      'fe80::1',
      '::ffff:127.0.0.1',
      '::ffff:10.0.0.1',
      '::7f00:1',
      '::ffff:0:7f00:1',
      '2002:7f00:1::',
      '2001:0:4136:e378::1',
      'not-an-address',
    ]) {
      expect(isPublicAddress(address), address).toBe(false);
    }
  });

  it('accepts a public https address and names what is wrong with any other', () => {
    expect(customEndpointProblem('https://gateway.example.com/v1')).toBeNull();
    expect(customEndpointProblem('http://gateway.example.com/v1')).toMatch(/https/);
    expect(customEndpointProblem('https://user:pass@gateway.example.com')).toMatch(/user/);
    expect(customEndpointProblem('https://gateway.example.com/v1?x=1')).toMatch(/query/);
    for (const host of [
      'localhost',
      'api.localhost',
      'printer.local',
      'svc.internal',
      'intranet',
      '127.0.0.1',
      '169.254.169.254',
      '[::1]',
      '10.0.0.5',
      'localhost.',
      'foo.localhost.',
      'metadata.google.internal.',
      '[::127.0.0.1]',
      'a..example.com',
    ]) {
      expect(customEndpointProblem(`https://${host}/v1`), host).toBe(
        'The address must be a public host',
      );
    }
  });

  it('refuses to call a private address or plain http, without connecting', async () => {
    await expect(guardedFetch('https://127.0.0.1/v1', { method: 'POST' })).rejects.toThrow(
      'private address',
    );
    await expect(guardedFetch('http://example.com/v1', { method: 'POST' })).rejects.toThrow(
      'https',
    );
    // `localhost` resolves to loopback, which the lookup refuses before any connection.
    await expect(guardedFetch('https://localhost:1/v1', { method: 'POST' })).rejects.toThrow(
      'private address',
    );
  });
});
