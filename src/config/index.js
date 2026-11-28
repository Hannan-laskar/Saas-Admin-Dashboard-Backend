const env = process.env.NODE_ENV ?? "development";

const config = {
  env,
  isProduction: env === "production",
  isTest: env === "test",
  port: Number(process.env.PORT ?? 5000),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  mongoUri: process.env.MONGODB_URI ?? "mongodb://localhost:27017/saas-admin",
  auth: {
    jwtAccessSecret: process.env.JWT_ACCESS_SECRET,
    accessTokenTtl: process.env.ACCESS_TOKEN_TTL ?? "15m",
    refreshTokenTtlDays: Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 7),
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS ?? 12),
    // Max register/login attempts per IP per 15 minutes.
    rateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX ?? 10),
  },
};

if (!config.isTest && !config.auth.jwtAccessSecret) {
  throw new Error("JWT_ACCESS_SECRET is required (see .env.example)");
}

export default config;
