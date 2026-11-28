const { ActivityLog } = require('../models');

/**
 * Records a platform event for the admin activity log. Best effort: logging never
 * blocks or fails the user's request.
 */
function log(actorId, action, entityType, entityId, details = {}, transaction) {
  return ActivityLog.create({ actorId: actorId || null, action, entityType, entityId: entityId || null, details }, { transaction })
    .catch(() => {});
}

module.exports = { log };
