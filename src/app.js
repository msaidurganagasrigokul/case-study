const path = require('path');
const express = require('express');
const requestLogger = require('./middlewares/requestLogger');
const { notFound, errorHandler } = require('./middlewares/errorHandler');
const { authenticate, requireOwner } = require('./middlewares/auth');
const authRoutes = require('./routes/auth.routes');
const fileRoutes = require('./routes/file.routes');

const app = express();

// Router for checking file ownership before multer can write replacement file
const ownerOnly = express.Router();
ownerOnly.put('/:id', requireOwner); // Only owner can rename
ownerOnly.delete('/:id', requireOwner); // Only owner can delete

// Apply middleware in order: logging → JSON parsing → static files
app.use(requestLogger); // Log all requests with unique ID and duration
app.use(express.json()); // Parse incoming JSON requests
app.use(express.static(path.join(__dirname, '..', 'public'))); // Serve static files

// Health check endpoint (no auth required, used by monitoring systems)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});

// Auth routes (register/login) - no authentication required
app.use('/api/auth', authRoutes);

// File routes require authentication + ownership check for modify operations
app.use('/api/files', authenticate, ownerOnly, fileRoutes);

// Catch undefined routes and pass to error handler
app.use(notFound);
// Central error handler for all errors (must be last middleware)
app.use(errorHandler);

module.exports = app;

