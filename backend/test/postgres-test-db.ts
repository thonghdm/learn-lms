import { execFileSync } from 'child_process';
import { randomBytes } from 'crypto';
import { resolve } from 'path';
import * as dotenv from 'dotenv';
import { PrismaService } from '../src/prisma/prisma.service';

const BACKEND_ROOT = resolve(__dirname, '..');

export function resolveBaseDatabaseUrl(): string {
  if (!process.env.TEST_DATABASE_URL && !process.env.DATABASE_URL) {
    dotenv.config({ path: resolve(BACKEND_ROOT, '.env') });
  }
  const baseUrl = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
  if (!baseUrl) {
    throw new Error(
      'Set TEST_DATABASE_URL or DATABASE_URL to a PostgreSQL connection string (for local Docker, run "pnpm db:up").',
    );
  }
  return baseUrl;
}

export function buildSchemaDatabaseUrl(baseUrl: string, schemaName: string): string {
  const parsed = new URL(baseUrl);
  parsed.searchParams.set('schema', schemaName);
  return parsed.toString();
}

export function deployMigrations(databaseUrl: string): void {
  const prismaCli = require.resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: BACKEND_ROOT,
    env: { ...process.env, DATABASE_URL: databaseUrl },
    stdio: 'pipe',
  });
}

export interface IsolatedPostgresTestDb {
  schemaName: string;
  databaseUrl: string;
  db: PrismaService;
  cleanup: () => Promise<void>;
}

export function createIsolatedPostgresTestDb(prefix: string): IsolatedPostgresTestDb {
  const safePrefix = prefix.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  const schemaName = `e2e_${safePrefix}_${randomBytes(6).toString('hex')}`;
  const databaseUrl = buildSchemaDatabaseUrl(resolveBaseDatabaseUrl(), schemaName);

  deployMigrations(databaseUrl);

  const db = new PrismaService({
    datasources: { db: { url: databaseUrl } },
  });

  const cleanup = async () => {
    try {
      await db.$executeRawUnsafe(`DROP SCHEMA IF EXISTS "${schemaName}" CASCADE`);
    } finally {
      await db.$disconnect();
    }
  };

  return { schemaName, databaseUrl, db, cleanup };
}
