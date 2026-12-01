const fs = require('fs');
const path = require('path');
const multer = require('multer');
const { randomUUID } = require('crypto');
const config = require('../config');
const AppError = require('../utils/AppError');

try {
  fs.mkdirSync(config.uploadDir, { recursive: true });
} catch (err) {
  console.error(JSON.stringify({ error: 'Failed to create upload directory', message: err.message }));
  throw new Error(`Upload directory creation failed: ${err.message}`);
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, config.uploadDir);
  },
  filename: (req, file, cb) => {
    const filename = `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`;
    cb(null, filename);
  },
});

function fileFilter(req, file, cb) {
  const allowedTypes = ['image/png', 'image/jpeg', 'application/pdf', 'text/plain', 'application/json'];
  if (allowedTypes.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new AppError(`File type ${file.mimetype} is not allowed`, 415));
  }
}

module.exports = multer({ storage, fileFilter, limits: { fileSize: config.maxFileSize, files: 1 } });
