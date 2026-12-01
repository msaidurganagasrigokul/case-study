const AppError = require('../utils/AppError');
const { verifyToken } = require('../utils/jwt');
const files = require('../models/file.model');

// Middleware to verify JWT token from Authorization header and extract user identity
exports.authenticate = (req, res, next) => {
  try {
    const [scheme, token] = (req.headers.authorization || '').split(' '); // Extract Bearer token
    if (scheme !== 'Bearer' || !token) return next(new AppError('Login required: send Authorization: Bearer <token>', 401));
    try {
      // Verify token signature and expiration (throws if invalid)
      const payload = verifyToken(token);
      req.user = { id: payload.sub, username: payload.username }; // Store user info in request
      return next();
    } catch (err) {
      return next(new AppError(err.name === 'TokenExpiredError' ? 'Token expired, please log in again' : 'Invalid token', 401));
    }
  } catch (err) {
    console.error(JSON.stringify({ error: 'Authentication middleware failed', message: err.message }));
    return next(new AppError('Authentication error', 500));
  }
};

// Middleware to verify that authenticated user is the owner of the file being modified
exports.requireOwner = async (req, res, next) => {
  try {
    const file = await files.findById(req.params.id); // Fetch file from database
    if (!file) return next(); // Let controller handle missing files
    if (file.uploaded_by !== req.user.username) { // Check if current user owns the file
      return next(new AppError('Forbidden: you can only edit or delete your own files', 403));
    }
    return next();
  } catch (err) {
    console.error(JSON.stringify({ error: 'Owner check middleware failed', fileId: req.params.id, message: err.message }));
    return next(err);
  }
};

