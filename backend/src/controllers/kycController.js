const { Op } = require('sequelize');
const { Review, Hotel, KycRequest } = require('../models');
const AppError = require('../utils/AppError');
const kycService = require('../services/kycService');
const reviewService = require('../services/reviewService');

async function submit(req, res) {
  const request = await kycService.submit(req.user, req.body, req.files);
  res.status(201).json({ success: true, data: { id: request.id, status: request.status, createdAt: request.createdAt } });
}

async function myRequests(req, res) {
  const requests = await kycService.listForManager(req.user.id);
  res.json({ success: true, data: { managerStatus: req.user.managerStatus, requests } });
}

async function adminList(req, res) {
  res.json({ success: true, data: await kycService.listForAdmin({ status: req.query.status || 'PENDING' }) });
}

async function adminReview(req, res) {
  const request = await kycService.review(req.user, req.params.id, req.body);
  res.json({ success: true, data: request });
}

/** Streams a private KYC document with no-store caching; never exposed as a static URL. */
async function document(req, res) {
  const { filePath, mime } = await kycService.getDocument(req.user, req.params.id, req.params.which);
  res.setHeader('Content-Type', mime);
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Disposition', 'inline');
  res.sendFile(filePath);
}

async function adminStats(req, res) {
  const [pending, approved, rejected] = await Promise.all(['PENDING', 'APPROVED', 'REJECTED']
    .map((status) => KycRequest.count({ where: { status } })));
  const flaggedReviews = await Review.count({ where: { moderationStatus: 'FLAGGED' } });
  res.json({ success: true, data: { kyc: { pending, approved, rejected }, flaggedReviews } });
}

async function flaggedReviews(req, res) {
  const items = await Review.findAll({
    where: { moderationStatus: { [Op.in]: ['FLAGGED'] } },
    include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'name'] }],
    order: [['inconsistencyScore', 'DESC']],
    limit: 100,
  });
  res.json({ success: true, data: items });
}

/** Moderation: suspicious reviews are never auto-deleted; an admin approves or hides them. */
async function moderateReview(req, res) {
  const review = await Review.findByPk(req.params.id);
  if (!review) throw AppError.notFound('Review not found');
  await review.update({ moderationStatus: req.body.moderationStatus });
  await reviewService.recomputeAspectScores(review.hotelId);
  res.json({ success: true, data: review });
}

module.exports = { submit, myRequests, adminList, adminReview, document, adminStats, flaggedReviews, moderateReview };
