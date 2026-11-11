import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, realpathSync } from 'node:fs';
import { link, mkdir, open, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import type { Readable } from 'node:stream';

import { httpErrors } from '@fastify/sensible';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';

import { attachmentDisposition } from '../lib/content-disposition';
import { type Storage, requireValidKey } from './types';

// Files on local disk, for development and single-host installs. It imitates
// presigned URLs: the API signs a short-lived token and serves the upload and
// download routes itself, so clients follow the same flow as with S3 or R2.

export const LOCAL_STORAGE_PATH = '/api/storage/local';
const BASE_PATH = LOCAL_STORAGE_PATH;

const Token = z.discriminatedUnion('op', [
  z.object({
    op: z.literal('put'),
    key: z.string(),
    type: z.string(),
    size: z.number(),
    exp: z.number(),
  }),
  z.object({
    op: z.literal('get'),
    key: z.string(),
    type: z.string(),
    name: z.string(),
    exp: z.number(),
  }),
]);
type Token = z.infer<typeof Token>;

const errorCode = (error: unknown) => (error as NodeJS.ErrnoException | undefined)?.code;

export function createLocalStorage(options: { root: string; secret: string }): Storage {
  mkdirSync(options.root, { recursive: true });
  const root = realpathSync(options.root);

  const sign = (payload: string) => createHmac('sha256', options.secret).update(payload).digest();
  const issue = (token: Token) => {
    const payload = Buffer.from(JSON.stringify(token)).toString('base64url');
    return `${BASE_PATH}?token=${payload}.${sign(payload).toString('base64url')}`;
  };
  const verify = (presented: string, op: Token['op']): Token => {
    const [payload = '', signature = ''] = presented.split('.');
    const expected = sign(payload);
    const given = Buffer.from(signature, 'base64url');
    const token =
      given.length === expected.length && timingSafeEqual(given, expected)
        ? Token.safeParse(JSON.parse(Buffer.from(payload, 'base64url').toString()))
        : null;
    if (!token?.success || token.data.op !== op || token.data.exp < Date.now() / 1000) {
      throw httpErrors.forbidden('Invalid or expired storage URL');
    }
    return token.data;
  };

  const resolve = (key: string) => {
    const resolved = path.resolve(root, requireValidKey(key));
    if (!resolved.startsWith(root + path.sep)) {
      throw new Error('Refusing storage key outside the root');
    }
    return resolved;
  };

  // Written beside the target, then hard-linked into place: a reader never sees
  // half a file, and linking fails rather than replacing an existing one.
  async function write(key: string, body: AsyncIterable<Buffer>, size: number) {
    const target = resolve(key);
    await mkdir(path.dirname(target), { recursive: true });
    const temporary = path.join(
      path.dirname(target),
      `.upload-${randomBytes(8).toString('hex')}.part`,
    );
    try {
      let written = 0;
      const file = await open(temporary, 'wx');
      try {
        for await (const chunk of body) {
          written += chunk.length;
          if (written > size) {
            break;
          }
          await file.write(chunk);
        }
      } finally {
        await file.close();
      }
      if (written !== size) {
        throw httpErrors.badRequest(`Expected ${size} bytes`);
      }
      await link(temporary, target).catch((error: unknown) => {
        throw errorCode(error) === 'EEXIST'
          ? httpErrors.preconditionFailed('Already uploaded')
          : error;
      });
    } finally {
      await unlink(temporary).catch(() => undefined);
    }
  }

  const routes: FastifyPluginAsync = async (instance) => {
    const app = instance.withTypeProvider<ZodTypeProvider>();
    // The body is the file itself, whatever its type, streamed to disk.
    app.removeAllContentTypeParsers();
    app.addContentTypeParser('*', (_request, payload, done) => {
      done(null, payload);
    });

    // The token rides in the query string, as an S3 signature does.
    const querystring = z.object({ token: z.string() });

    app.put(
      BASE_PATH,
      { config: { access: 'signed-url' }, schema: { querystring } },
      async (request, reply) => {
        const token = verify(request.query.token, 'put');
        if (token.op !== 'put') {
          throw httpErrors.forbidden();
        }
        // The same headers S3 signs: a different type or length is refused.
        if (
          request.headers['content-type'] !== token.type ||
          request.headers['content-length'] !== String(token.size)
        ) {
          throw httpErrors.forbidden('The upload does not match its signed headers');
        }
        await write(token.key, request.body as AsyncIterable<Buffer>, token.size);
        return reply.code(200).send();
      },
    );

    app.get(
      BASE_PATH,
      { config: { access: 'signed-url' }, schema: { querystring } },
      async (request, reply) => {
        const token = verify(request.query.token, 'get');
        if (token.op !== 'get') {
          throw httpErrors.forbidden();
        }
        const file = await open(resolve(token.key), 'r').catch((error: unknown) => {
          throw errorCode(error) === 'ENOENT' ? httpErrors.notFound() : error;
        });
        return reply
          .header('Content-Type', token.type)
          .header('Content-Length', (await file.stat()).size)
          .header('Content-Disposition', attachmentDisposition(token.name))
          .header('Content-Security-Policy', "default-src 'none'; sandbox")
          .header('Cache-Control', 'no-store, private')
          .send(file.createReadStream());
      },
    );
  };

  return {
    routes,
    async uploadUrl(key, file, ttlSeconds) {
      requireValidKey(key);
      const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
      return {
        url: issue({ op: 'put', key, type: file.contentType, size: file.size, exp }),
        method: 'PUT',
        headers: { 'Content-Type': file.contentType, 'If-None-Match': '*' },
        expiresAt: new Date(exp * 1000),
      };
    },
    async downloadUrl(key, file, ttlSeconds) {
      requireValidKey(key);
      const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
      return issue({ op: 'get', key, type: file.contentType, name: file.filename, exp });
    },
    async stat(key) {
      try {
        const found = await stat(resolve(key));
        return found.isFile() ? { size: found.size } : null;
      } catch (error) {
        if (errorCode(error) === 'ENOENT') {
          return null;
        }
        throw error;
      }
    },
    async readStart(key, length) {
      const file = await open(resolve(key), 'r');
      try {
        const buffer = Buffer.alloc(length);
        const { bytesRead } = await file.read(buffer, 0, length, 0);
        return buffer.subarray(0, bytesRead);
      } finally {
        await file.close();
      }
    },
    async read(key): Promise<Readable> {
      return (await open(resolve(key), 'r')).createReadStream();
    },
    async remove(key) {
      await unlink(resolve(key)).catch((error: unknown) => {
        if (errorCode(error) !== 'ENOENT') {
          throw error;
        }
      });
    },
  };
}
