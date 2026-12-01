const fs = require('fs/promises');
const path = require('path');
const { randomUUID } = require('crypto');
const File = require('../models/file.model');
const config = require('../config');
const AppError = require('../utils/AppError');

const diskPath = (storedName) => path.join(config.uploadDir, storedName);

async function findOr404(id) {
  const file = await File.findById(id);
  if (!file) throw new AppError('File not found', 404);
  return file;
}

// Runs after the metadata has already changed, so a failure here is logged, not thrown.
// Throwing would make the error handler delete the newly uploaded file, which the metadata now points to.
async function removeFromDisk(storedName, requestId) {
  try {
    await fs.unlink(diskPath(storedName));
  } catch (err) {
    if (err.code !== 'ENOENT') {
      console.error(JSON.stringify({ requestId, warning: 'Failed to delete file from disk', storedName, error: err.message }));
    }
  }
}

exports.upload = async (req, res, next) => {
  try {
    const { file, body } = req;
    if (!file) throw new AppError('File upload failed', 400);
    
    // Multer has saved the content; SQLite stores its metadata and the verified uploader.
    const record = await File.create({
      id: randomUUID(),
      name: body.name?.trim() || file.originalname,
      stored_name: file.filename,
      type: file.mimetype,
      size: file.size,
      uploaded_at: new Date().toISOString(),
      uploaded_by: req.user.username,
    });
    res.status(201).location(`/api/files/${record.id}`).json({ success: true, data: record });
  } catch (err) {
    next(err);
  }
};

exports.list = async (req, res, next) => {
  try {
    const { page, limit, sort, order, type, uploaded_by, search } = req.listQuery;
    // Filter and sort before slicing so pagination and totals describe the matching files.
    let files = await File.findAll();
    if (type) files = files.filter((f) => f.type === type);
    if (uploaded_by) files = files.filter((f) => f.uploaded_by === uploaded_by);
    if (search) files = files.filter((f) => String(f.name ?? '').toLowerCase().includes(String(search).toLowerCase()));

    const dir = order === 'asc' ? 1 : -1;
    files.sort((a, b) => (a[sort] > b[sort] ? dir : a[sort] < b[sort] ? -dir : 0));
    const start = (page - 1) * limit;
    res.json({
      success: true,
      data: files.slice(start, start + limit),
      meta: { page, limit, total: files.length, totalPages: Math.ceil(files.length / limit) },
    });
  } catch (err) {
    next(err);
  }
};

exports.getOne = async (req, res, next) => {
  try {
    res.json({ success: true, data: await findOr404(req.params.id) });
  } catch (err) {
    next(err);
  }
};

exports.download = async (req, res, next) => {
  try {
    const file = await findOr404(req.params.id);
    const onDone = (err) => {
      if (err && !res.headersSent) next(new AppError('File content is missing on disk', 404));
    };
    res.download(diskPath(file.stored_name), file.name, onDone);
  } catch (err) {
    next(err);
  }
};

exports.update = async (req, res, next) => {
  try {
    const existing = await findOr404(req.params.id);
    const changes = {};

    const name = req.body?.name?.trim() || req.file?.originalname;
    if (name) changes.name = name;
    if (req.file) {
      Object.assign(changes, { stored_name: req.file.filename, type: req.file.mimetype, size: req.file.size });
    }

    const updated = await File.update(existing.id, changes);
    if (!updated) throw new AppError('File not found', 404); // deleted by another request in the meantime

    // Only remove the old content after metadata points to the replacement.
    if (req.file) await removeFromDisk(existing.stored_name, req.id);
    res.json({ success: true, data: updated });
  } catch (err) {
    next(err);
  }
};

exports.remove = async (req, res, next) => {
  try {
    const removed = await File.remove(req.params.id);
    if (!removed) throw new AppError('File not found', 404);
    await removeFromDisk(removed.stored_name, req.id);
    res.json({ success: true, message: 'File deleted', data: removed });
  } catch (err) {
    next(err);
  }
};

