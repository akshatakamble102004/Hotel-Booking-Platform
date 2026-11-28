const reviewService = require('../services/reviewService');

async function analyze(req, res) {
  res.json({ success: true, data: await reviewService.analyzeText(req.body.text, req.body.rating) });
}

module.exports = { analyze };
