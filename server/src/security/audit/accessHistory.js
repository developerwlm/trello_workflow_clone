import SecurityAuditLog from '../../models/SecurityAuditLog.js';

export async function queryAuditLogs({
  action = '',
  outcome = '',
  riskLevel = '',
  userId = '',
  from = '',
  to = '',
  search = '',
  page = 1,
  limit = 25,
} = {}) {
  const safeLimit = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const safePage = Math.max(Number(page) || 1, 1);
  const skip = (safePage - 1) * safeLimit;

  const filter = {};
  if (action) filter.action = String(action).trim();
  if (outcome && ['success', 'denied', 'error'].includes(outcome)) filter.outcome = outcome;
  if (riskLevel && ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].includes(riskLevel)) {
    filter.riskLevel = riskLevel;
  }
  if (userId) filter.userId = userId;

  if (from || to) {
    filter.timestamp = {};
    if (from) {
      const f = new Date(from);
      if (!Number.isNaN(f.getTime())) filter.timestamp.$gte = f;
    }
    if (to) {
      const t = new Date(to);
      if (!Number.isNaN(t.getTime())) filter.timestamp.$lte = t;
    }
    if (Object.keys(filter.timestamp).length === 0) delete filter.timestamp;
  }

  if (search) {
    const escaped = String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (escaped) {
      filter.$or = [
        { action: { $regex: escaped, $options: 'i' } },
        { resourceType: { $regex: escaped, $options: 'i' } },
        { resourceId: { $regex: escaped, $options: 'i' } },
        { userEmailMasked: { $regex: escaped, $options: 'i' } },
        { requestId: { $regex: escaped, $options: 'i' } },
      ];
    }
  }

  const [logs, total] = await Promise.all([
    SecurityAuditLog.find(filter)
      .sort({ timestamp: -1, _id: -1 })
      .skip(skip)
      .limit(safeLimit)
      .lean(),
    SecurityAuditLog.countDocuments(filter),
  ]);

  return {
    logs,
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      pages: Math.max(1, Math.ceil(total / safeLimit)),
    },
  };
}

export default {
  queryAuditLogs,
};
