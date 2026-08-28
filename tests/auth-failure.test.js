process.env.JWT_SECRET = "test-jwt-secret-for-unit-testing";
process.env.ACCOUNT_SERVICE_PORT = "4001";

const request = require("supertest");
const jwt = require("jsonwebtoken");
const app = require("../src/services/account-service");
const pool = require("../src/db");
const { signToken, requireAuth, JWT_SECRET } = require("../src/authMiddleware");
const { closeRedis } = require("../src/redis");

describe("Auth failure-path and edge-case tests", () => {
  let createdUsername;
  let testUserId;

  beforeAll(async () => {
    createdUsername = `user_fail_${Date.now()}`;
    const res = await request(app)
      .post("/auth/register")
      .send({ username: createdUsername, password: "validpassword123" });
    expect(res.status).toBe(201);
    testUserId = res.body.user.id;
  });

  afterAll(async () => {
    await pool.end();
    await closeRedis();
  });

  test("rejects login with wrong password (401 Invalid credentials) and records audit", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ username: createdUsername, password: "wrongpassword999" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid credentials");

    // Verify audit log has the failed login entry
    const audit = await pool.query(
      "SELECT * FROM audit_log WHERE user_id = $1 AND action = 'LOGIN' AND success = false ORDER BY id DESC LIMIT 1",
      [testUserId]
    );
    expect(audit.rows.length).toBe(1);
    expect(audit.rows[0].reason).toBe("Invalid credentials");
  });

  test("rejects login for non-existent user with same 401 message (anti-enumeration)", async () => {
    const res = await request(app)
      .post("/auth/login")
      .send({ username: `nonexistent_${Date.now()}`, password: "somepassword123" });

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid credentials");
  });

  test("rejects registration with duplicate username (409 Username already taken)", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ username: createdUsername, password: "anotherpassword123" });

    expect(res.status).toBe(409);
    expect(res.body.error).toBe("Username already taken");
  });

  test("rejects registration with invalid username (regex violation)", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ username: "user!@#$%", password: "validpassword123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toBeDefined();
  });

  test("rejects registration with password shorter than 8 characters", async () => {
    const res = await request(app)
      .post("/auth/register")
      .send({ username: `shortpass_${Date.now()}`, password: "123" });

    expect(res.status).toBe(400);
    expect(res.body.error).toContain("length must be at least 8 characters long");
  });

  test("rejects access with an expired JWT token (401)", async () => {
    // Generate token expired 1 hour ago
    const expiredToken = jwt.sign(
      { sub: testUserId, username: createdUsername, exp: Math.floor(Date.now() / 1000) - 3600 },
      JWT_SECRET
    );

    const res = await request(app)
      .get("/accounts/me")
      .set("Authorization", `Bearer ${expiredToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid or expired token");
  });

  test("rejects access with a tampered / invalid signature token (401)", async () => {
    const fakeToken = jwt.sign({ sub: testUserId, username: createdUsername }, "wrong-secret-key");

    const res = await request(app)
      .get("/accounts/me")
      .set("Authorization", `Bearer ${fakeToken}`);

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Invalid or expired token");
  });

  test("rejects access with missing Authorization header (401)", async () => {
    const res = await request(app).get("/accounts/me");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Missing bearer token");
  });

  test("rejects access with malformed Authorization header (no Bearer prefix)", async () => {
    const res = await request(app)
      .get("/accounts/me")
      .set("Authorization", "Basic dXNlcjpwYXNz");

    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Missing bearer token");
  });
});
