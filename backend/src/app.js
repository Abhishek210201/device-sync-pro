const path = require("path");
const fs = require("fs");
const express = require("express");
const helmet = require("helmet");
const compression = require("compression");
const cookieParser = require("cookie-parser");
const config = require("./config");
const AppError = require("./utils/AppError");
const corsMiddleware = require("./middleware/cors");
const errorHandler = require("./middleware/errorHandler");
const { apiLimiter } = require("./middleware/rateLimiters");
const authRoutes = require("./modules/auth/auth.routes");
const deviceRoutes = require("./modules/devices/device.routes");
const fileRoutes = require("./modules/files/file.routes");
const dashboardRoutes = require("./modules/dashboard/dashboard.routes");

const app = express();

// Behind Render/Heroku-style proxies, so rate limits see the real client IP.
app.set("trust proxy", 1);
app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'", ...config.corsOrigins],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
        // Only force HTTPS in production. Otherwise LAN testing over plain http breaks.
        upgradeInsecureRequests: config.isProd ? [] : null,
      },
    },
  })
);
app.use(compression());
app.use(corsMiddleware(config.corsOrigins));
app.use(cookieParser());
// JSON bodies are small now. Files go through multipart uploads only.
app.use(express.json({ limit: "100kb" }));

app.get("/api/health", (_req, res) =>
  res.json({
    ok: true,
    limits: {
      maxUploadMb: Math.round(config.maxUploadBytes / (1024 * 1024)),
      maxSessionMembers: config.maxSessionMembers,
      sessionIdleMinutes: Math.round(config.sessionIdleMs / 60000),
      sharedFileMinutes: Math.round(config.sharedFileTtlMs / 60000),
    },
  })
);

app.use("/api", apiLimiter);
app.use("/api/auth", authRoutes);
app.use("/api/devices", deviceRoutes);
app.use("/api/files", fileRoutes);
app.use("/api/dashboard", dashboardRoutes);

app.use("/api", (_req, _res, next) => next(new AppError(404, "NOT_FOUND", "Route not found.")));

// Serves the React build when it exists (single-service deployment).
const frontendDist = path.resolve(__dirname, "../../frontend/dist");
if (fs.existsSync(frontendDist)) {
  app.use(express.static(frontendDist, { index: false }));
  app.use((req, res, next) => {
    if (req.method !== "GET" || req.path.startsWith("/api/")) return next();
    res.sendFile(path.join(frontendDist, "index.html"));
  });
}

app.use(errorHandler);

module.exports = app;
