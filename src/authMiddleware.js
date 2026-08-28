const jwt = require("jsonwebtoken");

const JWT_SECRET = process.env.JWT_SECRET;
const INTERNAL_SERVICE_SECRET = process.env.INTERNAL_SERVICE_SECRET;

function signToken(user) {
  return jwt.sign({ sub: user.id, username: user.username }, JWT_SECRET, {
    expiresIn: "1h",
  });
}

function requireAuth(req, res, next) {
  if (
    INTERNAL_SERVICE_SECRET &&
    req.headers["x-gateway-secret"] === INTERNAL_SERVICE_SECRET &&
    req.headers["x-user-id"]
  ) {
    req.user = { sub: Number(req.headers["x-user-id"]) };
    return next();
  }

  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;

  if (!token) {
    return res.status(401).json({ error: "Missing bearer token" });
  }

  try {
    req.user = jwt.verify(token, JWT_SECRET);
    next();
  } catch (err) {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

module.exports = { signToken, requireAuth, JWT_SECRET };
