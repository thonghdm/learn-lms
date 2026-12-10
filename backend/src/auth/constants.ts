export const jwtConstants = {
  get secret() {
    const secret = process.env.JWT_SECRET?.trim();
    const developmentSecret = 'development-only-change-before-deploying';
    if (
      process.env.NODE_ENV === 'production' &&
      (!secret || Buffer.byteLength(secret) < 32 || secret === developmentSecret)
    ) {
      throw new Error('JWT_SECRET must be a unique random secret of at least 32 bytes in production');
    }
    return secret || developmentSecret;
  },
  expiresIn: '1d' as const,
};
