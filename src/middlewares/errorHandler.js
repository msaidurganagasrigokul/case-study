const fs = require('fs');
const multer = require('multer');
const AppError = require('../utils/AppError');

exports.notFound = (req, res, next) => {
  try {
    next(new AppError(`Route ${req.method} ${req.originalUrl} not found`, 404));
  } catch (err) {
    console.error(JSON.stringify({ requestId: req.id, error: 'notFound middleware failed', message: err.message }));
    next(err);
  }
};

// eslint-disable-next-line no-unused-vars
exports.errorHandler = (err, req, res, next) => {
  try {
    if (req.file) {
      fs.unlink(req.file.path, (unlinkErr) => {
        if (unlinkErr && unlinkErr.code !== 'ENOENT') {
          console.error(JSON.stringify({ requestId: req.id, warning: 'Failed to delete orphaned upload', error: unlinkErr.message }));
        }
      });
    }

    let status = err.statusCode || err.status || 500; // err.status covers body-parser errors
    let message = err.message;
    if (err instanceof multer.MulterError) status = err.code === 'LIMIT_FILE_SIZE' ? 413 : 400;
    if (err.type === 'entity.parse.failed') message = 'Malformed JSON body';

    if (status >= 500) {
      console.error(JSON.stringify({ requestId: req.id, error: err.message, stack: err.stack }));
      message = process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message; // never leak internals to the client
    }
    res.status(status).json({ success: false, error: { message, details: err.details, requestId: req.id } });
  } catch (handlerErr) {
    console.error(JSON.stringify({ requestId: req.id, error: 'Error handler failed', message: handlerErr.message }));
    res.status(500).json({ success: false, error: { message: 'Internal server error', requestId: req.id } });
  }
};
