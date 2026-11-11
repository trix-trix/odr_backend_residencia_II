/**
 * The node-redis commands the queue, topic and cache use. Declared structurally because
 * `createClient`'s type is generic over modules and protocol, and a plain client does not
 * unify with the one `buildApp` or a test happens to hold.
 */
export interface RedisClient {
  readonly isOpen: boolean;
  connect(): Promise<unknown>;
  close(): Promise<unknown>;
  duplicate(): RedisClient;
  lPush(key: string, element: string): Promise<number>;
  rPop(key: string): Promise<string | null>;
  brPop(key: string, timeoutSeconds: number): Promise<{ key: string; element: string } | null>;
  lLen(key: string): Promise<number>;
  del(key: string): Promise<number>;
  get(key: string): Promise<string | null>;
  set(
    key: string,
    value: string,
    options: { expiration: { type: 'EX'; value: number } },
  ): Promise<unknown>;
  publish(channel: string, message: string): Promise<number>;
  subscribe(channel: string, listener: (message: string) => void): Promise<unknown>;
  unsubscribe(channel: string, listener?: (message: string) => void): Promise<unknown>;
}
