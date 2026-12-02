import { type LookupAddress, lookup as dnsLookup } from 'node:dns';
import { request as httpsRequest } from 'node:https';
import { BlockList, isIP } from 'node:net';

// A company may point its provider at its own HTTPS address. The API then calls a host an
// administrator typed, so the address is checked twice: when saved (`customEndpointProblem`) and
// on every call, against the addresses the name resolves to at connection time (`guardedFetch`),
// which also defeats a name that later resolves somewhere private (DNS rebinding).

const blocked = new BlockList();
for (const [network, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv4');
}
for (const [network, prefix] of [
  ['::', 128],
  ['::1', 128],
  // Forms that carry an IPv4 address inside: IPv4-compatible, SIIT, 6to4, Teredo, local NAT64.
  ['::', 96],
  ['::ffff:0:0:0', 96],
  ['2002::', 16],
  ['2001::', 32],
  ['64:ff9b:1::', 48],
  ['64:ff9b::', 96],
  ['100::', 64],
  ['2001:db8::', 32],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
] as const) {
  blocked.addSubnet(network, prefix, 'ipv6');
}

/** Whether `address` is a public unicast address the API may call. */
export function isPublicAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 4) return !blocked.check(address, 'ipv4');
  if (family !== 6) return false;
  // An IPv4-mapped address is judged as the IPv4 address it carries.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
  if (mapped?.[1]) return isPublicAddress(mapped[1]);
  return !blocked.check(address, 'ipv6');
}

const LOCAL_NAME = /(^|\.)(localhost|local|internal|localdomain|home\.arpa)$/i;

/** Why `value` cannot be a custom endpoint, or null when it may be saved. */
export function customEndpointProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return 'Use an https:// address';
  }
  if (url.protocol !== 'https:') return 'Use an https:// address';
  if (url.username || url.password) return 'The address cannot carry a user or password';
  if (url.search || url.hash) return 'The address cannot carry a query or fragment';
  // A fully qualified name may end in a dot (`localhost.`); it names the same host.
  const host = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const name = !isIP(host);
  if (
    name
      ? LOCAL_NAME.test(host) || !host.includes('.') || host.split('.').some((label) => !label)
      : !isPublicAddress(host)
  ) {
    return 'The address must be a public host';
  }
  return null;
}

class PrivateAddressError extends Error {
  constructor() {
    super('The endpoint resolves to a private address');
    this.name = 'PrivateAddressError';
  }
}

type LookupCallback = (
  error: NodeJS.ErrnoException | null,
  address: string | LookupAddress[],
  family?: number,
) => void;

/** `dns.lookup` that fails when any address the name resolves to is not public. */
function publicOnlyLookup(hostname: string, options: object, callback: LookupCallback): void {
  dnsLookup(hostname, { ...options, all: true }, (error, addresses) => {
    if (error) {
      callback(error, []);
      return;
    }
    if (addresses.length === 0 || addresses.some((a) => !isPublicAddress(a.address))) {
      callback(new PrivateAddressError(), []);
      return;
    }
    if ((options as { all?: boolean }).all) {
      callback(null, addresses);
      return;
    }
    const [first] = addresses;
    callback(null, first?.address ?? '', first?.family);
  });
}

/** Provider answers are small JSON; anything larger is cut off as a failure. */
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

/**
 * A `fetch` for custom endpoints: HTTPS only, public addresses only (checked at connection time),
 * no redirects, a capped body. It supports what the provider transports use and nothing more.
 */
export const guardedFetch: typeof fetch = (input, init) =>
  new Promise<Response>((resolve, reject) => {
    // Only what the provider transports pass: a URL string or object and plain options.
    if (input instanceof Request) {
      reject(new TypeError('Pass a URL, not a Request'));
      return;
    }
    const url = new URL(input);
    if (url.protocol !== 'https:') {
      reject(new TypeError('Only https endpoints are allowed'));
      return;
    }
    const host = url.hostname.replace(/^\[|\]$/g, '');
    if (isIP(host) && !isPublicAddress(host)) {
      reject(new PrivateAddressError());
      return;
    }
    const outgoing = httpsRequest(
      url,
      {
        method: init?.method ?? 'GET',
        headers: Object.fromEntries(new Headers(init?.headers)),
        lookup: publicOnlyLookup,
        signal: init?.signal ?? undefined,
      },
      (incoming) => {
        const chunks: Buffer[] = [];
        let size = 0;
        incoming.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_RESPONSE_BYTES) {
            incoming.destroy(new Error('Response too large'));
            return;
          }
          chunks.push(chunk);
        });
        incoming.on('error', reject);
        incoming.on('end', () => {
          const received = incoming.statusCode ?? 502;
          // A redirect is refused rather than followed: it could lead anywhere.
          const status = received >= 300 && received < 400 ? 502 : received;
          const empty = status === 204 || status === 205 || status === 502;
          resolve(new Response(empty ? null : Buffer.concat(chunks), { status }));
        });
      },
    );
    outgoing.on('error', reject);
    outgoing.end(typeof init?.body === 'string' ? init.body : undefined);
  });
