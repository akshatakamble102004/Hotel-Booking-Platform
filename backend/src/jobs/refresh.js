/*
 * Batch job (offline/precomputed results): needs the ML service running.
 *   - analyses reviews (sentiment, aspects, rating-text inconsistency) and aggregates aspect scores
 *   - recomputes transparent Green Scores
 *   - stores neighbourhood growth forecasts
 * Usage: npm run jobs:refresh [-- --pending-only]
 */
const { sequelize, Hotel, GrowthForecast } = require('../models');
const reviewService = require('../services/reviewService');
const greenService = require('../services/greenService');
const ml = require('../services/mlClient');

async function refreshGrowth() {
  const res = await ml.get('/growth/predict');
  await sequelize.transaction(async (t) => {
    await GrowthForecast.destroy({ where: { period: res.period }, transaction: t });
    await GrowthForecast.bulkCreate(res.rows.map((r) => ({
      neighbourhood: r.neighbourhood,
      period: res.period,
      activeListings: r.active_listings,
      averagePrice: r.average_price,
      currentReviews: r.current_reviews,
      predictedReviews: r.predicted_reviews,
      predictedGrowth: r.predicted_growth,
      growthLabel: r.growth_label,
      recommendation: r.recommendation,
      rank: r.rank,
      modelVersion: res.model_version,
      dataSource: res.data_source,
      updatedAt: new Date(),
    })), { transaction: t });
  });
  return res.rows.length;
}

async function refreshAll({ pendingOnly = false, log = console.log } = {}) {
  if (!(await ml.isAvailable())) throw new Error('ML service is not reachable at ML_SERVICE_URL; start it first.');
  const hotels = await Hotel.findAll({ attributes: ['id', 'name'] });
  let reviews = 0;
  for (const hotel of hotels) reviews += await reviewService.analyzeHotel(hotel.id, { onlyPending: pendingOnly });
  log(`Analysed ${reviews} reviews across ${hotels.length} hotels`);
  log(`Green scores computed for ${await greenService.recomputeGreenScores()} hotels`);
  log(`Stored ${await refreshGrowth()} neighbourhood growth forecasts`);
}

if (require.main === module) {
  refreshAll({ pendingOnly: process.argv.includes('--pending-only') })
    .then(() => sequelize.close())
    .catch((err) => { console.error(err.message); process.exit(1); });
}

module.exports = { refreshAll };
