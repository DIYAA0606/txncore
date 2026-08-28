const pool = require("../src/db");
const bcrypt = require("bcryptjs");
const crypto = require("crypto");

async function seedDatabase() {
  console.log("=== Seeding realistic data for EXPLAIN ANALYZE ===");

  const passwordHash = await bcrypt.hash("testpassword123", 10);
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    // Clean existing transactions and accounts to create clean test dataset
    console.log("Creating seed users and accounts...");
    const accountIds = [];

    for (let i = 1; i <= 20; i++) {
      const username = `seed_user_${i}_${Date.now()}`;
      const userRes = await client.query(
        "INSERT INTO users (username, password_hash) VALUES ($1, $2) ON CONFLICT (username) DO NOTHING RETURNING id",
        [username, passwordHash]
      );
      if (userRes.rows[0]) {
        const userId = userRes.rows[0].id;
        const acctNum = crypto.randomBytes(6).toString("hex").toUpperCase();
        const acctRes = await client.query(
          "INSERT INTO accounts (user_id, account_number, balance_cents) VALUES ($1, $2, $3) RETURNING id",
          [userId, acctNum, 1000000] // $10,000.00
        );
        accountIds.push(acctRes.rows[0].id);
      }
    }

    console.log(`Created ${accountIds.length} accounts. Generating 20,000 transactions...`);

    const targetAccount = accountIds[0];
    const otherAccounts = accountIds.slice(1);

    // Batch insert 20,000 transactions
    const batchSize = 1000;
    const totalTransactions = 20000;

    for (let batch = 0; batch < totalTransactions / batchSize; batch++) {
      const values = [];
      const params = [];
      let paramIdx = 1;

      for (let i = 0; i < batchSize; i++) {
        const globalIdx = batch * batchSize + i;
        const isFromTarget = Math.random() > 0.5;
        const otherAcct = otherAccounts[Math.floor(Math.random() * otherAccounts.length)];
        const fromId = isFromTarget ? targetAccount : otherAcct;
        const toId = isFromTarget ? otherAcct : targetAccount;
        const amountCents = Math.floor(Math.random() * 5000) + 100;
        const status = Math.random() > 0.1 ? "COMPLETED" : "FAILED";
        const reason = status === "FAILED" ? "Insufficient funds" : null;
        const idemKey = `seed-txn-${batch}-${i}-${crypto.randomUUID()}`;
        const secondsAgo = globalIdx * 30; // spread over several days

        values.push(`($${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, $${paramIdx++}, now() - make_interval(secs => $${paramIdx++}))`);
        params.push(idemKey, fromId, toId, amountCents, status, reason, secondsAgo);
      }

      const query = `
        INSERT INTO transactions (idempotency_key, from_account_id, to_account_id, amount_cents, status, failure_reason, created_at)
        VALUES ${values.join(", ")}
      `;
      await client.query(query, params);
    }

    await client.query("COMMIT");
    console.log(`Seeded ${totalTransactions} transactions successfully!`);

    // Run ANALYZE to update PostgreSQL optimizer statistics
    await pool.query("ANALYZE transactions;");
    await pool.query("ANALYZE accounts;");

    console.log("\n=== EXPLAIN ANALYZE on Paginated Transaction History Query ===");
    console.log(`Testing Account ID: ${targetAccount}\n`);

    const explainQuery = `
      EXPLAIN (ANALYZE, BUFFERS, COSTS, VERBOSE)
      SELECT * FROM transactions
      WHERE from_account_id = $1 OR to_account_id = $1
      ORDER BY created_at DESC, id DESC
      LIMIT 20 OFFSET 0;
    `;

    const explainResult = await pool.query(explainQuery, [targetAccount]);
    console.log("Execution Plan:\n");
    explainResult.rows.forEach((row) => console.log(row["QUERY PLAN"]));

    const countExplainQuery = `
      EXPLAIN (ANALYZE, BUFFERS, COSTS, VERBOSE)
      SELECT COUNT(*)::integer AS total FROM transactions WHERE from_account_id = $1 OR to_account_id = $1;
    `;
    const countResult = await pool.query(countExplainQuery, [targetAccount]);
    console.log("\nCount Query Plan:\n");
    countResult.rows.forEach((row) => console.log(row["QUERY PLAN"]));

  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Seeding failed:", err);
  } finally {
    client.release();
    await pool.end();
  }
}

seedDatabase();
