const env = process.env;
const bearer = env.X_BEARER_TOKEN || '';

export const CFG = {
  port: Number(env.PORT) || 3000,
  siteUrl: (env.SITE_URL || '').replace(/\/+$/, ''),
  xHandle: (env.X_HANDLE || 'manevia').replace(/^@/, ''),
  tweetId: env.TWEET_ID || '',
  verifySeconds: Math.max(0, Number(env.VERIFY_SECONDS ?? 5)),
  databaseUrl: env.DATABASE_URL || '',
  pgSsl: env.PGSSL === 'require',
  xBearer: bearer,
  followerMode: env.FOLLOWER_MODE || (bearer ? 'x_api' : 'mock'),
  adminKey: env.ADMIN_KEY || '',
  production: env.NODE_ENV === 'production' || !!env.RAILWAY_ENVIRONMENT,
};
