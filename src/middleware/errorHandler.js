function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  const status = err.status || err.statusCode || 500;
  const message = status >= 500 ? "Internal server error" : err.message;
  return res.status(status).json({ error: message, requestId: req.requestId });
}

module.exports = errorHandler;