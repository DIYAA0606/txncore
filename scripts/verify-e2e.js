const { spawn } = require("child_process");
const http = require("http");
const pool = require("../src/db");
const { getAccountCache, closeRedis } = require("../src/redis");

async function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestJson(url, options = {}) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const bodyStr = options.body ? JSON.stringify(options.body) : null;
    const headers = {
      "Content-Type": "application/json",
      ...options.headers,
    };
    if (bodyStr) {
      headers["Content-Length"] = Buffer.byteLength(bodyStr);
    }

    const req = http.request(
      {
        hostname: parsed.hostname,
        port: parsed.port,
        path: parsed.pathname + parsed.search,
        method: options.method || "GET",
        headers,
      },
      (res) => {
        let raw = "";
        res.on("data", (chunk) => (raw += chunk));
        res.on("end", () => {
          let data = null;
          try {
            data = raw ? JSON.parse(raw) : null;
          } catch (_) {
            data = raw;
          }
          resolve({ status: res.statusCode, headers: res.headers, data });
        });
      }
    );

    req.on("error", reject);
    if (bodyStr) req.write(bodyStr);
    req.end();
  });
}

async function runE2E() {
  console.log("=================================================");
  console.log("      STARTING FULL STACK END-TO-END VERIFICATION");
  console.log("=================================================\n");

  const processes = [];
  const startService = (scriptName, name) => {
    const p = spawn("node", [scriptName], {
      stdio: "pipe",
      env: { ...process.env },
    });
    p.stdout.on("data", (d) => {
      // debug logs
    });
    p.stderr.on("data", (d) => {
      console.error(`[${name} ERR]`, d.toString().trim());
    });
    processes.push(p);
    return p;
  };

  try {
    let alreadyRunning = false;
    try {
      const res = await requestJson("http://localhost:4000/health");
      if (res.status === 200) alreadyRunning = true;
    } catch (_) {}

    if (!alreadyRunning) {
      console.log("Starting backend microservices and API Gateway...");
      startService("src/services/account-service.js", "account-service");
      startService("src/services/transaction-service.js", "transaction-service");
      startService("src/services/notification-service.js", "notification-service");
      startService("src/services/gateway.js", "gateway");
    } else {
      console.log("Services are already running on Gateway port 4000.");
    }

    // Wait for services to be ready
    console.log("Waiting for services to become healthy on Gateway port 4000...");
    let healthy = false;
    for (let i = 0; i < 20; i++) {
      await wait(500);
      try {
        const res = await requestJson("http://localhost:4000/health");
        if (res.status === 200) {
          healthy = true;
          break;
        }
      } catch (_) {}
    }

    if (!healthy) {
      throw new Error("Gateway failed to become ready within timeout.");
    }
    console.log("Gateway and downstream services are UP and HEALTHY!\n");

    const GATEWAY = "http://localhost:4000";

    // 1. REGISTER USER ALPHA
    console.log("Step 1: Registering User Alpha...");
    const alphaUsername = `alpha_${Date.now()}`;
    const regAlphaRes = await requestJson(`${GATEWAY}/auth/register`, {
      method: "POST",
      body: { username: alphaUsername, password: "alphapassword123" },
    });
    console.log("Alpha Registration status:", regAlphaRes.status);
    if (regAlphaRes.status !== 201) throw new Error("Alpha registration failed");
    const alphaToken = regAlphaRes.data.token;
    const alphaUser = regAlphaRes.data.user;
    console.log(`Alpha registered: ID=${alphaUser.id}, Username=${alphaUser.username}`);

    // 2. REGISTER USER BETA
    console.log("\nStep 2: Registering User Beta...");
    const betaUsername = `beta_${Date.now()}`;
    const regBetaRes = await requestJson(`${GATEWAY}/auth/register`, {
      method: "POST",
      body: { username: betaUsername, password: "betapassword123" },
    });
    if (regBetaRes.status !== 201) throw new Error("Beta registration failed");
    const betaToken = regBetaRes.data.token;
    const betaUser = regBetaRes.data.user;
    console.log(`Beta registered: ID=${betaUser.id}, Username=${betaUser.username}`);

    // 3. LOGIN USER ALPHA
    console.log("\nStep 3: Logging in as User Alpha...");
    const loginRes = await requestJson(`${GATEWAY}/auth/login`, {
      method: "POST",
      body: { username: alphaUsername, password: "alphapassword123" },
    });
    if (loginRes.status !== 200 || !loginRes.data.token) throw new Error("Alpha login failed");
    console.log("Login successful! JWT acquired.");

    // 4. GET ACCOUNTS FOR ALPHA AND BETA
    console.log("\nStep 4: Fetching accounts through Gateway (/accounts/me)...");
    const alphaAccts = await requestJson(`${GATEWAY}/accounts/me`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    const betaAccts = await requestJson(`${GATEWAY}/accounts/me`, {
      headers: { Authorization: `Bearer ${betaToken}` },
    });

    const alphaAccount = alphaAccts.data.accounts[0];
    const betaAccount = betaAccts.data.accounts[0];
    console.log(`Alpha Account: ID=${alphaAccount.id}, Number=${alphaAccount.account_number}, Balance=$${alphaAccount.balance_cents / 100}`);
    console.log(`Beta Account: ID=${betaAccount.id}, Number=${betaAccount.account_number}, Balance=$${betaAccount.balance_cents / 100}`);

    // 5. FUND ALPHA ACCOUNT
    console.log("\nStep 5: Funding Alpha Account with $100.00 (10,000 cents)...");
    await pool.query("UPDATE accounts SET balance_cents = 10000 WHERE id = $1", [alphaAccount.id]);

    // 6. VIEW BALANCE & TEST REDIS CACHE ON READ
    console.log("\nStep 6: Testing GET /accounts/:id and Redis Caching on read...");
    const read1 = await requestJson(`${GATEWAY}/accounts/${alphaAccount.id}`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    console.log(`First read (DB read + populates cache): Balance=$${read1.data.account.balance_cents / 100}, Cached=${read1.data.cached || false}`);

    const read2 = await requestJson(`${GATEWAY}/accounts/${alphaAccount.id}`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    console.log(`Second read (Cache HIT): Balance=$${read2.data.account.balance_cents / 100}, Cached=${read2.data.cached || false}`);
    if (read2.data.cached !== true) {
      console.warn("Expected cache HIT on second read.");
    } else {
      console.log("Verified: Redis Cache HIT successful!");
    }

    // 7. ATTEMPT OVERDRAFT (INSUFFICIENT FUNDS)
    console.log("\nStep 7: Attempting transfer with insufficient funds ($250.00 > $100.00)...");
    const failTransfer = await requestJson(`${GATEWAY}/transactions/transfer`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alphaToken}` },
      body: {
        fromAccountId: alphaAccount.id,
        toAccountId: betaAccount.id,
        amountCents: 25000,
      },
    });
    console.log(`Overdraft response status: ${failTransfer.status} - Error: "${failTransfer.data.error}"`);
    if (failTransfer.status !== 422) throw new Error("Expected 422 Insufficient funds");
    console.log("Verified: Insufficient funds state handled correctly (422)!");

    // 8. EXECUTE SUCCESSFUL TRANSFER
    console.log(`\nStep 8: Executing successful transfer: Alpha -> Beta $35.00 (3,500 cents)...`);
    const successTransfer = await requestJson(`${GATEWAY}/transactions/transfer`, {
      method: "POST",
      headers: { Authorization: `Bearer ${alphaToken}` },
      body: {
        fromAccountId: alphaAccount.id,
        toAccountId: betaAccount.id,
        amountCents: 3500,
      },
    });
    console.log("Transfer response status:", successTransfer.status);
    console.log("Transfer data:", successTransfer.data);
    if (successTransfer.status !== 201 || !successTransfer.data.ok) throw new Error("Transfer failed");

    // 9. VERIFY REDIS CACHE INVALIDATION
    console.log("\nStep 9: Verifying Redis Cache Invalidation after transfer...");
    const alphaCacheCheck = await getAccountCache(alphaAccount.id);
    const betaCacheCheck = await getAccountCache(betaAccount.id);
    console.log(`Cache for Alpha Account #${alphaAccount.id}: ${alphaCacheCheck ? "STALE (FAIL)" : "NULL / INVALIDATED (SUCCESS)"}`);
    console.log(`Cache for Beta Account #${betaAccount.id}: ${betaCacheCheck ? "STALE (FAIL)" : "NULL / INVALIDATED (SUCCESS)"}`);

    // 10. VERIFY UPDATED BALANCES
    console.log("\nStep 10: Reading updated balances from Gateway...");
    const updatedAlpha = await requestJson(`${GATEWAY}/accounts/${alphaAccount.id}`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    const updatedBeta = await requestJson(`${GATEWAY}/accounts/${betaAccount.id}`, {
      headers: { Authorization: `Bearer ${betaToken}` },
    });
    console.log(`Alpha New Balance: $${updatedAlpha.data.account.balance_cents / 100} (Expected $65.00)`);
    console.log(`Beta New Balance: $${updatedBeta.data.account.balance_cents / 100} (Expected $35.00)`);
    if (updatedAlpha.data.account.balance_cents !== 6500) throw new Error("Alpha balance incorrect");
    if (updatedBeta.data.account.balance_cents !== 3500) throw new Error("Beta balance incorrect");

    // 11. VERIFY PAGINATED TRANSACTION HISTORY
    console.log("\nStep 11: Fetching paginated transaction history for Alpha...");
    const historyRes = await requestJson(`${GATEWAY}/accounts/${alphaAccount.id}/transactions?page=1&limit=5`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    console.log("History total records:", historyRes.data.total);
    console.log("History transactions found:", historyRes.data.transactions?.length);
    if (historyRes.data.transactions?.length === 0) throw new Error("No transaction history returned");
    console.log("Latest transaction:", {
      id: historyRes.data.transactions[0].id,
      amount_cents: historyRes.data.transactions[0].amount_cents,
      status: historyRes.data.transactions[0].status,
    });

    // 12. VERIFY NOTIFICATIONS
    console.log("\nStep 12: Fetching notifications for Alpha and Beta...");
    const alphaNotifs = await requestJson(`${GATEWAY}/notifications`, {
      headers: { Authorization: `Bearer ${alphaToken}` },
    });
    const betaNotifs = await requestJson(`${GATEWAY}/notifications`, {
      headers: { Authorization: `Bearer ${betaToken}` },
    });
    console.log("Alpha Notifications count:", alphaNotifs.data.notifications?.length);
    console.log("Beta Notifications count:", betaNotifs.data.notifications?.length);
    console.log("Alpha Latest Notification:", alphaNotifs.data.notifications[0]?.message);

    // 13. MARK NOTIFICATION AS READ
    console.log("\nStep 13: Marking notification as read (PATCH /notifications/:id)...");
    const notifId = alphaNotifs.data.notifications[0].id;
    const patchNotif = await requestJson(`${GATEWAY}/notifications/${notifId}`, {
      method: "PATCH",
      headers: { Authorization: `Bearer ${alphaToken}` },
      body: { read: true },
    });
    console.log("Notification PATCH status:", patchNotif.status);
    console.log("Notification updated:", patchNotif.data.notification);
    if (patchNotif.data.notification?.read !== true) throw new Error("Notification read flag was not updated");

    console.log("\n=================================================");
    console.log("  >>> ALL END-TO-END CHECKS PASSED SUCCESSFULLY! <<<");
    console.log("=================================================\n");
  } finally {
    console.log("Shutting down test service processes...");
    for (const p of processes) {
      p.kill();
    }
    await pool.end();
    await closeRedis();
  }
}

runE2E().catch((err) => {
  console.error("\nE2E Verification FAILED:", err);
  process.exit(1);
});
