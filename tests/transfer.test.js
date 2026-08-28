/**
 * Integration tests for the transfer flow, including the test that matters
 * most for this project's story: firing many simultaneous transfers out of
 * the same account and proving the balance never goes negative and every
 * dollar is accounted for.
 *
 * Requires a running Postgres (docker-compose up postgres) and the schema
 * applied. Run with: npm test
 */
const request = require("supertest");
const pool = require("../src/db");
const accountApp = require("../src/services/account-service");
const { app: transactionApp, workerPool } = require("../src/services/transaction-service");
const { closeRedis } = require("../src/redis");

async function registerAndLogin(username) {
  const res = await request(accountApp)
    .post("/auth/register")
    .send({ username, password: "correcthorsebattery" });
  return { token: res.body.token, userId: res.body.user.id };
}

async function getAccountId(token) {
  const res = await request(accountApp)
    .get("/accounts/me")
    .set("Authorization", `Bearer ${token}`);
  return res.body.accounts[0].id;
}

async function fund(accountId, amountCents) {
  await pool.query("UPDATE accounts SET balance_cents = balance_cents + $1 WHERE id = $2", [
    amountCents,
    accountId,
  ]);
}

describe("TxnCore transfer flow", () => {
  afterAll(async () => {
    await workerPool.close();
    await pool.end();
    await closeRedis();
  });

  test("rejects a transfer that would overdraw the account", async () => {
    const sender = await registerAndLogin(`sender_${Date.now()}`);
    const receiver = await registerAndLogin(`receiver_${Date.now()}`);
    const fromId = await getAccountId(sender.token);
    const toId = await getAccountId(receiver.token);

    const res = await request(transactionApp)
      .post("/transactions/transfer")
      .set("Authorization", `Bearer ${sender.token}`)
      .send({ fromAccountId: fromId, toAccountId: toId, amountCents: 500 });

    expect(res.status).toBe(422);
  });

  test("a duplicate idempotency key is applied only once", async () => {
    const sender = await registerAndLogin(`sender_${Date.now()}`);
    const receiver = await registerAndLogin(`receiver_${Date.now()}`);
    const fromId = await getAccountId(sender.token);
    const toId = await getAccountId(receiver.token);
    await fund(fromId, 10000);

    const key = `idem-${Date.now()}`;
    const payload = { fromAccountId: fromId, toAccountId: toId, amountCents: 1000, idempotencyKey: key };

    const first = await request(transactionApp)
      .post("/transactions/transfer")
      .set("Authorization", `Bearer ${sender.token}`)
      .send(payload);
    const second = await request(transactionApp)
      .post("/transactions/transfer")
      .set("Authorization", `Bearer ${sender.token}`)
      .send(payload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(201);
    expect(second.body.deduplicated).toBe(true);

    const senderAccount = await request(accountApp)
      .get(`/accounts/${fromId}`)
      .set("Authorization", `Bearer ${sender.token}`);
    // Only ONE deduction of 1000 should have been applied, not two.
    expect(senderAccount.body.account.balance_cents).toBe(9000);
  });

  test("concurrent transfers never overdraw the account (race-condition guard)", async () => {
    const sender = await registerAndLogin(`sender_${Date.now()}`);
    const receiver = await registerAndLogin(`receiver_${Date.now()}`);
    const fromId = await getAccountId(sender.token);
    const toId = await getAccountId(receiver.token);

    // Fund with exactly enough for 5 successful transfers of 1000 each.
    await fund(fromId, 5000);

    // Fire 10 concurrent transfers of 1000 each (5000 worth more than the
    // balance can cover). Without correct row-locking, naive concurrent
    // reads-then-writes could let the balance go negative.
    const requests = Array.from({ length: 10 }, () =>
      request(transactionApp)
        .post("/transactions/transfer")
        .set("Authorization", `Bearer ${sender.token}`)
        .send({ fromAccountId: fromId, toAccountId: toId, amountCents: 1000 })
    );

    const results = await Promise.all(requests);
    const successes = results.filter((r) => r.status === 201);
    const rejections = results.filter((r) => r.status === 422);

    expect(successes.length).toBe(5);
    expect(rejections.length).toBe(5);

    const finalAccount = await request(accountApp)
      .get(`/accounts/${fromId}`)
      .set("Authorization", `Bearer ${sender.token}`);
    expect(finalAccount.body.account.balance_cents).toBe(0);
  });
});
