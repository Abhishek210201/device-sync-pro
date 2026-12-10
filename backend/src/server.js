const http = require("http");
const config = require("./config");
const { connectDB, disconnectDB } = require("./config/db");
const { redis } = require("./config/redis");
const app = require("./app");
const { attachSockets, closeSocketRedis } = require("./sockets");
const { startFileCleanup } = require("./services/fileLifecycle");

async function start() {
  await connectDB(config.mongoUri);
  console.log("MongoDB connected");
  if (redis) console.log("Redis client configured (groups are shared across instances)");

  const server = http.createServer(app);
  attachSockets(server);
  startFileCleanup();

  server.listen(config.port, () => {
    console.log(`API listening on port ${config.port} (${config.isProd ? "production" : "development"})`);
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      await closeSocketRedis();
      if (redis) await redis.quit().catch(() => {});
      process.exit(0);
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

start().catch((err) => {
  console.error("Startup failed:", err.message);
  process.exit(1);
});
