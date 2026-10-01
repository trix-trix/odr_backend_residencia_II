import { z } from 'zod';

import { type AttachmentLimits, attachmentLimits } from './core/domain/attachment-limits';
import { ATTACHMENT_MEDIA_TYPES, fromMimeType } from './core/domain/attachment-media-type';

const UNITS: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

/** Sizes as `10MB`, `64KB` or a byte count. Units are binary, as Spring's DataSize was. */
const dataSize = z.string().transform((value, context) => {
  const match = /^(\d+)\s*(B|KB|MB|GB)?$/i.exec(value.trim());
  if (!match) {
    context.addIssue({ code: 'custom', message: `Not a size: ${value}` });
    return z.NEVER;
  }
  return Number(match[1]) * (UNITS[(match[2] ?? 'B').toUpperCase()] ?? 1);
});

const optionalText = z
  .string()
  .optional()
  .transform((value) => (value?.trim() ? value.trim() : undefined));

const Environment = z.object({
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Behind a TLS-terminating proxy, so the request is seen as HTTPS and the
  // Secure session cookie is still issued.
  TRUST_PROXY: z.stringbool().default(false),

  DATABASE_URL: z.string().min(1),
  DATABASE_MIGRATE_ON_START: z.stringbool().default(true),
  REDIS_URL: z.string().min(1),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  SESSION_COOKIE_SECURE: z.stringbool().default(true),
  SESSION_NAMESPACE: z.string().min(1).default('residencia:session'),
  SESSION_TIMEOUT_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(30 * 60),

  BOOTSTRAP_ADMIN_CPF: optionalText,
  BOOTSTRAP_ADMIN_NAME: optionalText,

  GOVBR_ISSUER: z.url().default('https://sso.acesso.gov.br'),
  GOVBR_CLIENT_ID: optionalText,
  GOVBR_CLIENT_SECRET: optionalText,
  GOVBR_REDIRECT_URI: optionalText.pipe(z.url().optional()),
  GOVBR_SCOPE: z.string().default('openid email profile'),
  // Gov.br also issues the CPF as the subject, which is the fallback.
  GOVBR_CPF_CLAIM: z.string().default('cpf'),
  GOVBR_POST_LOGIN_REDIRECT: z.string().default('/'),

  // Anything but these two fails startup rather than accepting uploads with
  // nowhere to put them.
  STORAGE_TYPE: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().default('data/attachments'),
  // Defaults, not agreed product rules; see TODO.md.
  STORAGE_MAX_FILE_SIZE: dataSize.default(10 * 1024 ** 2),
  STORAGE_MAX_FILES_PER_TICKET: z.coerce.number().int().positive().default(20),
  STORAGE_MAX_TOTAL_SIZE_PER_TICKET: dataSize.default(50 * 1024 ** 2),
  STORAGE_ALLOWED_TYPES: z
    .string()
    .default(ATTACHMENT_MEDIA_TYPES.map((type) => type.mimeType).join(',')),
  STORAGE_S3_BUCKET: optionalText,
  STORAGE_S3_REGION: z.string().default('us-east-1'),
  STORAGE_S3_ENDPOINT: optionalText,
  STORAGE_S3_PATH_STYLE: z.stringbool().default(false),
  STORAGE_S3_ACCESS_KEY: optionalText,
  STORAGE_S3_SECRET_KEY: optionalText,
});

export interface GovBrConfig {
  readonly issuer: string;
  readonly clientId: string;
  readonly clientSecret: string | undefined;
  readonly redirectUri: string;
  readonly scope: string;
  readonly cpfClaim: string;
  readonly postLoginRedirect: string;
}

export type StorageConfig =
  | { readonly type: 'local'; readonly root: string }
  | {
      readonly type: 's3';
      readonly bucket: string;
      readonly region: string;
      readonly endpoint: string | undefined;
      readonly pathStyle: boolean;
      readonly credentials: { accessKeyId: string; secretAccessKey: string } | undefined;
    };

export interface Config {
  readonly host: string;
  readonly port: number;
  readonly logLevel: string;
  readonly trustProxy: boolean;
  readonly databaseUrl: string;
  readonly migrateOnStart: boolean;
  readonly redisUrl: string;
  readonly session: {
    readonly secret: string;
    readonly cookieSecure: boolean;
    /** Redis keys are `<namespace>:sessions:<id>`, apart from future WebSocket signalling. */
    readonly namespace: string;
    /** Inactivity timeout: every request pushes expiry this far out. */
    readonly timeoutSeconds: number;
  };
  readonly bootstrapAdmin: { readonly cpf: string; readonly name: string | undefined } | undefined;
  /** Absent when no Gov.br client is configured, and then staff cannot sign in at all. */
  readonly govBr: GovBrConfig | undefined;
  readonly storage: StorageConfig;
  readonly attachments: AttachmentLimits;
}

/** Reads and checks configuration, failing with every problem at once. */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = Environment.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
  }
  const e = parsed.data;
  return {
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    trustProxy: e.TRUST_PROXY,
    databaseUrl: e.DATABASE_URL,
    migrateOnStart: e.DATABASE_MIGRATE_ON_START,
    redisUrl: e.REDIS_URL,
    session: {
      secret: e.SESSION_SECRET,
      cookieSecure: e.SESSION_COOKIE_SECURE,
      namespace: e.SESSION_NAMESPACE,
      timeoutSeconds: e.SESSION_TIMEOUT_SECONDS,
    },
    bootstrapAdmin: e.BOOTSTRAP_ADMIN_CPF
      ? { cpf: e.BOOTSTRAP_ADMIN_CPF, name: e.BOOTSTRAP_ADMIN_NAME }
      : undefined,
    govBr: govBrConfig(e),
    storage: storageConfig(e),
    attachments: attachmentLimits({
      maxFileBytes: e.STORAGE_MAX_FILE_SIZE,
      maxFilesPerTicket: e.STORAGE_MAX_FILES_PER_TICKET,
      maxBytesPerTicket: e.STORAGE_MAX_TOTAL_SIZE_PER_TICKET,
      allowedTypes: e.STORAGE_ALLOWED_TYPES.split(',').map((mimeType) => {
        const type = fromMimeType(mimeType);
        if (!type) {
          const supported = ATTACHMENT_MEDIA_TYPES.map((known) => known.mimeType).join(', ');
          throw new Error(
            `Cannot recognise attachment type ${mimeType.trim()}; supported: ${supported}`,
          );
        }
        return type;
      }),
    }),
  };
}

type Env = z.infer<typeof Environment>;

function govBrConfig(e: Env): GovBrConfig | undefined {
  if (!e.GOVBR_CLIENT_ID) {
    return undefined;
  }
  if (!e.GOVBR_REDIRECT_URI) {
    throw new Error('GOVBR_REDIRECT_URI is required when GOVBR_CLIENT_ID is set');
  }
  return {
    issuer: e.GOVBR_ISSUER,
    clientId: e.GOVBR_CLIENT_ID,
    clientSecret: e.GOVBR_CLIENT_SECRET,
    redirectUri: e.GOVBR_REDIRECT_URI,
    scope: e.GOVBR_SCOPE,
    cpfClaim: e.GOVBR_CPF_CLAIM,
    postLoginRedirect: e.GOVBR_POST_LOGIN_REDIRECT,
  };
}

function storageConfig(e: Env): StorageConfig {
  if (e.STORAGE_TYPE === 'local') {
    return { type: 'local', root: e.STORAGE_LOCAL_ROOT };
  }
  if (!e.STORAGE_S3_BUCKET) {
    throw new Error('STORAGE_S3_BUCKET is required when STORAGE_TYPE is s3');
  }
  if (Boolean(e.STORAGE_S3_ACCESS_KEY) !== Boolean(e.STORAGE_S3_SECRET_KEY)) {
    throw new Error('Set both STORAGE_S3_ACCESS_KEY and STORAGE_S3_SECRET_KEY, or neither');
  }
  return {
    type: 's3',
    bucket: e.STORAGE_S3_BUCKET,
    region: e.STORAGE_S3_REGION,
    endpoint: e.STORAGE_S3_ENDPOINT,
    pathStyle: e.STORAGE_S3_PATH_STYLE,
    // Without keys the SDK's default chain applies: environment, profile, or
    // an instance or container role, which is what a deployment on AWS wants.
    credentials:
      e.STORAGE_S3_ACCESS_KEY && e.STORAGE_S3_SECRET_KEY
        ? { accessKeyId: e.STORAGE_S3_ACCESS_KEY, secretAccessKey: e.STORAGE_S3_SECRET_KEY }
        : undefined,
  };
}
