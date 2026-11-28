const fs = require('fs');
const { validationResult } = require('express-validator');
const AppError = require('../utils/AppError');

function removeUploadedFiles(req) {
  const files = Object.values(req.files || {}).flat().concat(req.file ? [req.file] : []);
  files.forEach((f) => fs.rm(f.path, { force: true }, () => {}));
}

/** Runs express-validator chains, then rejects the request with field errors if any failed. */
function validate(chains) {
  return [
    ...chains,
    (req, res, next) => {
      const result = validationResult(req);
      if (result.isEmpty()) return next();
      removeUploadedFiles(req); // never keep files from a rejected request
      const errors = result.array().map((e) => ({ field: e.path, message: e.msg }));
      return next(AppError.badRequest(errors[0].message, errors));
    },
  ];
}

module.exports = validate;
