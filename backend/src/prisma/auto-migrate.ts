import { execFile } from 'child_process';
import { existsSync } from 'fs';
import { join, resolve } from 'path';
import { promisify } from 'util';
import * as dotenv from 'dotenv';
import { Logger } from '@nestjs/common';

const execFileAsync = promisify(execFile);
const logger = new Logger('AutoMigrate');

const TRUTHY_VALUES = new Set(['1', 'true', 'yes', 'on']);
const FALSY_VALUES = new Set(['0', 'false', 'no', 'off']);

export interface AutoMigrateOptions {
  /** Override AUTO_MIGRATE env flag. Defaults to reading process.env.AUTO_MIGRATE (true if unset). */
  enabled?: boolean;
  /** Override DATABASE_URL for the migration run. */
  databaseUrl?: string;
  /** Number of retries for transient database connection errors (e.g. Postgres container booting). */
  retries?: number;
  /** Base delay in milliseconds between retries. */
  retryDelayMs?: number;
}

export interface AutoMigrateResult {
  ran: boolean;
  skipped: boolean;
  attempts: number;
  output?: string;
}

export function isAutoMigrateEnabled(env: NodeJS.ProcessEnv = process.env): boolean {
  const raw = env.AUTO_MIGRATE;
  if (raw === undefined || raw.trim() === '') {
    return true;
  }
  const normalized = raw.trim().toLowerCase();
  if (TRUTHY_VALUES.has(normalized)) {
    return true;
  }
  if (FALSY_VALUES.has(normalized)) {
    return false;
  }
  throw new Error(
    `Invalid AUTO_MIGRATE value "${raw}". Expected true/false (or 1/0, yes/no, on/off).`,
  );
}

export function isTransientConnectionError(message: string): boolean {
  return (
    /P1001|P1002|ECONNREFUSED|ECONNRESET|ETIMEDOUT|ENOTFOUND|database system is starting up|not yet accepting connections/i.test(
      message,
    )
  );
}

function resolveBackendRoot(): string {
  const candidates = [
    resolve(__dirname, '../..'),
    resolve(__dirname, '../../..'),
    process.cwd(),
    resolve(process.cwd(), 'backend'),
  ];
  for (const dir of candidates) {
    if (existsSync(join(dir, 'prisma', 'schema.prisma'))) {
      return dir;
    }
  }
  throw new Error(
    `Could not locate prisma/schema.prisma from ${__dirname} or ${process.cwd()}.`,
  );
}

function resolvePrismaCli(backendRoot: string): string {
  try {
    return require.resolve('prisma/build/index.js', { paths: [backendRoot, __dirname] });
  } catch {
    throw new Error(
      'Prisma CLI ("prisma") is not installed. Keep "prisma" available in deployment environments when AUTO_MIGRATE=true, or set AUTO_MIGRATE=false and run migrations in a separate CI/CD step.',
    );
  }
}

function parseBoundedInt(
  raw: string | undefined,
  fallback: number,
  name: string,
  min: number,
  max: number,
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw.trim());
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(
      `Invalid ${name} value "${raw}". Expected an integer between ${min} and ${max}.`,
    );
  }
  return parsed;
}

export function validateDatabaseUrl(databaseUrl: string): void {
  let parsed: URL;
  try {
    parsed = new URL(databaseUrl);
  } catch {
    throw new Error(
      'Invalid DATABASE_URL. Expected a valid PostgreSQL connection URL.',
    );
  }
  if (parsed.protocol !== 'postgresql:' && parsed.protocol !== 'postgres:') {
    throw new Error(
      'Invalid DATABASE_URL protocol. Expected postgresql:// or postgres://.',
    );
  }
}

export function redactDatabaseUrls(text: string, databaseUrl?: string): string {
  let sanitized = text.replace(
    /\b(postgres(?:ql)?:\/\/)([^@\s/]+)@/gi,
    '$1<REDACTED>@',
  );
  if (databaseUrl) {
    sanitized = sanitized.split(databaseUrl).join('<REDACTED_DATABASE_URL>');
  }
  return sanitized;
}

function sleep(ms: number): Promise<void> {
  return new Promise(resolvePromise => setTimeout(resolvePromise, ms));
}

/**
 * Automatically deploys pending Prisma migrations before the NestJS application starts.
 * Controlled by AUTO_MIGRATE (defaults to true). Uses PostgreSQL advisory locks built into
 * `prisma migrate deploy`, making it safe across concurrent container startups in CI/CD.
 */
export async function runAutoMigrations(
  options: AutoMigrateOptions = {},
): Promise<AutoMigrateResult> {
  const backendRoot = resolveBackendRoot();
  const envPath = join(backendRoot, '.env');
  if (existsSync(envPath)) {
    dotenv.config({ path: envPath });
  }

  const enabled = options.enabled ?? isAutoMigrateEnabled(process.env);
  if (!enabled) {
    logger.log('Skipped startup migrations (AUTO_MIGRATE=false).');
    return { ran: false, skipped: true, attempts: 0 };
  }

  const databaseUrl = (options.databaseUrl ?? process.env.DATABASE_URL)?.trim();
  if (!databaseUrl) {
    throw new Error(
      'DATABASE_URL is not set. Configure DATABASE_URL or disable automatic startup migrations with AUTO_MIGRATE=false.',
    );
  }
  validateDatabaseUrl(databaseUrl);

  const schemaPath = join(backendRoot, 'prisma', 'schema.prisma');
  const prismaCli = resolvePrismaCli(backendRoot);
  const retries =
    options.retries ??
    parseBoundedInt(
      process.env.AUTO_MIGRATE_RETRIES,
      5,
      'AUTO_MIGRATE_RETRIES',
      0,
      20,
    );
  const retryDelayMs =
    options.retryDelayMs ??
    parseBoundedInt(
      process.env.AUTO_MIGRATE_RETRY_DELAY_MS,
      2000,
      'AUTO_MIGRATE_RETRY_DELAY_MS',
      0,
      60000,
    );

  logger.log('Checking and applying pending PostgreSQL migrations...');

  for (let attempt = 1; attempt <= retries + 1; attempt++) {
    try {
      const { stdout, stderr } = await execFileAsync(
        process.execPath,
        [prismaCli, 'migrate', 'deploy', '--schema', schemaPath],
        {
          cwd: backendRoot,
          env: { ...process.env, DATABASE_URL: databaseUrl },
        },
      );
      const stdoutLines = (stdout || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(Boolean);
      const output = [stdout, stderr].filter(Boolean).join('\n').trim();
      const summaryLine = stdoutLines.pop() || 'Migrations completed.';
      logger.log(summaryLine);
      return { ran: true, skipped: false, attempts: attempt, output };
    } catch (error) {
      const err = error as { stdout?: string; stderr?: string; message?: string };
      const rawDetails = [err.stderr, err.stdout, err.message]
        .filter(Boolean)
        .join('\n')
        .trim();
      const details = redactDatabaseUrls(rawDetails, databaseUrl);
      const canRetry = attempt <= retries && isTransientConnectionError(details);
      if (!canRetry) {
        logger.error(`Migration failed:\n${details}`);
        throw new Error(`Automatic database migration failed: ${details}`);
      }
      logger.warn(
        `Database not ready yet (attempt ${attempt}/${retries + 1}). Retrying in ${retryDelayMs}ms...`,
      );
      await sleep(retryDelayMs);
    }
  }

  throw new Error('Automatic database migration exited unexpectedly.');
}
