import { isAutoMigrateEnabled, isTransientConnectionError } from './auto-migrate';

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
});
