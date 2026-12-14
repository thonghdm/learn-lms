const INSECURE_PRODUCTION_SECRETS = new Set([
  'development-only-change-before-deploying',
  'change-me-in-production',
  'your-secret-here-replace-in-production',
  'replace-with-your-own-random-secret',
]);

export const AUTH_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export const jwtConstants = {
  get secret() {
    const secret = process.env.JWT_SECRET?.trim();
    const developmentSecret = 'development-only-change-before-deploying';
    if (process.env.NODE_ENV === 'production') {
      if (
        !secret ||
        Buffer.byteLength(secret) < 32 ||
        INSECURE_PRODUCTION_SECRETS.has(secret)
      ) {
        throw new Error(
          'JWT_SECRET must be a unique random secret of at least 32 bytes in production',
        );
      }
      const nextAuthSecret = process.env.NEXTAUTH_SECRET?.trim();
      if (nextAuthSecret && nextAuthSecret === secret) {
        throw new Error(
          'JWT_SECRET must be independent from NEXTAUTH_SECRET in production',
        );
      }
    }
    return secret || developmentSecret;
  },
  expiresIn: '1d' as const,
};
