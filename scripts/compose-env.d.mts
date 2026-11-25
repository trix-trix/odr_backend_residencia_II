export interface BuildComposeEnvOptions {
  previous?: string;
  postgresPort: string;
  redisPort: string;
  minioPort?: string | null;
  mailpitSmtpPort?: string | null;
  generateSecret?: () => string;
}

export interface BuildComposeEnvResult {
  content: string;
  mailpitConfigured: boolean;
  skippedMailpitForCustomSmtp: boolean;
}

export function parseEnvEntries(content: string): Map<string, string>;
export function isLocalSmtpHost(host: string | undefined | null): boolean;
export function buildComposeEnv(options: BuildComposeEnvOptions): BuildComposeEnvResult;
