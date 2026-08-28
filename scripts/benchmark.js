const pool = require("../src/db");

async function runBenchmark() {
  const accountsRes = await pool.query("SELECT id FROM accounts ORDER BY id DESC LIMIT 5");

  for (const acct of accountsRes.rows) {
    console.log(`\n================== Account ID: ${acct.id} ==================`);
    const countRes = await pool.query(
      "SELECT count(*) FROM transactions WHERE from_account_id = $1 OR to_account_id = $1",
      [acct.id]
    );
    console.log(`Total transactions for this account: ${countRes.rows[0].count}`);

    const explain = await pool.query(
      `EXPLAIN (ANALYZE, BUFFERS, COSTS)
       SELECT * FROM transactions
       WHERE from_account_id = $1 OR to_account_id = $1
       ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0`,
      [acct.id]
    );
    console.log("Query Plan:");
    explain.rows.forEach((r) => console.log("  " + r["QUERY PLAN"]));
  }

  // Let's test if compound indexes or index scans are utilized
  console.log("\n================== Testing Compound Index ==================");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_txn_from_created ON transactions(from_account_id, created_at DESC, id DESC)");
  await pool.query("CREATE INDEX IF NOT EXISTS idx_txn_to_created ON transactions(to_account_id, created_at DESC, id DESC)");

  const sampleAcct = accountsRes.rows[1].id;
  const explainAfter = await pool.query(
    `EXPLAIN (ANALYZE, BUFFERS, COSTS)
     SELECT * FROM transactions
     WHERE from_account_id = $1 OR to_account_id = $1
     ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET 0`,
    [sampleAcct]
  );
  console.log(`Plan for Account ${sampleAcct} with Compound Indexes:`);
  explainAfter.rows.forEach((r) => console.log("  " + r["QUERY PLAN"]));

  await pool.end();
}

runBenchmark();
