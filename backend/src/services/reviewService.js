const { Op } = require('sequelize');
const { Review, AspectScore, User, sequelize } = require('../models');
const ml = require('./mlClient');

const BATCH_SIZE = 200;

/** Sends reviews to the ML service and stores sentiment, aspects and the inconsistency flag. */
async function analyzeAndStore(reviews) {
  for (let i = 0; i < reviews.length; i += BATCH_SIZE) {
    const batch = reviews.slice(i, i + BATCH_SIZE);
    const res = await ml.post('/review/analyze', {
      reviews: batch.map((r) => ({ id: String(r.id), text: r.text, rating: r.rating })),
    });
    const byId = Object.fromEntries(res.results.map((r) => [r.id, r]));
    await sequelize.transaction(async (t) => {
      for (const review of batch) {
        const r = byId[String(review.id)];
        if (!r) continue;
        const flagged = Boolean(r.inconsistency && r.inconsistency.flagged);
        await review.update({
          sentiment: r.sentiment,
          sentimentConfidence: r.confidence,
          inconsistencyScore: r.inconsistency ? r.inconsistency.score : null,
          flagged,
          // Flag for moderation; an admin-approved or hidden review keeps its manual status.
          moderationStatus: ['APPROVED', 'HIDDEN'].includes(review.moderationStatus)
            ? review.moderationStatus
            : (flagged ? 'FLAGGED' : 'VISIBLE'),
          aspects: r.aspects,
          analyzedAt: new Date(),
        }, { transaction: t });
      }
    });
  }
}

/** Recomputes hotel aspect scores as the sentence-weighted mean of review-level aspect scores. */
async function recomputeAspectScores(hotelId) {
  const reviews = await Review.findAll({
    where: { hotelId, analyzedAt: { [Op.ne]: null }, moderationStatus: { [Op.ne]: 'HIDDEN' } },
    attributes: ['aspects'],
  });
  const totals = {};
  for (const { aspects } of reviews) {
    for (const [aspect, v] of Object.entries(aspects || {})) {
      if (!v || !v.sentences) continue;
      totals[aspect] = totals[aspect] || { weighted: 0, sentences: 0 };
      totals[aspect].weighted += v.score * v.sentences;
      totals[aspect].sentences += v.sentences;
    }
  }
  await sequelize.transaction(async (t) => {
    await AspectScore.destroy({ where: { hotelId }, transaction: t });
    const rows = Object.entries(totals).map(([aspect, v]) => ({
      hotelId, aspect, score: Number((v.weighted / v.sentences).toFixed(2)), numberOfSentences: v.sentences, updatedAt: new Date(),
    }));
    if (rows.length) await AspectScore.bulkCreate(rows, { transaction: t });
  });
}

async function analyzeHotel(hotelId, { onlyPending = false } = {}) {
  const where = { hotelId };
  if (onlyPending) where.analyzedAt = null;
  const reviews = await Review.findAll({ where });
  if (reviews.length) await analyzeAndStore(reviews);
  await recomputeAspectScores(hotelId);
  return reviews.length;
}

/** Ad-hoc analysis of a single text (nothing stored). */
async function analyzeText(text, rating) {
  const res = await ml.post('/review/analyze', { reviews: [{ id: 'adhoc', text, rating: rating ?? null }] });
  return { model: res.model, ...res.results[0] };
}

async function submitReview(user, hotelId, { rating, title, text }) {
  const review = await Review.create({ hotelId, userId: user.id, rating, title: title || '', text });
  try {
    await analyzeAndStore([review]);
    await recomputeAspectScores(hotelId);
  } catch {
    // Stored even if the ML service is down; the refresh job analyses it later.
  }
  return review.reload();
}

async function listHotelReviews(hotelId, { page = 1, pageSize = 10, includeFlagged = true }) {
  const where = { hotelId, moderationStatus: { [Op.in]: includeFlagged ? ['VISIBLE', 'APPROVED', 'FLAGGED'] : ['VISIBLE', 'APPROVED'] } };
  const { rows, count } = await Review.findAndCountAll({
    where,
    include: [{ model: User, as: 'author', attributes: ['id', 'name'] }],
    order: [['createdAt', 'DESC']],
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  const sentimentRows = await Review.findAll({
    where: { hotelId, sentiment: { [Op.ne]: null } },
    attributes: ['sentiment', [sequelize.fn('COUNT', sequelize.col('id')), 'count']],
    group: ['sentiment'],
    raw: true,
  });
  const sentimentSummary = { Positive: 0, Neutral: 0, Negative: 0 };
  sentimentRows.forEach((r) => { sentimentSummary[r.sentiment] = Number(r.count); });
  const flaggedCount = await Review.count({ where: { hotelId, flagged: true } });
  return { items: rows, total: count, page, pageSize, sentimentSummary, flaggedCount };
}

module.exports = { analyzeAndStore, recomputeAspectScores, analyzeHotel, analyzeText, submitReview, listHotelReviews };
