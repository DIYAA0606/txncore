const fs = require("fs");
const path = require("path");
const { Client } = require("pg");
require("dotenv").config();

async function initializeDatabase() {
  const schemaPath = path.join(__dirname, "schema.sql");
  const schema = fs.readFileSync(schemaPath, "utf8");
  const client = new Client({ connectionString: process.env.DATABASE_URL });

  await client.connect();
  try {
    await client.query(schema);
    console.log(`Database schema initialized from ${schemaPath}`);
  } finally {
    await client.end();
  }
}

initializeDatabase().catch((error) => {
  console.error("Database schema initialization failed:", error.message);
  process.exitCode = 1;
});
