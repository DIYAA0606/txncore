const { parentPort } = require("worker_threads");
const pool = require("../db");

// A synthetic CPU-bound "risk score" step, representative of the kind of
// work (fraud scoring, encryption, hashing) that justifies doing this
// off the main thread. Kept deterministic and cheap for demo purposes.
function computeRiskScore(amountCents) {
  let x = amountCents;
  for (let i = 0; i < 20000; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
  }
  return x % 100; // 0-99
}

/**
 * Executes a single transfer atomically and safely under concurrency.
 *
 * Concurrency-safety strategy:
 *  - Wrap the whole operation in a DB transaction (BEGIN/COMMIT/ROLLBACK).
 *  - Lock both the sender and receiver rows with SELECT ... FOR UPDATE,
 *    always locking the LOWER account id first. Fixed lock ordering across
 *    all concurrent transfers is what prevents deadlocks when transfer A
 *    goes acct 5 -> acct 9 while transfer B goes acct 9 -> acct 5 at the
 *    same time.
 *  - Re-check the sender's balance AFTER acquiring the lock (not before),
 *    so a balance read from before the lock can't be used to authorize a
 *    transfer that would overdraw the account.
 *  - Use the idempotency_key unique constraint so a retried/duplicate
 *    request can never be applied twice.
 */
async function processTransfer({ fromAccountId, toAccountId, amountCents, idempotencyKey, userId }) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const existing = await client.query(
      "SELECT id, status FROM transactions WHERE idempotency_key = $1",
      [idempotencyKey]
    );
    if (existing.rows.length > 0) {
      await client.query("COMMIT");
      return { ok: true, deduplicated: true, transaction: existing.rows[0] };
    }

    const [firstId, secondId] =
      fromAccountId < toAccountId
        ? [fromAccountId, toAccountId]
        : [toAccountId, fromAccountId];

    await client.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [firstId]);
    await client.query("SELECT id FROM accounts WHERE id = $1 FOR UPDATE", [secondId]);

    const senderRes = await client.query(
      "SELECT balance_cents FROM accounts WHERE id = $1",
      [fromAccountId]
    );
    const sender = senderRes.rows[0];

    if (!sender) throw Object.assign(new Error("Sender account not found"), { code: "NOT_FOUND" });
    if (sender.balance_cents < amountCents) {
      const txnRes = await client.query(
        `INSERT INTO transactions
           (idempotency_key, from_account_id, to_account_id, amount_cents, status, failure_reason)
         VALUES ($1, $2, $3, $4, 'FAILED', 'Insufficient funds')
         RETURNING id, status`,
        [idempotencyKey, fromAccountId, toAccountId, amountCents]
      );
      await client.query(
        "INSERT INTO audit_log (user_id, action, success, reason, transaction_id) VALUES ($1, 'TRANSFER', false, 'Insufficient funds', $2)",
        [userId, txnRes.rows[0].id]
      );
      await client.query("COMMIT");
      return { ok: false, reason: "INSUFFICIENT_FUNDS", transaction: txnRes.rows[0] };
    }

    await client.query(
      "UPDATE accounts SET balance_cents = balance_cents - $1, version = version + 1 WHERE id = $2",
      [amountCents, fromAccountId]
    );
    await client.query(
      "UPDATE accounts SET balance_cents = balance_cents + $1, version = version + 1 WHERE id = $2",
      [amountCents, toAccountId]
    );

    const txnRes = await client.query(
      `INSERT INTO transactions
         (idempotency_key, from_account_id, to_account_id, amount_cents, status, completed_at)
       VALUES ($1, $2, $3, $4, 'COMPLETED', now())
       RETURNING id, status`,
      [idempotencyKey, fromAccountId, toAccountId, amountCents]
    );

    await client.query(
      `INSERT INTO notifications (user_id, message)
       SELECT user_id, $1 FROM accounts WHERE id IN ($2, $3)`,
      [`Transfer of ${amountCents} cents completed`, fromAccountId, toAccountId]
    );
    await client.query(
      "INSERT INTO audit_log (user_id, action, success, reason, transaction_id) VALUES ($1, 'TRANSFER', true, NULL, $2)",
      [userId, txnRes.rows[0].id]
    );

    await client.query("COMMIT");

    const riskScore = computeRiskScore(amountCents); // off-main-thread CPU work
    return { ok: true, transaction: txnRes.rows[0], riskScore };
  } catch (err) {
    await client.query("ROLLBACK");
    await pool.query(
      "INSERT INTO audit_log (user_id, action, success, reason) VALUES ($1, 'TRANSFER', false, $2)",
      [userId, err.message]
    ).catch(() => {});
    return { ok: false, reason: err.code || "ERROR", message: err.message };
  } finally {
    client.release();
  }
}

parentPort.on("message", async (payload) => {
  const result = await processTransfer(payload);
  parentPort.postMessage(result);
});
