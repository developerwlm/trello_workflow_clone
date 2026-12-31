import env from '../../config/env.js';

const recentAlerts = [];
const MAX_RECENT_ALERTS = 100;

export function emitSecurityAlert({ severity, category, title, description, incidentId = null }) {
  const alert = {
    alertId: `alt_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    timestamp: new Date().toISOString(),
    severity,
    category,
    title,
    description,
    incidentId,
  };

  recentAlerts.unshift(alert);
  if (recentAlerts.length > MAX_RECENT_ALERTS) {
    recentAlerts.pop();
  }

  if (!env.isTest && (severity === 'HIGH' || severity === 'CRITICAL')) {
    console.warn(`[SECURITY ALERT][${severity}][${category}] ${title}: ${description}`);
  }

  return alert;
}

export function getRecentAlerts(limit = 25) {
  return recentAlerts.slice(0, limit);
}

export default {
  emitSecurityAlert,
  getRecentAlerts,
};
