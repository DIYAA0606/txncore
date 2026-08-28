const pino = require("pino");
const crypto = require("crypto");

const logger = pino({
  level: process.env.LOG_LEVEL || "info",
});

function requestLogger(service) {
  return (req, res, next) => {
    const requestId = req.headers["x-request-id"] || crypto.randomUUID();
    req.requestId = requestId;
    res.setHeader("x-request-id", requestId);
    const startedAt = Date.now();
    res.on("finish", () => {
      logger.info({
        service,
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt,
      }, "request completed");
    });
    next();
  };
}

module.exports = { logger, requestLogger };