const { recordAudit } = require("../src/audit");

test("writes audit records with parameterized values", async () => {
  const pool = { query: jest.fn().mockResolvedValue({ rowCount: 1 }) };

  await recordAudit(pool, {
    userId: 7,
    action: "LOGIN",
    success: false,
    reason: "Invalid credentials",
  });

  expect(pool.query).toHaveBeenCalledWith(
    expect.stringContaining("INSERT INTO audit_log"),
    [7, "LOGIN", false, "Invalid credentials", null]
  );
});