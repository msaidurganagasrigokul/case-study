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
ownerOnly.put('/:id', requireOwner); 
ownerOnly.delete('/:id', requireOwner); 

// Apply middleware in order: logging → JSON parsing → static files
app.use(requestLogger); 
app.use(express.json()); 
app.use(express.static(path.join(__dirname, '..', 'public'))); /

// Health check endpoint (no auth required, used by monitoring systems)
app.get('/health', (req, res) => {
  res.json({ status: 'ok', timestamp: new Date().toISOString() });
});


app.use('/api/auth', authRoutes);

// File routes require authentication + ownership check for modify operations
app.use('/api/files', authenticate, ownerOnly, fileRoutes);


app.use(notFound);
app.use(errorHandler);
module.exports = app;

