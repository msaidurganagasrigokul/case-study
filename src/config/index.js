const path = require('path');
const ROOT = path.resolve(__dirname, '../..');
require('dotenv').config();

const config = {
  port: process.env.PORT || 3000,
  uploadDir: path.join(ROOT, 'uploads'),
  databaseFile: process.env.DATABASE_FILE ? path.resolve(process.env.DATABASE_FILE) : path.join(ROOT, 'data', 'metadata.sqlite'),
  maxFileSize: 5 * 1024 * 1024,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '1h',
};

if (!config.jwtSecret) {
  console.warn('WARNING: JWT_SECRET not configured. Add it to .env file or set the JWT_SECRET environment variable.');
}

module.exports = config;
