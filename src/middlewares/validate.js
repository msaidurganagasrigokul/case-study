const AppError = require('../utils/AppError');

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SORT_FIELDS = ['name', 'size', 'uploaded_at'];
const isValidName = (n) => typeof n === 'string' && n.trim().length > 0 && n.length <= 255 && !/[\\/]/.test(n);

function fail(next, errors) {
  return next(new AppError('Validation failed', 400, errors));
}

exports.validateId = (req, res, next) => {
  if (!UUID_RE.test(req.params.id)) return fail(next, ['id must be a valid UUID']);
  next();
};

exports.validateListQuery = (req, res, next) => {
  const { page = '1', limit = '10', sort = 'uploaded_at', order = 'desc', type, uploaded_by, search } = req.query;
  const p = Number(page);
  const l = Number(limit);
  const errors = [];
  if (!Number.isInteger(p) || p < 1) errors.push('page must be a positive integer');
  if (!Number.isInteger(l) || l < 1 || l > 100) errors.push('limit must be an integer between 1 and 100');
  if (!SORT_FIELDS.includes(sort)) errors.push(`sort must be one of: ${SORT_FIELDS.join(', ')}`);
  if (!['asc', 'desc'].includes(order)) errors.push('order must be asc or desc');
  if (errors.length) return fail(next, errors);
  req.listQuery = { page: p, limit: l, sort, order, type, uploaded_by, search }; // req.query is read-only in Express 5
  next();
};

// Runs AFTER multer, because multipart text fields are only parsed by multer
exports.validateUpload = (req, res, next) => {
  const body = req.body || {};
  const errors = [];
  if (!req.file) errors.push('file is required (multipart field name: "file")');

  if (body.name !== undefined && !isValidName(body.name)) errors.push('name must be 1-255 chars, no slashes');
  if (errors.length) return fail(next, errors);
  next();
};

exports.validateUpdate = (req, res, next) => {
  const { name } = req.body || {};
  const errors = [];
  if (!req.file && name === undefined) errors.push('provide a new file and/or a name');
  if (name !== undefined && !isValidName(name)) errors.push('name must be 1-255 chars, no slashes');
  if (errors.length) return fail(next, errors);
  next();
};
