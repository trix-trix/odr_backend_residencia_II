import { SignatureProvider } from '@residencia/contracts';
import { z } from 'zod';

import { MEDIA_TYPES, mediaTypeFor } from './modules/attachments/media-type';

// Every setting the API reads, checked at startup. Bad configuration stops the
// process with all problems listed. Document new variables in .env.example.

const UNITS: Record<string, number> = { B: 1, KB: 1024, MB: 1024 ** 2, GB: 1024 ** 3 };

/** `10MB`, `64KB` or a byte count, in binary units. */
const size = z.string().transform((value, context) => {
  const match = /^(\d+)\s*(B|KB|MB|GB)?$/i.exec(value.trim());
  if (!match) {
    context.addIssue({ code: 'custom', message: `Not a size: ${value}` });
    return z.NEVER;
  }
  return Number(match[1]) * (UNITS[(match[2] ?? 'B').toUpperCase()] ?? 1);
});

const optional = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);

const seconds = (fallback: number) => z.coerce.number().int().nonnegative().default(fallback);

const Environment = z.object({
  // Only 'production' means anything here: it is what keeps development stand-ins off.
  NODE_ENV: optional,
  HOST: z.string().default('0.0.0.0'),
  PORT: z.coerce.number().int().positive().default(8080),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  // Behind a TLS-terminating proxy, or the Secure session cookie is never issued.
  TRUST_PROXY: z.stringbool().default(false),

  DATABASE_URL: z.string().min(1),
  DATABASE_MIGRATE_ON_START: z.stringbool().default(true),
  REDIS_URL: z.string().min(1),
  // Base of the cache, queue and topic key prefixes; tests use their own so they never touch real keys.
  REDIS_NAMESPACE: z.string().min(1).default('residencia'),
  REDIS_QUEUE_MAX_ATTEMPTS: z.coerce.number().int().positive().default(3),
  REDIS_CACHE_DEFAULT_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(30 * 60),
  // Background queue worker drain cadence; 0 turns the in-process runner off (tests drain directly).
  QUEUE_WORKER_INTERVAL_SECONDS: seconds(5),

  // Outbound mail. SMTP works with standard relays, including AWS SES SMTP and Mailpit.
  MAIL_TRANSPORT: z.enum(['log', 'smtp']).default('log'),
  MAIL_FROM: z.string().min(1).default('no-reply@localhost'),
  MAIL_SMTP_HOST: optional,
  MAIL_SMTP_PORT: z.coerce.number().int().min(1).max(65535).default(587),
  MAIL_SMTP_SECURE: z.stringbool().default(false),
  MAIL_SMTP_REQUIRE_TLS: z.stringbool().default(false),
  MAIL_SMTP_USER: optional,
  MAIL_SMTP_PASS: optional,
  MAIL_SMTP_TIMEOUT_SECONDS: z.coerce.number().int().positive().default(15),
  // How often the poller moves PENDING outbox rows onto the queue; 0 turns it off.
  NOTIFICATION_DISPATCH_INTERVAL_SECONDS: seconds(10),
  NOTIFICATION_DISPATCH_BATCH_SIZE: z.coerce.number().int().positive().default(50),

  SESSION_SECRET: z.string().min(32, 'SESSION_SECRET must be at least 32 characters'),
  SESSION_COOKIE_SECURE: z.stringbool().default(true),
  SESSION_NAMESPACE: z.string().min(1).default('residencia:session'),
  SESSION_TIMEOUT_SECONDS: seconds(30 * 60),

  // A development stand-in for Gov.br that signs staff in on a CPF alone. Refused in production.
  STAFF_LOGIN_SIMULATION: z.stringbool().default(false),
  GOVBR_ISSUER: z.url().default('https://sso.acesso.gov.br'),
  GOVBR_CLIENT_ID: optional,
  GOVBR_CLIENT_SECRET: optional,
  GOVBR_REDIRECT_URI: optional.pipe(z.url().optional()),
  GOVBR_SCOPE: z.string().default('openid email profile'),
  GOVBR_CPF_CLAIM: z.string().default('cpf'),
  // The frontend's base URL (or path); a login lands on <base>/e/<company-slug>/.
  GOVBR_POST_LOGIN_REDIRECT: z.string().default('/'),

  STORAGE_TYPE: z.enum(['local', 's3']).default('local'),
  STORAGE_LOCAL_ROOT: z.string().default('data/attachments'),
  STORAGE_S3_BUCKET: optional,
  STORAGE_S3_REGION: z.string().default('us-east-1'),
  STORAGE_S3_ENDPOINT: optional,
  STORAGE_S3_PATH_STYLE: z.stringbool().default(false),
  STORAGE_S3_ACCESS_KEY: optional,
  STORAGE_S3_SECRET_KEY: optional,

  // Placeholders, not agreed product rules; see TODO.md.
  ATTACHMENT_MAX_FILE_SIZE: size.default(10 * 1024 ** 2),
  ATTACHMENT_MAX_FILES_PER_TICKET: z.coerce.number().int().positive().default(20),
  ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET: size.default(50 * 1024 ** 2),
  ATTACHMENT_ALLOWED_TYPES: z.string().default(MEDIA_TYPES.map((type) => type.mimeType).join(',')),
  ATTACHMENT_UPLOAD_URL_TTL_SECONDS: seconds(5 * 60),
  ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS: seconds(60),
  // Upload URLs one account may request per minute.
  ATTACHMENT_UPLOAD_RATE_LIMIT: z.coerce.number().int().positive().default(20),
  // Placeholders like the attachment limits. Requests per minute per IP on the public auth
  // endpoints; anonymous minting writes a row each time, so it is the tightest.
  AUTH_LOGIN_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  AUTH_KEY_RATE_LIMIT: z.coerce.number().int().positive().default(10),
  AUTH_REGISTER_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  AUTH_ANONYMOUS_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  // Both password reset endpoints: asking for a link sends an e-mail, confirming tries a token.
  AUTH_PASSWORD_RESET_RATE_LIMIT: z.coerce.number().int().positive().default(5),
  // The web app's absolute origin, for links in e-mails (password reset). No trailing slash.
  PUBLIC_WEB_URL: z
    .url({ protocol: /^https?$/ })
    .default('http://localhost:5173')
    .transform((value) => value.replace(/\/+$/, '')),
  // Company signups per minute per IP. Each writes a company, three roles and an employee.
  COMPANY_SIGNUP_RATE_LIMIT: z.coerce.number().int().positive().default(3),
  // Sweeping expired uploads and hashing new ones; 0 turns it off.
  ATTACHMENT_MAINTENANCE_INTERVAL_SECONDS: seconds(60),
  // Expiring forwarded mediations past their response deadline; 0 turns it off.
  MEDIATION_DEADLINE_SWEEP_INTERVAL_SECONDS: seconds(60),

  // AI assistance is per company: each administrator picks a provider and brings the key. This
  // only chooses what a company without its own settings gets: nothing, or the local mock for
  // development and demos. The platform never pays for a company's calls.
  AI_PROVIDER: z
    .string()
    .default('disabled')
    .pipe(
      z.enum(['disabled', 'mock'], {
        error: (issue) =>
          ['gemini', 'openai', 'anthropic'].includes(String(issue.input))
            ? 'Remote providers are set per company (Administração → Inteligência artificial); use disabled or mock'
            : 'Use disabled or mock',
      }),
    ),
  // Encrypts the API keys companies store (AES-256-GCM): 32 bytes, base64. Without it no company
  // can save a key. Losing or changing it makes every stored key unreadable.
  AI_SECRETS_KEY: optional.pipe(
    z
      .base64()
      .transform((value) => Buffer.from(value, 'base64'))
      .refine((key) => key.length === 32, 'Must be 32 bytes, base64-encoded')
      .optional(),
  ),
  AI_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
  // Requests per minute per account, shared by every AI endpoint.
  AI_RATE_LIMIT: z.coerce.number().int().positive().default(15),

  // Electronic signature provider for settlement agreements.
  // INTERNAL uses built-in cryptographic evidence; GOVBR | CLICKSIGN | DOCUSIGN enable external envelopes.
  SIGNATURE_PROVIDER: SignatureProvider.default('INTERNAL'),
  SIGNATURE_API_BASE_URL: optional.pipe(z.url({ protocol: /^https?$/ }).optional()),
  SIGNATURE_API_KEY: optional,
  SIGNATURE_WEBHOOK_SECRET: optional,
  SIGNATURE_TIMEOUT_MS: z.coerce.number().int().positive().default(15_000),
});

type Env = z.infer<typeof Environment>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env) {
  const parsed = Environment.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues.map(
      (issue) => `  ${issue.path.join('.')}: ${issue.message}`,
    );
    throw new Error(`Invalid configuration:\n${problems.join('\n')}`);
  }
  const e = parsed.data;
  // The simulated login trusts a typed CPF, so it must not run where real people sign in. A
  // deployment has to set NODE_ENV=production for this to hold; see the README.
  if (e.STAFF_LOGIN_SIMULATION && e.NODE_ENV === 'production') {
    throw new Error('STAFF_LOGIN_SIMULATION must not be enabled when NODE_ENV is production');
  }
  return {
    production: e.NODE_ENV === 'production',
    staffLoginSimulation: e.STAFF_LOGIN_SIMULATION,
    host: e.HOST,
    port: e.PORT,
    logLevel: e.LOG_LEVEL,
    trustProxy: e.TRUST_PROXY,
    databaseUrl: e.DATABASE_URL,
    migrateOnStart: e.DATABASE_MIGRATE_ON_START,
    redisUrl: e.REDIS_URL,
    redis: {
      cache: {
        prefix: `${e.REDIS_NAMESPACE}:cache:`,
        defaultTtlSeconds: e.REDIS_CACHE_DEFAULT_TTL_SECONDS,
        ttlSeconds: {
          roles: 2 * 3600,
          sectors: 3600,
          categories: 3600,
          'installation-config': 3600,
        } as Record<string, number>,
      },
      queue: {
        prefix: `${e.REDIS_NAMESPACE}:queue:`,
        dlqSuffix: ':dlq',
        maxAttempts: e.REDIS_QUEUE_MAX_ATTEMPTS,
        workerIntervalSeconds: e.QUEUE_WORKER_INTERVAL_SECONDS,
      },
      topic: { prefix: `${e.REDIS_NAMESPACE}:topic:` },
    },
    mail: mailConfig(e),
    notifications: {
      dispatchIntervalSeconds: e.NOTIFICATION_DISPATCH_INTERVAL_SECONDS,
      dispatchBatchSize: e.NOTIFICATION_DISPATCH_BATCH_SIZE,
    },
    session: {
      secret: e.SESSION_SECRET,
      cookieSecure: e.SESSION_COOKIE_SECURE,
      namespace: e.SESSION_NAMESPACE,
      timeoutSeconds: e.SESSION_TIMEOUT_SECONDS,
    },
    govBr: govBrConfig(e),
    storage: storageConfig(e),
    attachments: attachmentConfig(e),
    companySignupRateLimit: e.COMPANY_SIGNUP_RATE_LIMIT,
    authRateLimits: {
      login: e.AUTH_LOGIN_RATE_LIMIT,
      key: e.AUTH_KEY_RATE_LIMIT,
      register: e.AUTH_REGISTER_RATE_LIMIT,
      anonymous: e.AUTH_ANONYMOUS_RATE_LIMIT,
      passwordReset: e.AUTH_PASSWORD_RESET_RATE_LIMIT,
    },
    publicWebUrl: e.PUBLIC_WEB_URL,
    ai: aiConfig(e),
    mediationDeadlineSweepSeconds: e.MEDIATION_DEADLINE_SWEEP_INTERVAL_SECONDS,
    signatures: {
      provider: e.SIGNATURE_PROVIDER,
      apiBaseUrl: e.SIGNATURE_API_BASE_URL,
      apiKey: e.SIGNATURE_API_KEY,
      webhookSecret: e.SIGNATURE_WEBHOOK_SECRET,
      timeoutMs: e.SIGNATURE_TIMEOUT_MS,
    },
  };
}

export type Config = ReturnType<typeof loadConfig>;
export type GovBrConfig = NonNullable<Config['govBr']>;
export type StorageConfig = Config['storage'];
export type MailConfig = Config['mail'];
export type AiConfig = Config['ai'];

function aiConfig(e: Env) {
  return {
    /** What a company without its own settings gets. */
    fallback: e.AI_PROVIDER,
    secretsKey: e.AI_SECRETS_KEY,
    timeoutMs: e.AI_TIMEOUT_MS,
    rateLimit: e.AI_RATE_LIMIT,
  };
}

function mailConfig(e: Env) {
  if (e.MAIL_TRANSPORT === 'log') {
    return { transport: 'log' as const, from: e.MAIL_FROM };
  }
  if (!e.MAIL_SMTP_HOST) {
    throw new Error('MAIL_SMTP_HOST is required when MAIL_TRANSPORT is smtp');
  }
  if (Boolean(e.MAIL_SMTP_USER) !== Boolean(e.MAIL_SMTP_PASS)) {
    throw new Error('Set both MAIL_SMTP_USER and MAIL_SMTP_PASS, or neither');
  }
  return {
    transport: 'smtp' as const,
    from: e.MAIL_FROM,
    host: e.MAIL_SMTP_HOST,
    port: e.MAIL_SMTP_PORT,
    secure: e.MAIL_SMTP_SECURE,
    requireTls: e.MAIL_SMTP_REQUIRE_TLS,
    auth:
      e.MAIL_SMTP_USER && e.MAIL_SMTP_PASS
        ? { user: e.MAIL_SMTP_USER, pass: e.MAIL_SMTP_PASS }
        : undefined,
    timeoutMs: e.MAIL_SMTP_TIMEOUT_SECONDS * 1000,
  };
}

function govBrConfig(e: Env) {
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

function storageConfig(e: Env) {
  if (e.STORAGE_TYPE === 'local') {
    return { type: 'local' as const, root: e.STORAGE_LOCAL_ROOT };
  }
  if (!e.STORAGE_S3_BUCKET) {
    throw new Error('STORAGE_S3_BUCKET is required when STORAGE_TYPE is s3');
  }
  if (Boolean(e.STORAGE_S3_ACCESS_KEY) !== Boolean(e.STORAGE_S3_SECRET_KEY)) {
    throw new Error('Set both STORAGE_S3_ACCESS_KEY and STORAGE_S3_SECRET_KEY, or neither');
  }
  return {
    type: 's3' as const,
    bucket: e.STORAGE_S3_BUCKET,
    region: e.STORAGE_S3_REGION,
    endpoint: e.STORAGE_S3_ENDPOINT,
    pathStyle: e.STORAGE_S3_PATH_STYLE,
    // Without keys the SDK's default chain applies (environment, profile, role).
    credentials:
      e.STORAGE_S3_ACCESS_KEY && e.STORAGE_S3_SECRET_KEY
        ? { accessKeyId: e.STORAGE_S3_ACCESS_KEY, secretAccessKey: e.STORAGE_S3_SECRET_KEY }
        : undefined,
  };
}

function attachmentConfig(e: Env) {
  const allowedTypes = new Set(
    e.ATTACHMENT_ALLOWED_TYPES.split(',').map((mimeType) => {
      const type = mediaTypeFor(mimeType);
      if (!type) {
        const supported = MEDIA_TYPES.map((known) => known.mimeType).join(', ');
        throw new Error(
          `Cannot recognise attachment type ${mimeType.trim()}; supported: ${supported}`,
        );
      }
      return type;
    }),
  );
  if (e.ATTACHMENT_MAX_FILE_SIZE <= 0 || e.ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET <= 0) {
    throw new Error('Attachment sizes must be positive');
  }
  if (e.ATTACHMENT_MAX_FILE_SIZE > e.ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET) {
    throw new Error('A single file may not be allowed to exceed the per-chamado total');
  }
  if (e.ATTACHMENT_UPLOAD_URL_TTL_SECONDS < 1 || e.ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS < 1) {
    throw new Error('Storage URL lifetimes must be at least one second');
  }
  return {
    maxFileBytes: e.ATTACHMENT_MAX_FILE_SIZE,
    maxFilesPerTicket: e.ATTACHMENT_MAX_FILES_PER_TICKET,
    maxBytesPerTicket: e.ATTACHMENT_MAX_TOTAL_SIZE_PER_TICKET,
    allowedTypes,
    uploadUrlTtlSeconds: e.ATTACHMENT_UPLOAD_URL_TTL_SECONDS,
    downloadUrlTtlSeconds: e.ATTACHMENT_DOWNLOAD_URL_TTL_SECONDS,
    uploadRateLimit: e.ATTACHMENT_UPLOAD_RATE_LIMIT,
    maintenanceIntervalSeconds: e.ATTACHMENT_MAINTENANCE_INTERVAL_SECONDS,
  };
}
