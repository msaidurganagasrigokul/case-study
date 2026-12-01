const app = require('./src/app');
const config = require('./src/config');
const fileModel = require('./src/models/file.model');

try {
  const server = app.listen(config.port, () => {
    console.log(`Server running on http://localhost:${config.port}`);
  });

  // SIGTERM: Graceful shutdown when Docker/Kubernetes/PM2 stops the container (production deployment)
  process.on('SIGTERM', () => {
    console.log('SIGTERM received, shutting down gracefully...');
    // server.close() stops accepting new requests but finishes existing ones
    server.close(() => {
      fileModel.close(); // Close database connection properly to prevent data corruption
      console.log('Server closed');
      process.exit(0); // Exit with success code
    });
    // Force shutdown after 10 seconds to prevent hanging indefinitely
    setTimeout(() => {
      console.error('Forced shutdown');
      process.exit(1);
    }, 10000);
  });

  // SIGINT: Graceful shutdown when user presses Ctrl+C in terminal (development)
  process.on('SIGINT', () => {
    console.log('SIGINT received, shutting down gracefully...');
    // server.close() waits for existing requests to complete before shutting down
    server.close(() => {
      fileModel.close(); // Ensure database is closed before exit to avoid resource leaks
      console.log('Server closed');
      process.exit(0);
    });
    // Prevents infinite hanging if any request is stuck
    setTimeout(() => {
      console.error('Forced shutdown');
      process.exit(1);
    }, 10000);
  });

  // Catch unhandled promise rejections (async errors with missing .catch() or try/catch)
  process.on('unhandledRejection', (reason, promise) => {
    console.error(JSON.stringify({ error: 'Unhandled Rejection', reason, promise: promise.toString() }));
  });

  // Catch uncaught exceptions (synchronous errors that escaped error handlers)
  process.on('uncaughtException', (error) => {
    console.error(JSON.stringify({ error: 'Uncaught Exception', message: error.message, stack: error.stack }));
    fileModel.close(); // Always close database before exiting to prevent data corruption
    process.exit(1); // Exit with error code (server crashed)
  });
} catch (err) {
  console.error(JSON.stringify({ error: 'Server startup failed', message: err.message }));
  process.exit(1); // Exit if server fails to start
}
