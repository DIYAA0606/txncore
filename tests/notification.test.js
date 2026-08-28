process.env.JWT_SECRET = "test-secret";

jest.mock("../src/db", () => ({ query: jest.fn() }));

const request = require("supertest");
const pool = require("../src/db");
const app = require("../src/services/notification-service");
const { signToken } = require("../src/authMiddleware");

describe("notification-service", () => {
  const token = signToken({ id: 7, username: "alice" });

  beforeEach(() => pool.query.mockReset());

  test("lists notifications for the authenticated user", async () => {
    pool.query.mockResolvedValue({ rows: [{ id: 1, user_id: 7, message: "Transfer complete", read: false }] });

    const response = await request(app).get("/notifications").set("Authorization", `Bearer ${token}`);

    expect(response.status).toBe(200);
    expect(response.body.notifications[0].user_id).toBe(7);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("WHERE user_id = $1"), [7]);
  });

  test("marks only an owned notification as read", async () => {
    pool.query.mockResolvedValue({ rows: [{ id: 1, user_id: 7, read: true }] });

    const response = await request(app)
      .patch("/notifications/1")
      .set("Authorization", `Bearer ${token}`)
      .send({ read: true });

    expect(response.status).toBe(200);
    expect(pool.query).toHaveBeenCalledWith(expect.stringContaining("AND user_id = $3"), [true, "1", 7]);
  });

  test("returns 400 when PATCH payload has invalid or non-boolean read field", async () => {
    const response = await request(app)
      .patch("/notifications/1")
      .set("Authorization", `Bearer ${token}`)
      .send({ read: "yes" });

    expect(response.status).toBe(400);
    expect(response.body.error).toBeDefined();
    expect(pool.query).not.toHaveBeenCalled();
  });

  test("returns 400 when PATCH payload is missing the read field", async () => {
    const response = await request(app)
      .patch("/notifications/1")
      .set("Authorization", `Bearer ${token}`)
      .send({});

    expect(response.status).toBe(400);
    expect(response.body.error).toContain('"read" is required');
  });

  test("returns 404 when marking a non-existent or unowned notification", async () => {
    pool.query.mockResolvedValue({ rows: [] });

    const response = await request(app)
      .patch("/notifications/999")
      .set("Authorization", `Bearer ${token}`)
      .send({ read: true });

    expect(response.status).toBe(404);
    expect(response.body.error).toBe("Notification not found");
  });

  test("returns 401 for unauthenticated request to /notifications", async () => {
    const response = await request(app).get("/notifications");
    expect(response.status).toBe(401);
    expect(response.body.error).toBe("Missing bearer token");
  });
});