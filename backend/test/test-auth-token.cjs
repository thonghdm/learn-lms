const AUTH_SESSION_TTL_MS = 24 * 60 * 60 * 1000;

async function signSessionToken(db, jwt, payload) {
  const session = await db.authSession.create({
    data: {
      userId: payload.sub,
      expiresAt: new Date(Date.now() + AUTH_SESSION_TTL_MS),
    },
    select: { id: true },
  });
  return jwt.sign({ ...payload, jti: session.id });
}

module.exports = { signSessionToken };
