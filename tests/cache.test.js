process.env.JWT_SECRET = "test-cache-secret";
process.env.ACCOUNT_SERVICE_PORT = "4001";
process.env.TRANSACTION_SERVICE_PORT = "4002";

const request = require("supertest");
const pool = require("../src/db");
const accountApp = require("../src/services/account-service");
const { app: transactionApp, workerPool } = require("../src/services/transaction-service");
const { getAccountCache, setAccountCache, invalidateAccountCache, flushAllCache, closeRedis } = require("../src/redis");

async function registerUser(username) {
  const res = await request(accountApp)
    .post("/auth/register")
    .send({ username, password: "password12345" });
  return { token: res.body.token, user: res.body.user };
}

async function getAccount(token) {
  const res = await request(accountApp)
    .get("/accounts/me")
    .set("Authorization", `Bearer ${token}`);
  return res.body.accounts[0];
}

async function fund(accountId, amountCents) {
  await pool.query("UPDATE accounts SET balance_cents = balance_cents + $1 WHERE id = $2", [
    amountCents,
    accountId,
  ]);
  // Manual funding updates DB directly
}

describe("Redis / Account Balance Caching & Invalidation Flow", () => {
  let sender, receiver;
  let senderAccount, receiverAccount;

  beforeAll(async () => {
    await flushAllCache();

    sender = await registerUser(`cache_sender_${Date.now()}`);
    receiver = await registerUser(`cache_receiver_${Date.now()}`);

    senderAccount = await getAccount(sender.token);
    receiverAccount = await getAccount(receiver.token);

    await fund(senderAccount.id, 5000); // $50.00
  });

  afterAll(async () => {
    await workerPool.close();
    await flushAllCache();
    await pool.end();
    await closeRedis();
  });

  test("caches account on first read and hits cache on second read", async () => {
    // 1. Ensure cache is empty for sender
    await invalidateAccountCache(senderAccount.id);
    expect(await getAccountCache(senderAccount.id)).toBeNull();

    // 2. First read: fetches from DB and populates cache
    const res1 = await request(accountApp)
      .get(`/accounts/${senderAccount.id}`)
      .set("Authorization", `Bearer ${sender.token}`);

    expect(res1.status).toBe(200);
    expect(res1.body.account.balance_cents).toBe(5000);
    expect(res1.body.cached).toBeUndefined();

    // 3. Verify it is now in cache
    const cachedData = await getAccountCache(senderAccount.id);
    expect(cachedData).not.toBeNull();
    expect(cachedData.balance_cents).toBe(5000);

    // 4. Second read: served from cache
    const res2 = await request(accountApp)
      .get(`/accounts/${senderAccount.id}`)
      .set("Authorization", `Bearer ${sender.token}`);

    expect(res2.status).toBe(200);
    expect(res2.body.account.balance_cents).toBe(5000);
    expect(res2.body.cached).toBe(true);
  });

  test("transfer immediately invalidates both sender and receiver cache entries", async () => {
    // 1. Ensure both accounts are warm in cache
    await request(accountApp)
      .get(`/accounts/${senderAccount.id}`)
      .set("Authorization", `Bearer ${sender.token}`);
    await request(accountApp)
      .get(`/accounts/${receiverAccount.id}`)
      .set("Authorization", `Bearer ${receiver.token}`);

    expect(await getAccountCache(senderAccount.id)).not.toBeNull();
    expect(await getAccountCache(receiverAccount.id)).not.toBeNull();

    // 2. Execute transfer: sender -> receiver $20.00 (2000 cents)
    const transferRes = await request(transactionApp)
      .post("/transactions/transfer")
      .set("Authorization", `Bearer ${sender.token}`)
      .send({
        fromAccountId: senderAccount.id,
        toAccountId: receiverAccount.id,
        amountCents: 2000,
      });

    expect(transferRes.status).toBe(201);
    expect(transferRes.body.ok).toBe(true);

    // 3. Confirm both cache entries were immediately purged
    expect(await getAccountCache(senderAccount.id)).toBeNull();
    expect(await getAccountCache(receiverAccount.id)).toBeNull();

    // 4. Next read retrieves fresh balance from DB and re-caches
    const freshSender = await request(accountApp)
      .get(`/accounts/${senderAccount.id}`)
      .set("Authorization", `Bearer ${sender.token}`);

    expect(freshSender.status).toBe(200);
    expect(freshSender.body.account.balance_cents).toBe(3000); // $30.00 left
    expect(freshSender.body.cached).toBeUndefined(); // Fresh DB read

    const freshReceiver = await request(accountApp)
      .get(`/accounts/${receiverAccount.id}`)
      .set("Authorization", `Bearer ${receiver.token}`);

    expect(freshReceiver.status).toBe(200);
    expect(freshReceiver.body.account.balance_cents).toBe(2000); // $20.00 received
    expect(freshReceiver.body.cached).toBeUndefined(); // Fresh DB read
  });
});
