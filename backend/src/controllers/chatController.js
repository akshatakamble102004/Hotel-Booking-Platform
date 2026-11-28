const chatbotService = require('../services/chatbotService');

async function chat(req, res) {
  const data = await chatbotService.reply({ message: req.body.message, hotelId: req.body.hotelId, user: req.user });
  res.json({ success: true, data });
}

module.exports = { chat };
