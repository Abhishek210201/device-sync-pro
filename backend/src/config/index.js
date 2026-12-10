const { loadEnv, toConfig } = require("./env");

// Validates environment once at startup. The process exits early if config is wrong.
module.exports = toConfig(loadEnv());
