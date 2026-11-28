const fs = require('fs');
const path = require('path');
const env = require('../config/env');
const { sequelize, KycRequest, User } = require('../models');
const AppError = require('../utils/AppError');
const activity = require('./activityService');

function removeFiles(files) {
  Object.values(files || {}).flat().forEach((f) => fs.rm(f.path, { force: true }, () => {}));
}

async function submit(manager, body, files) {
  const idDoc = files && files.idDocument && files.idDocument[0];
  const propertyDoc = files && files.propertyDocument && files.propertyDocument[0];
  if (!idDoc || !propertyDoc) {
    removeFiles(files);
    throw AppError.badRequest('Both an identification document and a property document are required');
  }
  if (manager.managerStatus === 'APPROVED') {
    removeFiles(files);
    throw AppError.conflict('Your account is already approved');
  }
  const pending = await KycRequest.findOne({ where: { managerId: manager.id, status: 'PENDING' } });
  if (pending) {
    removeFiles(files);
    throw AppError.conflict('You already have a KYC request awaiting review');
  }
  return sequelize.transaction(async (t) => {
    const request = await KycRequest.create({
      managerId: manager.id,
      fullName: body.fullName,
      phone: body.phone,
      businessName: body.businessName,
      propertyAddress: body.propertyAddress,
      idDocument: path.basename(idDoc.path),
      idDocumentMime: idDoc.mimetype,
      propertyDocument: path.basename(propertyDoc.path),
      propertyDocumentMime: propertyDoc.mimetype,
    }, { transaction: t });
    await User.update({ managerStatus: 'PENDING' }, { where: { id: manager.id }, transaction: t });
    activity.log(manager.id, 'KYC_SUBMITTED', 'kyc_request', request.id, { businessName: body.businessName });
    return request;
  });
}

const publicFields = ['id', 'managerId', 'fullName', 'phone', 'businessName', 'propertyAddress', 'idDocumentMime', 'propertyDocumentMime', 'status', 'reviewReason', 'createdAt', 'reviewedAt'];

async function listForManager(managerId) {
  return KycRequest.findAll({ where: { managerId }, attributes: publicFields, order: [['createdAt', 'DESC']] });
}

async function listForAdmin({ status }) {
  const where = status && status !== 'ALL' ? { status } : {};
  return KycRequest.findAll({
    where,
    attributes: publicFields,
    include: [
      { model: User, as: 'manager', attributes: ['id', 'name', 'email', 'managerStatus', 'createdAt'] },
      { model: User, as: 'reviewer', attributes: ['id', 'name'] },
    ],
    order: [['createdAt', 'ASC']],
  });
}

/** Approve/reject; the manager's account status changes in the same transaction. */
async function review(admin, id, { status, reason }) {
  if (status === 'REJECTED' && !reason) throw AppError.badRequest('A reason is required when rejecting');
  return sequelize.transaction(async (t) => {
    const request = await KycRequest.findByPk(id, { transaction: t, lock: t.LOCK.UPDATE });
    if (!request) throw AppError.notFound('KYC request not found');
    if (request.status !== 'PENDING') throw AppError.conflict('This request has already been reviewed');
    await request.update({ status, reviewedBy: admin.id, reviewReason: reason || null, reviewedAt: new Date() }, { transaction: t });
    await User.update({ managerStatus: status }, { where: { id: request.managerId }, transaction: t });
    activity.log(admin.id, status === 'APPROVED' ? 'KYC_APPROVED' : 'KYC_REJECTED', 'kyc_request', request.id, { managerId: request.managerId, reason: reason || null });
    return request;
  });
}

/**
 * Resolves a stored KYC document for download. Only admins and the owning manager may read it;
 * files live in a private directory and are streamed through this authorised endpoint only.
 */
async function getDocument(user, id, which) {
  const request = await KycRequest.findByPk(id);
  if (!request) throw AppError.notFound('KYC request not found');
  if (user.role !== 'ADMIN' && request.managerId !== user.id) throw AppError.forbidden();
  const name = which === 'property' ? request.propertyDocument : request.idDocument;
  const mime = which === 'property' ? request.propertyDocumentMime : request.idDocumentMime;
  const filePath = path.join(env.kycDir, path.basename(name));
  if (!fs.existsSync(filePath)) throw AppError.notFound('Document file is missing');
  return { filePath, mime };
}

module.exports = { submit, listForManager, listForAdmin, review, getDocument };
