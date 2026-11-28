const multer = require('multer');
const env = require('../config/env');

function notFound(req, res) {
  res.status(404).json({ success: false, message: `Route ${req.method} ${req.originalUrl} not found` });
}

// Structured errors; stack traces and internal messages never reach the client.
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (err instanceof multer.MulterError) {
    const message = err.code === 'LIMIT_FILE_SIZE'
      ? `File too large (max ${Math.round(env.maxUploadBytes / 1024 / 1024)} MB)`
      : 'Invalid file upload';
    return res.status(400).json({ success: false, message });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ success: false, message: 'Malformed JSON body' });
  }
  if (err.name === 'SequelizeUniqueConstraintError') {
    return res.status(409).json({ success: false, message: 'A record with these details already exists' });
  }
  if (err.name === 'SequelizeForeignKeyConstraintError') {
    return res.status(409).json({ success: false, message: 'This record is referenced by other data and cannot be changed' });
  }
  if (err.expose && err.statusCode) {
    const body = { success: false, message: err.message };
    if (err.details) body.errors = err.details;
    return res.status(err.statusCode).json(body);
  }
  if (!env.isTest) console.error('[unhandled]', err);
  return res.status(500).json({ success: false, message: 'Something went wrong. Please try again later.' });
}

module.exports = { notFound, errorHandler };
