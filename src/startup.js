require("dotenv").config();

const INSECURE_SECRET_PATTERNS = [
  "replace-this-",
  "change-me",
  "development",
  "123456",
  "admin",
  "dev-secret",
  "default-secret",
  "your-secret-here",
  "example",
];

function validateEnvironment(service, required = []) {
  const missing = [];
  const insecure = [];

  for (const name of required) {
    const value = process.env[name];
    if (!value || value.trim() === "") {
      missing.push(name);
      continue;
    }

    if (value.startsWith("replace-this-with-a-long-random-")) {
      missing.push(`${name} (placeholder not configured)`);
      continue;
    }

    // In production, enforce strict secret rules
    if (process.env.NODE_ENV === "production") {
      if (name === "JWT_SECRET" || name === "INTERNAL_SERVICE_SECRET") {
        if (value.length < 32) {
          insecure.push(`${name} must be at least 32 characters long in production`);
        }
        const lower = value.toLowerCase();
        for (const pattern of INSECURE_SECRET_PATTERNS) {
          if (lower.includes(pattern)) {
            insecure.push(`${name} contains insecure dev keyword "${pattern}" in production`);
            break;
          }
        }
      }
    }
  }

  const errors = [];
  if (missing.length > 0) {
    errors.push(`Missing required variables: ${missing.join(", ")}`);
  }
  if (insecure.length > 0) {
    errors.push(`Insecure production secrets: ${insecure.join("; ")}`);
  }

  if (errors.length > 0) {
    throw new Error(`${service} cannot start. ${errors.join(". ")}`);
  }
}

module.exports = { validateEnvironment };