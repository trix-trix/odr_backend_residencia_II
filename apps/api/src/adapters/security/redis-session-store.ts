import type { SessionStore } from '@fastify/session';
import type { Session } from 'fastify';

/** The three Redis commands sessions need, so tests and callers can pass any client. */
export interface SessionRedis {
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { expiration: { type: 'EX'; value: number } },
  ): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

/**
 * Keeps security sessions in Redis under `<namespace>:sessions:<id>`.
 *
 * Every write resets the key's expiry, and the session plugin rewrites the
 * session on each request it serves, so the timeout measures inactivity.
 * These keys are security sessions only, unrelated to conversations and apart
 * from any future WebSocket signalling.
 */
export class RedisSessionStore implements SessionStore {
  constructor(
    private readonly redis: SessionRedis,
    private readonly namespace: string,
    private readonly timeoutSeconds: number,
  ) {}

  key(sessionId: string): string {
    return `${this.namespace}:sessions:${sessionId}`;
  }

  set(sessionId: string, session: Session, callback: (error?: unknown) => void): void {
    this.redis
      .set(this.key(sessionId), JSON.stringify(session), {
        expiration: { type: 'EX', value: this.timeoutSeconds },
      })
      .then(() => callback(), callback);
  }

  get(sessionId: string, callback: (error: unknown, session?: Session | null) => void): void {
    this.redis.get(this.key(sessionId)).then((stored) => {
      let session: Session | null = null;
      try {
        session = stored === null ? null : (JSON.parse(stored) as Session);
      } catch {
        // Unreadable: treated as no session, so the caller starts afresh.
      }
      callback(null, session);
    }, callback);
  }

  destroy(sessionId: string, callback: (error?: unknown) => void): void {
    this.redis.del(this.key(sessionId)).then(() => callback(), callback);
  }
}
