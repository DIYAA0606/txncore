const Redis = require("ioredis");
const { logger } = require("./logger");
require("dotenv").config();

const REDIS_URL = process.env.REDIS_URL || "redis://localhost:6379";

const redis = new Redis(REDIS_URL, {
  maxRetriesPerRequest: 3,
  retryStrategy(times) {
    if (times > 10) return null; // stop retrying after 10 attempts
    return Math.min(times * 100, 2000);
  },
});

redis.on("connect", () => {
  logger.info({ service: "redis", url: REDIS_URL }, "connected to Redis");
});

redis.on("error", (err) => {
  logger.error({ service: "redis", err: err.message }, "Redis connection error");
});

/**
 * Get account details from Redis cache.
 */
async function getAccountCache(accountId) {
  const key = `account:${accountId}`;
  const data = await redis.get(key);
  if (data) return JSON.parse(data);
  return null;
}

/**
 * Set account details in Redis cache with a TTL (default 300s).
 */
async function setAccountCache(accountId, accountData, ttlSeconds = 300) {
  const key = `account:${accountId}`;
  const serialized = JSON.stringify(accountData);
  await redis.set(key, serialized, "EX", ttlSeconds);
}

/**
 * Invalidate cache entries for one or more account IDs in Redis.
 */
async function invalidateAccountCache(...accountIds) {
  const flatIds = accountIds.flat().filter(Boolean);
  if (flatIds.length === 0) return;

  const keys = flatIds.map((id) => `account:${id}`);
  await redis.del(...keys);
}

/**
 * Clear all cached items in Redis (useful for tests).
 */
async function flushAllCache() {
  await redis.flushdb();
}

/**
 * Disconnect Redis client cleanly.
 */
async function closeRedis() {
  if (redis && redis.status !== "end") {
    try {
      await redis.quit();
    } catch (_) {
      redis.disconnect();
    }
  }
}

module.exports = {
  redis,
  getAccountCache,
  setAccountCache,
  invalidateAccountCache,
  flushAllCache,
  closeRedis,
};
