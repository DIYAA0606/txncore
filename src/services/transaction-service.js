const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const Joi = require("joi");
const crypto = require("crypto");

const pool = require("../db");
const { requireAuth } = require("../authMiddleware");
const WorkerPool = require("../workers/workerPool");
const { logger, requestLogger } = require("../logger");
const errorHandler = require("../middleware/errorHandler");
const healthHandler = require("../health");
const { validateEnvironment } = require("../startup");
const { recordAudit } = require("../audit");
const { invalidateAccountCache } = require("../redis");

const app = express();
app.use(express.json());
app.use(helmet());
app.use(requestLogger("transaction-service"));

const transferLimiter = rateLimit({ windowMs: 60 * 1000, max: 30 });

const pool_size = Number(process.env.WORKER_POOL_SIZE || 4);
const workerPool = new WorkerPool(pool_size);

const transferSchema = Joi.object({
  fromAccountId: Joi.number().integer().positive().required(),
  toAccountId: Joi.number().integer().positive().required(),
  amountCents: Joi.number().integer().positive().required(),
  idempotencyKey: Joi.string().max(64).optional(),
});

// Ensures the caller actually owns the source account before we let a
// worker thread touch it — authorization check lives on the API side,
// data-integrity check (balance/lock) lives in the worker.
async function assertOwnership(userId, accountId) {
  const result = await pool.query("SELECT user_id FROM accounts WHERE id = $1", [accountId]);
  const account = result.rows[0];
  if (!account) return { ok: false, status: 404, error: "Account not found" };
  if (account.user_id !== userId) return { ok: false, status: 403, error: "Forbidden" };
  return { ok: true };
}

// POST /transactions/transfer
app.post("/transactions/transfer", requireAuth, transferLimiter, async (req, res, next) => {
  const { error, value } = transferSchema.validate(req.body);
  if (error) {
    await recordAudit(pool, { userId: req.user.sub, action: "TRANSFER", success: false, reason: error.details[0].message }).catch(() => {});
    return res.status(400).json({ error: error.details[0].message });
  }

  const { fromAccountId, toAccountId, amountCents } = value;
  const idempotencyKey = value.idempotencyKey || crypto.randomUUID();

  if (fromAccountId === toAccountId) {
    await recordAudit(pool, { userId: req.user.sub, action: "TRANSFER", success: false, reason: "Cannot transfer to the same account" }).catch(() => {});
    return res.status(400).json({ error: "Cannot transfer to the same account" });
  }

  const ownership = await assertOwnership(req.user.sub, fromAccountId);
  if (!ownership.ok) {
    await recordAudit(pool, { userId: req.user.sub, action: "TRANSFER", success: false, reason: ownership.error }).catch(() => {});
    return res.status(ownership.status).json({ error: ownership.error });
  }

  try {
    const result = await workerPool.runTransfer({
      fromAccountId,
      toAccountId,
      amountCents,
      idempotencyKey,
      userId: req.user.sub,
    });

    if (!result.ok && result.reason === "INSUFFICIENT_FUNDS") {
      return res.status(422).json({ error: "Insufficient funds", transaction: result.transaction });
    }
    if (!result.ok) {
      return res.status(500).json({ error: result.message || "Transfer failed" });
    }

    // Invalidate Redis cache for both accounts immediately
    await invalidateAccountCache(fromAccountId, toAccountId).catch((cacheErr) => {
      logger.warn({ cacheErr: cacheErr.message }, "Failed to invalidate cache after transfer");
    });

    return res.status(201).json(result);
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "transfer failed");
    return next(err);
  }
});

// GET /transactions/:id
app.get("/transactions/:id", requireAuth, async (req, res) => {
  const result = await pool.query("SELECT * FROM transactions WHERE id = $1", [req.params.id]);
  const txn = result.rows[0];
  if (!txn) return res.status(404).json({ error: "Transaction not found" });
  return res.json({ transaction: txn });
});

app.get("/accounts/:id/transactions", requireAuth, async (req, res, next) => {
  try {
    const page = Math.max(Number.parseInt(req.query.page, 10) || 1, 1);
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 100);
    const account = await pool.query("SELECT user_id FROM accounts WHERE id = $1", [req.params.id]);
    if (!account.rows[0]) return res.status(404).json({ error: "Account not found" });
    if (account.rows[0].user_id !== req.user.sub) return res.status(403).json({ error: "Forbidden" });
    const offset = (page - 1) * limit;
    const [rows, count] = await Promise.all([
      pool.query(
        `SELECT * FROM transactions
         WHERE from_account_id = $1 OR to_account_id = $1
         ORDER BY created_at DESC, id DESC LIMIT $2 OFFSET $3`,
        [req.params.id, limit, offset]
      ),
      pool.query(
        "SELECT COUNT(*)::integer AS total FROM transactions WHERE from_account_id = $1 OR to_account_id = $1",
        [req.params.id]
      ),
    ]);
    return res.json({ transactions: rows.rows, page, limit, total: count.rows[0].total });
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "history lookup failed");
    return next(err);
  }
});

app.get("/health", healthHandler("transaction-service", pool));
app.use(errorHandler);

const PORT = process.env.TRANSACTION_SERVICE_PORT;
if (require.main === module) {
  try {
    validateEnvironment("transaction-service", ["DATABASE_URL", "JWT_SECRET", "TRANSACTION_SERVICE_PORT", "WORKER_POOL_SIZE"]);
    app.listen(PORT, () => logger.info({ port: PORT, workerPoolSize: pool_size }, "transaction-service listening"));
  } catch (err) {
    logger.fatal({ err }, err.message);
    process.exit(1);
  }
}

module.exports = { app, workerPool };
