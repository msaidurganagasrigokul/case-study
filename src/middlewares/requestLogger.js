const { randomUUID } = require('crypto');

// Middleware to log all incoming requests and track response time
module.exports = function requestLogger(req, res, next) {
  const start = process.hrtime.bigint(); // Start high-resolution timer (nanoseconds)
  req.id = randomUUID(); // Generate unique ID for request tracking
  res.setHeader('X-Request-Id', req.id); // Send request ID to client for tracing
  
  // Log after response finishes to capture status code and actual duration
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6; // Calculate elapsed time in milliseconds
    console.log(JSON.stringify({
      time: new Date().toISOString(),
      requestId: req.id, // Unique ID for correlating logs
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      durationMs: ms.toFixed(1),
    }));
  });
  next();
};
