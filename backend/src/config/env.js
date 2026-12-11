const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../../.env") });
const { z } = require("zod");

const boolFromString = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().positive().default(5000),
    MONGO_URI: z.string().min(1, "is required"),
    JWT_ACCESS_SECRET: z.string().min(32, "must be at least 32 characters"),
    JWT_ACCESS_TTL: z.string().default("15m"),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(7),
    // Window in which a just-rotated refresh token is treated as a race between tabs, not theft.
    REFRESH_REUSE_GRACE_MS: z.coerce.number().int().min(0).default(10000),
    OTP_HMAC_SECRET: z.string().min(32, "must be at least 32 characters"),
    OTP_TTL_MINUTES: z.coerce.number().int().positive().default(5),
    OTP_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
    OTP_DELIVERY: z.enum(["console", "brevo"]).default("console"),
    BREVO_API_KEY: z.string().default(""),
    MAIL_FROM_EMAIL: z.string().default(""),
    MAIL_FROM_NAME: z.string().default("Device Sync Pro"),
    CORS_ORIGIN: z.string().default(""),
    MAX_UPLOAD_MB: z.coerce.number().positive().default(100),
    // Total storage each user may hold across all their files.
    MAX_USER_STORAGE_MB: z.coerce.number().positive().default(1024),
    UPLOAD_DIR: z.string().default("storage/uploads"),
    MAX_SESSION_MEMBERS: z.coerce.number().int().min(2).max(50).default(8),
    SESSION_IDLE_MINUTES: z.coerce.number().int().min(1).default(30),
    SHARED_FILE_TTL_MINUTES: z.coerce.number().int().min(1).default(120),
    // Shared by every instance. Required in production so groups survive restarts and scale out.
    REDIS_URL: z.string().default(""),
    // s3 in production. local keeps files on this machine's disk (development only).
    STORAGE_DRIVER: z.enum(["local", "s3"]).default("local"),
    S3_BUCKET: z.string().default(""),
    S3_REGION: z.string().default(""),
    // Optional. Set for Cloudflare R2, MinIO or another S3-compatible service.
    S3_ENDPOINT: z.string().default(""),
    // Optional. Leave empty to use the AWS default credential chain.
    S3_ACCESS_KEY_ID: z.string().default(""),
    S3_SECRET_ACCESS_KEY: z.string().default(""),
    // Shows a "Try demo" sign-in for the shared demo account (no email needed). Off by default.
    DEMO_ENABLED: boolFromString,
    // OTP requests allowed per network (IP) every 15 minutes. Shared WiFi shares one IP, so keep this moderate.
    OTP_IP_LIMIT_PER_15MIN: z.coerce.number().int().positive().default(10),
    // IANA time zone used for the "Requested" time in sign-in emails.
    EMAIL_TIMEZONE: z.string().default("Asia/Kolkata"),
  })
  .refine((e) => e.NODE_ENV !== "production" || e.OTP_DELIVERY === "brevo", {
    message: "must be 'brevo' in production so codes reach users",
    path: ["OTP_DELIVERY"],
  })
  .refine((e) => e.OTP_DELIVERY !== "brevo" || (e.BREVO_API_KEY && e.MAIL_FROM_EMAIL), {
    message: "BREVO_API_KEY and MAIL_FROM_EMAIL are required when OTP_DELIVERY=brevo",
    path: ["BREVO_API_KEY"],
  })
  .refine((e) => e.NODE_ENV !== "production" || Boolean(e.REDIS_URL), {
    message: "is required in production so groups are shared across instances and survive restarts",
    path: ["REDIS_URL"],
  })
  .refine((e) => e.NODE_ENV !== "production" || e.STORAGE_DRIVER === "s3", {
    message: "must be 's3' in production (local disk is not persistent on Render)",
    path: ["STORAGE_DRIVER"],
  })
  .refine((e) => e.STORAGE_DRIVER !== "s3" || (e.S3_BUCKET && e.S3_REGION), {
    message: "S3_BUCKET and S3_REGION are required when STORAGE_DRIVER=s3",
    path: ["S3_BUCKET"],
  });

function loadEnv(source = process.env) {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".") || "env"} ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}

function toConfig(env) {
  return Object.freeze({
    isProd: env.NODE_ENV === "production",
    port: env.PORT,
    mongoUri: env.MONGO_URI,
    jwtAccessSecret: env.JWT_ACCESS_SECRET,
    jwtAccessTtl: env.JWT_ACCESS_TTL,
    refreshTtlDays: env.REFRESH_TOKEN_TTL_DAYS,
    refreshReuseGraceMs: env.REFRESH_REUSE_GRACE_MS,
    otpHmacSecret: env.OTP_HMAC_SECRET,
    otpTtlMinutes: env.OTP_TTL_MINUTES,
    otpMaxAttempts: env.OTP_MAX_ATTEMPTS,
    otpDelivery: env.OTP_DELIVERY,
    brevoApiKey: env.BREVO_API_KEY,
    mailFromEmail: env.MAIL_FROM_EMAIL,
    mailFromName: env.MAIL_FROM_NAME,
    corsOrigins: env.CORS_ORIGIN.split(",").map((s) => s.trim()).filter(Boolean),
    maxUploadBytes: Math.floor(env.MAX_UPLOAD_MB * 1024 * 1024),
    maxUserStorageBytes: Math.floor(env.MAX_USER_STORAGE_MB * 1024 * 1024),
    uploadDir: path.resolve(__dirname, "../..", env.UPLOAD_DIR),
    maxSessionMembers: env.MAX_SESSION_MEMBERS,
    sessionIdleMs: env.SESSION_IDLE_MINUTES * 60 * 1000,
    sharedFileTtlMs: env.SHARED_FILE_TTL_MINUTES * 60 * 1000,
    redisUrl: env.REDIS_URL,
    emailTimeZone: env.EMAIL_TIMEZONE,
    demoEnabled: env.DEMO_ENABLED,
    otpIpLimitPer15Min: env.OTP_IP_LIMIT_PER_15MIN,
    demoEmail: "demo@device-sync.test",
    storageDriver: env.STORAGE_DRIVER,
    s3: Object.freeze({
      bucket: env.S3_BUCKET,
      region: env.S3_REGION,
      endpoint: env.S3_ENDPOINT,
      accessKeyId: env.S3_ACCESS_KEY_ID,
      secretAccessKey: env.S3_SECRET_ACCESS_KEY,
    }),
  });
}

module.exports = { envSchema, loadEnv, toConfig };
