process.env.JWT_SECRET = "test-secret";

jest.mock("../src/db", () => ({ query: jest.fn() }));
jest.mock("../src/workers/workerPool", () => class {
  close() {}
});

const request = require("supertest");
const pool = require("../src/db");
const { app, workerPool } = require("../src/services/transaction-service");
const { signToken } = require("../src/authMiddleware");
const { closeRedis } = require("../src/redis");

describe("paginated transaction history", () => {
  afterAll(async () => {
    workerPool.close();
    await closeRedis();
  });

  test("returns owner-only results with page metadata", async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ user_id: 7 }] })
      .mockResolvedValueOnce({ rows: [{ id: 12, from_account_id: 9 }] })
      .mockResolvedValueOnce({ rows: [{ total: 4 }] });

    const response = await request(app)
      .get("/accounts/9/transactions?page=2&limit=1")
      .set("Authorization", `Bearer ${signToken({ id: 7, username: "alice" })}`);

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ page: 2, limit: 1, total: 4 });
    expect(response.body.transactions).toHaveLength(1);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("LIMIT $2 OFFSET $3"), ["9", 1, 1]);
  });
});