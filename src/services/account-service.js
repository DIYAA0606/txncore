const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const Joi = require("joi");
const crypto = require("crypto");

const pool = require("../db");
const { signToken, requireAuth } = require("../authMiddleware");
const { logger, requestLogger } = require("../logger");
const errorHandler = require("../middleware/errorHandler");
const healthHandler = require("../health");
const { validateEnvironment } = require("../startup");
const { recordAudit } = require("../audit");
const { getAccountCache, setAccountCache } = require("../redis");

const app = express();
app.use(express.json());
app.use(helmet()); // sets secure HTTP headers (JD: "secure coding practices")
app.use(requestLogger("account-service"));

// Basic brute-force protection on auth endpoints
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 20 });

const registerSchema = Joi.object({
  username: Joi.string().pattern(/^[A-Za-z0-9_]+$/).min(3).max(30).required(),
  password: Joi.string().min(8).required(),
});

const loginSchema = Joi.object({
  username: Joi.string().required(),
  password: Joi.string().required(),
});

// POST /auth/register
app.post("/auth/register", authLimiter, async (req, res, next) => {
  const { error, value } = registerSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.details[0].message });

  const { username, password } = value;
  const passwordHash = await bcrypt.hash(password, 12);

  try {
    const result = await pool.query(
      "INSERT INTO users (username, password_hash) VALUES ($1, $2) RETURNING id, username",
      [username, passwordHash]
    );
    const user = result.rows[0];

    // Auto-provision an account with a randomly generated account number
    const accountNumber = crypto.randomBytes(6).toString("hex").toUpperCase();
    await pool.query(
      "INSERT INTO accounts (user_id, account_number, balance_cents) VALUES ($1, $2, $3)",
      [user.id, accountNumber, 0]
    );

    return res.status(201).json({ user, token: signToken(user) });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "Username already taken" });
    }
    logger.error({ err, requestId: req.requestId }, "registration failed");
    return next(err);
  }
});

// POST /auth/login
app.post("/auth/login", authLimiter, async (req, res, next) => {
  const { error, value } = loginSchema.validate(req.body);
  if (error) return res.status(400).json({ error: error.details[0].message });

  const { username, password } = value;
  try {
    const result = await pool.query(
      "SELECT id, username, password_hash FROM users WHERE username = $1",
      [username]
    );
    const user = result.rows[0];

  // Constant-shape response whether user exists or not, to avoid
  // user-enumeration via response differences (secure coding practice).
    if (!user || !(await bcrypt.compare(password, user.password_hash))) {
      await recordAudit(pool, { userId: user?.id, action: "LOGIN", success: false, reason: "Invalid credentials" });
      return res.status(401).json({ error: "Invalid credentials" });
    }

    await recordAudit(pool, { userId: user.id, action: "LOGIN", success: true });

    return res.json({
      token: signToken(user),
      user: { id: user.id, username: user.username },
    });
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "login failed");
    return next(err);
  }
});

// GET /accounts/me — list the authenticated user's accounts
app.get("/accounts/me", requireAuth, async (req, res) => {
  const result = await pool.query(
    "SELECT id, account_number, balance_cents, created_at FROM accounts WHERE user_id = $1",
    [req.user.sub]
  );
  const accounts = result.rows.map((account) => ({
    ...account,
    balance_cents: Number(account.balance_cents),
  }));
  return res.json({ accounts });
});

// GET /accounts/by-number/:accountNumber — lookup account details (for transfers)
app.get("/accounts/by-number/:accountNumber", requireAuth, async (req, res, next) => {
  try {
    const result = await pool.query(
      "SELECT id, account_number FROM accounts WHERE account_number = $1",
      [req.params.accountNumber.toUpperCase()]
    );
    const account = result.rows[0];
    if (!account) return res.status(404).json({ error: "Account not found" });
    return res.json({ account });
  } catch (err) {
    return next(err);
  }
});

// GET /accounts/:id — fetch a single account (must be owned by caller)
app.get("/accounts/:id", requireAuth, async (req, res, next) => {
  try {
    const accountId = Number(req.params.id);
    if (!accountId) return res.status(400).json({ error: "Invalid account ID" });

    // Check Redis cache first
    const cached = await getAccountCache(accountId);
    if (cached) {
      if (cached.user_id !== req.user.sub) {
        return res.status(403).json({ error: "Forbidden" });
      }
      return res.json({ account: { ...cached, balance_cents: Number(cached.balance_cents) }, cached: true });
    }

    const result = await pool.query(
      "SELECT id, user_id, account_number, balance_cents, version, created_at FROM accounts WHERE id = $1",
      [accountId]
    );
    const account = result.rows[0];
    if (!account) return res.status(404).json({ error: "Account not found" });
    if (account.user_id !== req.user.sub) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const formatted = {
      id: account.id,
      user_id: account.user_id,
      account_number: account.account_number,
      balance_cents: Number(account.balance_cents),
      version: account.version,
      created_at: account.created_at,
    };
    await setAccountCache(accountId, formatted, 300);

    return res.json({ account: formatted });
  } catch (err) {
    logger.error({ err, requestId: req.requestId }, "failed to fetch account");
    return next(err);
  }
});

app.get("/health", healthHandler("account-service", pool));
app.use(errorHandler);

const PORT = process.env.ACCOUNT_SERVICE_PORT;
if (require.main === module) {
  try {
    validateEnvironment("account-service", ["DATABASE_URL", "JWT_SECRET", "ACCOUNT_SERVICE_PORT"]);
    app.listen(PORT, () => logger.info({ port: PORT }, "account-service listening"));
  } catch (err) {
    logger.fatal({ err }, err.message);
    process.exit(1);
  }
}

module.exports = app;
