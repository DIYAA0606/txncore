process.env.JWT_SECRET = "test-gateway-secret-for-tests";
process.env.INTERNAL_SERVICE_SECRET = "test-internal-secret-999";
process.env.GATEWAY_PORT = "4000";

const http = require("http");
const request = require("supertest");
const { signToken } = require("../src/authMiddleware");

describe("API Gateway Routing & Authentication Tests", () => {
  let gatewayApp;
  let mockAccountServer, mockTransactionServer, mockNotificationServer;
  let accountPort, transactionPort, notificationPort;
  let lastAccountReq = null;
  let lastTransactionReq = null;
  let lastNotificationReq = null;

  beforeAll(async () => {
    // 1. Start mock Account Service
    await new Promise((resolve) => {
      mockAccountServer = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          lastAccountReq = {
            url: req.url,
            method: req.method,
            headers: req.headers,
            body: body ? JSON.parse(body) : null,
          };
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ service: "account-service", ok: true }));
        });
      });
      mockAccountServer.listen(0, () => {
        accountPort = mockAccountServer.address().port;
        process.env.ACCOUNT_SERVICE_URL = `http://127.0.0.1:${accountPort}`;
        resolve();
      });
    });

    // 2. Start mock Transaction Service
    await new Promise((resolve) => {
      mockTransactionServer = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          lastTransactionReq = {
            url: req.url,
            method: req.method,
            headers: req.headers,
            body: body ? JSON.parse(body) : null,
          };
          res.writeHead(201, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ service: "transaction-service", ok: true }));
        });
      });
      mockTransactionServer.listen(0, () => {
        transactionPort = mockTransactionServer.address().port;
        process.env.TRANSACTION_SERVICE_URL = `http://127.0.0.1:${transactionPort}`;
        resolve();
      });
    });

    // 3. Start mock Notification Service
    await new Promise((resolve) => {
      mockNotificationServer = http.createServer((req, res) => {
        let body = "";
        req.on("data", (chunk) => (body += chunk));
        req.on("end", () => {
          lastNotificationReq = {
            url: req.url,
            method: req.method,
            headers: req.headers,
            body: body ? JSON.parse(body) : null,
          };
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ service: "notification-service", ok: true }));
        });
      });
      mockNotificationServer.listen(0, () => {
        notificationPort = mockNotificationServer.address().port;
        process.env.NOTIFICATION_SERVICE_URL = `http://127.0.0.1:${notificationPort}`;
        resolve();
      });
    });

    // Require gateway app after env vars are populated
    gatewayApp = require("../src/services/gateway");
  });

  afterAll(async () => {
    await new Promise((resolve) => mockAccountServer.close(resolve));
    await new Promise((resolve) => mockTransactionServer.close(resolve));
    await new Promise((resolve) => mockNotificationServer.close(resolve));
  });

  beforeEach(() => {
    lastAccountReq = null;
    lastTransactionReq = null;
    lastNotificationReq = null;
  });

  test("routes unauthenticated /auth/login to Account Service without auth headers", async () => {
    const payload = { username: "alice", password: "password123" };
    const res = await request(gatewayApp)
      .post("/auth/login")
      .send(payload);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ service: "account-service", ok: true });
    expect(lastAccountReq).not.toBeNull();
    expect(lastAccountReq.url).toBe("/auth/login");
    expect(lastAccountReq.headers["x-gateway-secret"]).toBeUndefined();
    expect(lastAccountReq.body).toEqual(payload);
  });

  test("blocks unauthenticated access to protected route /accounts/me", async () => {
    const res = await request(gatewayApp).get("/accounts/me");
    expect(res.status).toBe(401);
    expect(res.body.error).toBe("Missing bearer token");
    expect(lastAccountReq).toBeNull();
  });

  test("routes authenticated /accounts/me to Account Service with injected internal headers", async () => {
    const token = signToken({ id: 42, username: "bob" });
    const res = await request(gatewayApp)
      .get("/accounts/me")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(lastAccountReq).not.toBeNull();
    expect(lastAccountReq.url).toBe("/accounts/me");
    expect(lastAccountReq.headers["x-gateway-secret"]).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(lastAccountReq.headers["x-user-id"]).toBe("42");
    expect(lastAccountReq.headers["x-request-id"]).toBeDefined();
  });

  test("routes authenticated /transactions/transfer to Transaction Service", async () => {
    const token = signToken({ id: 42, username: "bob" });
    const transferBody = { fromAccountId: 1, toAccountId: 2, amountCents: 500 };

    const res = await request(gatewayApp)
      .post("/transactions/transfer")
      .set("Authorization", `Bearer ${token}`)
      .send(transferBody);

    expect(res.status).toBe(201);
    expect(lastTransactionReq).not.toBeNull();
    expect(lastTransactionReq.url).toBe("/transactions/transfer");
    expect(lastTransactionReq.headers["x-gateway-secret"]).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(lastTransactionReq.headers["x-user-id"]).toBe("42");
    expect(lastTransactionReq.body).toEqual(transferBody);
  });

  test("routes authenticated /accounts/:id/transactions to Transaction Service", async () => {
    const token = signToken({ id: 42, username: "bob" });

    const res = await request(gatewayApp)
      .get("/accounts/15/transactions?page=1&limit=5")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(201);
    expect(lastTransactionReq).not.toBeNull();
    expect(lastTransactionReq.url).toBe("/accounts/15/transactions?page=1&limit=5");
    expect(lastTransactionReq.headers["x-gateway-secret"]).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(lastTransactionReq.headers["x-user-id"]).toBe("42");
  });

  test("routes authenticated /notifications to Notification Service", async () => {
    const token = signToken({ id: 42, username: "bob" });

    const res = await request(gatewayApp)
      .get("/notifications")
      .set("Authorization", `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(lastNotificationReq).not.toBeNull();
    expect(lastNotificationReq.url).toBe("/notifications");
    expect(lastNotificationReq.headers["x-gateway-secret"]).toBe(process.env.INTERNAL_SERVICE_SECRET);
    expect(lastNotificationReq.headers["x-user-id"]).toBe("42");
  });

  test("GET /health returns 200 ok status without database dependency", async () => {
    const res = await request(gatewayApp).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ service: "gateway", status: "ok" });
  });
});
