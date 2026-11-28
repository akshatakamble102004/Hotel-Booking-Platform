const { Op } = require('sequelize');
const env = require('../config/env');
const { InventoryItem, Hotel } = require('../models');
const { today, addDays } = require('../utils/dates');

/**
 * Alert rules:
 *   LOW_STOCK     quantity <= reorder level
 *   EXPIRED       expiry date before today
 *   EXPIRING_SOON expiry date within EXPIRY_ALERT_DAYS (configurable)
 */
function alertsFor(item, thresholdDays = env.expiryAlertDays) {
  const alerts = [];
  if (Number(item.quantity) <= Number(item.reorderLevel)) alerts.push('LOW_STOCK');
  if (item.expiryDate) {
    if (item.expiryDate < today()) alerts.push('EXPIRED');
    else if (item.expiryDate <= addDays(today(), thresholdDays)) alerts.push('EXPIRING_SOON');
  }
  return alerts;
}

function decorate(item) {
  const json = item.toJSON ? item.toJSON() : item;
  return { ...json, alerts: alertsFor(json) };
}

async function list(hotelIds, scope, { search, alert, hotelId, page = 1, pageSize = 50 } = {}) {
  const where = { scope, hotelId: { [Op.in]: hotelId ? hotelIds.filter((id) => id === hotelId) : hotelIds } };
  if (search) where[Op.or] = [{ name: { [Op.iLike]: `%${search}%` } }, { category: { [Op.iLike]: `%${search}%` } }];
  const all = await InventoryItem.findAll({
    where,
    include: [{ model: Hotel, as: 'hotel', attributes: ['id', 'name'] }],
    order: [['name', 'ASC']],
  });
  let items = all.map(decorate);
  if (alert) items = items.filter((i) => i.alerts.includes(alert));
  const summary = summarize(items);
  return { items: items.slice((page - 1) * pageSize, page * pageSize), total: items.length, page, pageSize, summary, expiryAlertDays: env.expiryAlertDays };
}

function summarize(items) {
  return {
    totalItems: items.length,
    lowStock: items.filter((i) => i.alerts.includes('LOW_STOCK')).length,
    expiringSoon: items.filter((i) => i.alerts.includes('EXPIRING_SOON')).length,
    expired: items.filter((i) => i.alerts.includes('EXPIRED')).length,
  };
}

async function alertSummary(hotelIds) {
  const items = (await InventoryItem.findAll({ where: { hotelId: { [Op.in]: hotelIds } } })).map(decorate);
  const flagged = items.filter((i) => i.alerts.length);
  return {
    ...summarize(items),
    totalAlerts: flagged.length,
    messages: flagged.slice(0, 10).map((i) => ({
      id: i.id,
      scope: i.scope,
      text: i.alerts.map((a) => ({ LOW_STOCK: 'Low stock', EXPIRED: 'Expired', EXPIRING_SOON: 'Expiring soon' })[a]).join(' & ') + `: ${i.name}`,
    })),
  };
}

module.exports = { alertsFor, decorate, list, alertSummary };
