const config = {
  env: process.env.NODE_ENV ?? "development",
  port: Number(process.env.PORT ?? 5000),
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
};

config.isProduction = config.env === "production";
config.isTest = config.env === "test";

export default config;
