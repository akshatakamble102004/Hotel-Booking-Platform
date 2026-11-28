const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const env = require('../config/env');
const AppError = require('../utils/AppError');

const KYC_TYPES = { 'application/pdf': '.pdf', 'image/jpeg': '.jpg', 'image/png': '.png' };
const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// Magic numbers: the declared MIME type is client-controlled, so the file's first bytes are checked too.
const SIGNATURES = {
  'application/pdf': [Buffer.from('%PDF')],
  'image/jpeg': [Buffer.from([0xff, 0xd8, 0xff])],
  'image/png': [Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  'image/webp': [Buffer.from('RIFF')],
};

function storageFor(dir, types) {
  fs.mkdirSync(dir, { recursive: true });
  return multer.diskStorage({
    destination: dir,
    // Random server-side names: the original filename is never used on disk.
    filename: (req, file, cb) => cb(null, `${crypto.randomUUID()}${types[file.mimetype]}`),
  });
}

function fileFilter(types) {
  return (req, file, cb) => {
    if (!types[file.mimetype]) return cb(AppError.badRequest(`Unsupported file type for ${file.fieldname}`));
    return cb(null, true);
  };
}

/** After multer writes the files, confirm their content matches the declared type; delete them if not. */
function verifySignatures(req, res, next) {
  const files = Object.values(req.files || {}).flat().concat(req.file ? [req.file] : []);
  for (const file of files) {
    const head = Buffer.alloc(8);
    const fd = fs.openSync(file.path, 'r');
    fs.readSync(fd, head, 0, 8, 0);
    fs.closeSync(fd);
    let ok = (SIGNATURES[file.mimetype] || []).some((sig) => head.subarray(0, sig.length).equals(sig));
    if (ok && file.mimetype === 'image/webp') {
      const tag = Buffer.alloc(4);
      const fd2 = fs.openSync(file.path, 'r');
      fs.readSync(fd2, tag, 0, 4, 8);
      fs.closeSync(fd2);
      ok = tag.toString('latin1') === 'WEBP';
    }
    if (!ok) {
      files.forEach((f) => fs.rm(f.path, { force: true }, () => {}));
      return next(AppError.badRequest(`File content of ${file.fieldname} does not match its type`));
    }
  }
  return next();
}

const kycUpload = [
  multer({
    storage: storageFor(env.kycDir, KYC_TYPES),
    fileFilter: fileFilter(KYC_TYPES),
    limits: { fileSize: env.maxUploadBytes, files: 2 },
  }).fields([{ name: 'idDocument', maxCount: 1 }, { name: 'propertyDocument', maxCount: 1 }]),
  verifySignatures,
];

const panoramaDir = path.join(env.publicUploadDir, 'panoramas');
const panoramaUpload = [
  multer({
    storage: storageFor(panoramaDir, IMAGE_TYPES),
    fileFilter: fileFilter(IMAGE_TYPES),
    limits: { fileSize: env.maxUploadBytes * 3, files: 1 },
  }).single('panorama'),
  verifySignatures,
];

// Profile photos: JPG/PNG/WebP, max 2 MB, random file names, content checked against the type.
const avatarDir = path.join(env.publicUploadDir, 'avatars');
const AVATAR_MAX_BYTES = 2 * 1024 * 1024;
function avatarUpload(field) {
  return [
    multer({
      storage: storageFor(avatarDir, IMAGE_TYPES),
      // Reject unsupported types without aborting the upload stream, then answer with a clean 400.
      fileFilter: (req, file, cb) => {
        if (!IMAGE_TYPES[file.mimetype]) { req.fileTypeError = true; return cb(null, false); }
        return cb(null, true);
      },
      limits: { fileSize: AVATAR_MAX_BYTES, files: 1 },
    }).single(field),
    (req, res, next) => (req.fileTypeError ? next(AppError.badRequest('Profile photo must be a JPG, PNG or WebP image')) : next()),
    verifySignatures,
  ];
}

module.exports = { kycUpload, panoramaUpload, panoramaDir, avatarUpload, avatarDir, AVATAR_MAX_BYTES };
