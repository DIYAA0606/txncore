const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const http = require("http");

const { requireAuth } = require("../authMiddleware");
const { logger, requestLogger } = require("../logger");
const errorHandler = require("../middleware/errorHandler");
const { validateEnvironment } = require("../startup");

const app = express();
app.use(cors());
app.use(express.json());
app.use(helmet());
app.use(requestLogger("gateway"));

const routes = [
  { prefix: "/auth", target: () => process.env.ACCOUNT_SERVICE_URL, auth: false },
  { prefix: "/accounts/:id/transactions", target: () => process.env.TRANSACTION_SERVICE_URL, auth: true },
  { prefix: "/accounts", target: () => process.env.ACCOUNT_SERVICE_URL, auth: true },
  { prefix: "/transactions", target: () => process.env.TRANSACTION_SERVICE_URL, auth: true },
  { prefix: "/notifications", target: () => process.env.NOTIFICATION_SERVICE_URL, auth: true },
];

function proxy(route) {
  return (req, res, next) => {
    const target = new URL(route.target());
    const headers = { ...req.headers, host: target.host, "x-request-id": req.requestId };
    const body = req.body === undefined ? null : JSON.stringify(req.body);
    if (body !== null) {
      headers["content-length"] = Buffer.byteLength(body);
    }
    if (route.auth) {
      headers["x-gateway-secret"] = process.env.INTERNAL_SERVICE_SECRET;
      headers["x-user-id"] = String(req.user.sub);
    }
    const upstream = http.request({
      hostname: target.hostname,
      port: target.port,
      method: req.method,
      path: req.originalUrl,
      headers,
    }, (response) => {
      res.status(response.statusCode);
      Object.entries(response.headers).forEach(([name, value]) => res.setHeader(name, value));
      response.pipe(res);
    });
    upstream.on("error", next);
    if (body !== null) {
      upstream.end(body);
    } else {
      req.pipe(upstream);
    }
  };
}

for (const route of routes) {
  const middleware = route.auth ? [requireAuth, proxy(route)] : [proxy(route)];
  app.use(route.prefix, ...middleware);
}

app.get("/health", (req, res) => {
  res.json({ service: "gateway", status: "ok" });
});
app.use(errorHandler);

const PORT = process.env.GATEWAY_PORT;
if (require.main === module) {
  try {
    validateEnvironment("gateway", [
      "JWT_SECRET", "INTERNAL_SERVICE_SECRET", "GATEWAY_PORT",
      "ACCOUNT_SERVICE_URL", "TRANSACTION_SERVICE_URL", "NOTIFICATION_SERVICE_URL",
    ]);
    app.listen(PORT, () => logger.info({ port: PORT }, "gateway listening"));
  } catch (err) {
    logger.fatal({ err }, err.message);
    process.exit(1);
  }
}

module.exports = app;