import {
  isAutoMigrateEnabled,
  isTransientConnectionError,
  redactDatabaseUrls,
  runAutoMigrations,
  validateDatabaseUrl,
} from './auto-migrate';

describe('auto-migrate', () => {
  describe('isAutoMigrateEnabled', () => {
    it('defaults to true when AUTO_MIGRATE is unset or blank', () => {
      expect(isAutoMigrateEnabled({})).toBe(true);
      expect(isAutoMigrateEnabled({ AUTO_MIGRATE: '' })).toBe(true);
      expect(isAutoMigrateEnabled({ AUTO_MIGRATE: '   ' })).toBe(true);
    });

    it('accepts truthy and falsy flag values', () => {
      for (const value of ['true', 'TRUE', '1', 'yes', 'on']) {
        expect(isAutoMigrateEnabled({ AUTO_MIGRATE: value })).toBe(true);
      }
      for (const value of ['false', 'FALSE', '0', 'no', 'off']) {
        expect(isAutoMigrateEnabled({ AUTO_MIGRATE: value })).toBe(false);
      }
    });

    it('throws on unrecognized flag values', () => {
      expect(() => isAutoMigrateEnabled({ AUTO_MIGRATE: 'maybe' })).toThrow(
        /Invalid AUTO_MIGRATE value/,
      );
    });
  });

  describe('isTransientConnectionError', () => {
    it('recognizes startup connection failures', () => {
      expect(isTransientConnectionError('Error: P1001: Can\'t reach database server')).toBe(true);
      expect(isTransientConnectionError('connect ECONNREFUSED 127.0.0.1:5432')).toBe(true);
      expect(isTransientConnectionError('FATAL: the database system is starting up')).toBe(true);
    });

    it('does not treat SQL/schema migration failures as transient', () => {
      expect(isTransientConnectionError('Error: P3018: A migration failed to apply')).toBe(false);
      expect(isTransientConnectionError('ERROR: syntax error at or near "TABLE"')).toBe(false);
    });
  });

  describe('validateDatabaseUrl and redactDatabaseUrls', () => {
    it('accepts postgresql:// and postgres:// URLs and rejects malformed or non-pg URLs', () => {
      expect(() =>
        validateDatabaseUrl('postgresql://user:secret@localhost:5432/db'),
      ).not.toThrow();
      expect(() =>
        validateDatabaseUrl('postgres://user:secret@localhost:5432/db'),
      ).not.toThrow();
      expect(() => validateDatabaseUrl('not-a-url')).toThrow(
        /Invalid DATABASE_URL/,
      );
      expect(() =>
        validateDatabaseUrl('mysql://user:secret@localhost:3306/db'),
      ).toThrow(/Invalid DATABASE_URL protocol/);
    });

    it('redacts database credentials and exact URLs from error output', () => {
      const url = 'postgresql://dbuser:supersecret@db.internal:5432/lms';
      const redacted = redactDatabaseUrls(
        `Connection failed for ${url} and postgres://other:pass123@host:5432/x`,
        url,
      );
      expect(redacted).not.toContain('supersecret');
      expect(redacted).not.toContain('pass123');
      expect(redacted).toContain('<REDACTED>');
    });
  });

  describe('runAutoMigrations config validation', () => {
    it('skips when AUTO_MIGRATE=false', async () => {
      const result = await runAutoMigrations({ enabled: false });
      expect(result).toEqual({ ran: false, skipped: true, attempts: 0 });
    });

    it('rejects invalid or out-of-range AUTO_MIGRATE_RETRIES and AUTO_MIGRATE_RETRY_DELAY_MS', async () => {
      const prevRetries = process.env.AUTO_MIGRATE_RETRIES;
      const prevDelay = process.env.AUTO_MIGRATE_RETRY_DELAY_MS;
      try {
        process.env.AUTO_MIGRATE_RETRIES = '-1';
        await expect(
          runAutoMigrations({
            enabled: true,
            databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:55490/lets_learn',
          }),
        ).rejects.toThrow(/Invalid AUTO_MIGRATE_RETRIES/);

        process.env.AUTO_MIGRATE_RETRIES = 'abc';
        await expect(
          runAutoMigrations({
            enabled: true,
            databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:55490/lets_learn',
          }),
        ).rejects.toThrow(/Invalid AUTO_MIGRATE_RETRIES/);

        process.env.AUTO_MIGRATE_RETRIES = '1';
        process.env.AUTO_MIGRATE_RETRY_DELAY_MS = '999999';
        await expect(
          runAutoMigrations({
            enabled: true,
            databaseUrl: 'postgresql://postgres:postgres@127.0.0.1:55490/lets_learn',
          }),
        ).rejects.toThrow(/Invalid AUTO_MIGRATE_RETRY_DELAY_MS/);
      } finally {
        if (prevRetries === undefined) delete process.env.AUTO_MIGRATE_RETRIES;
        else process.env.AUTO_MIGRATE_RETRIES = prevRetries;
        if (prevDelay === undefined) delete process.env.AUTO_MIGRATE_RETRY_DELAY_MS;
        else process.env.AUTO_MIGRATE_RETRY_DELAY_MS = prevDelay;
      }
    });
  });
});
