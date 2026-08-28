const { Pool } = require("pg");
require("dotenv").config();

// A single pooled connection shared across a service. Pooling matters here:
// each worker thread that processes a transfer borrows a client from this
// pool for the duration of its transaction, so pool size effectively caps
// how many transfers can run truly concurrently against the DB.
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 10,
});

module.exports = pool;
