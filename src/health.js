function healthHandler(service, pool) {
  return async (req, res, next) => {
    if (!pool) {
      return res.json({ service, status: "ok" });
    }
    try {
      await pool.query("SELECT 1");
      return res.json({ service, status: "ok", database: "ok" });
    } catch (err) {
      err.status = 503;
      return next(err);
    }
  };
}

module.exports = healthHandler;