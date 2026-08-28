const express = require("express");
const helmet = require("helmet");
const Joi = require("joi");

const pool = require("../db");
const { requireAuth } = require("../authMiddleware");
const { logger, requestLogger } = require("../logger");
const errorHandler = require("../middleware/errorHandler");
const healthHandler = require("../health");
const { validateEnvironment } = require("../startup");

const app = express();
app.use(express.json());
app.use(helmet());
app.use(requestLogger("notification-service"));

const readSchema = Joi.object({ read: Joi.boolean().required() });

app.get("/notifications", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, user_id, message, read, created_at FROM notifications WHERE user_id = $1 ORDER BY created_at DESC, id DESC",
      [req.user.sub]
    );
    return res.json({ notifications: result.rows });
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "notification lookup failed");
    return next(err);
  }
});

app.patch("/notifications/:id", requireAuth, async (req, res, next) => {
  const { error, value } = readSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.details[0].message });
  try {
    const result = await pool.query(
      "UPDATE notifications SET read = $1 WHERE id = $2 AND user_id = $3 RETURNING id, user_id, message, read, created_at",
      [value.read, req.params.id, req.user.sub]
    );
    if (!result.rows[0]) return res.status(404).json({ error: "Notification not found" });
    return res.json({ notification: result.rows[0] });
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "notification update failed");
    return next(err);
  }
});

app.get("/health", healthHandler("notification-service", pool));
app.use(errorHandler);

const PORT = process.env.NOTIFICATION_SERVICE_PORT;
if (require.main === module) {
  try {
    validateEnvironment("notification-service", ["DATABASE_URL", "JWT_SECRET", "NOTIFICATION_SERVICE_PORT"]);
    app.listen(PORT, () => logger.info({ port: PORT }, "notification-service listening"));
  } catch (err) {
    logger.fatal({ err }, err.message);
    process.exit(1);
  }
}

module.exports = app;