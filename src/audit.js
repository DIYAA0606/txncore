async function recordAudit(pool, { userId = null, action, success, reason = null, transactionId = null }) {
  await pool.query(
    "INSERT INTO audit_log (user_id, action, success, reason, transaction_id) VALUES ($1, $2, $3, $4, $5)",
    [userId, action, success, reason, transactionId]
  );
}

module.exports = { recordAudit };