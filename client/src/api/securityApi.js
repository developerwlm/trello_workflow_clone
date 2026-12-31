import api from './axios';

const securityApi = {
  // MFA
  async verifyMfaLogin(payload) {
    const { data } = await api.post('/security/mfa/login-verify', payload);
    return data.user;
  },

  async setupMfa() {
    const { data } = await api.post('/security/mfa/setup');
    return data;
  },

  async verifyMfa(code) {
    const { data } = await api.post('/security/mfa/verify', { code });
    return data;
  },

  async disableMfa({ code, password }) {
    const { data } = await api.post('/security/mfa/disable', { code, password });
    return data;
  },

  // DLP Export Audit
  async recordExportEvent(payload) {
    const { data } = await api.post('/security/events/export', payload);
    return data;
  },

  // Secure Document Vault
  async listDocuments(params) {
    const { data } = await api.get('/security/documents', { params });
    return data.documents || [];
  },

  async uploadDocument({ cardId, file, documentType = 'attachment_pdf', accessPolicy = 'board_member' }) {
    const formData = new FormData();
    formData.append('cardId', cardId);
    formData.append('documentType', documentType);
    formData.append('accessPolicy', accessPolicy);
    formData.append('file', file);
    const { data } = await api.post('/security/documents/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 35000,
    });
    return data.document;
  },

  async replaceDocument(documentId, file) {
    const formData = new FormData();
    formData.append('file', file);
    const { data } = await api.post(`/security/documents/${documentId}/replace`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 35000,
    });
    return data.document;
  },

  async fetchDocumentBlob(documentId, mode = 'view') {
    const res = await api.get(`/security/documents/${documentId}/${mode}`, {
      responseType: 'blob',
    });
    return {
      blob: res.data,
      watermark: res.headers['x-document-watermark'] || '',
    };
  },

  async verifyDocument(documentId) {
    const { data } = await api.post(`/security/documents/${documentId}/verify`);
    return data;
  },

  async verifyIntegrity(documentId) {
    const { data } = await api.post(`/security/documents/${documentId}/verify-integrity`);
    return data;
  },

  async quarantineDocument(documentId, reason) {
    const { data } = await api.post(`/security/documents/${documentId}/quarantine`, { reason });
    return data.document;
  },

  async deleteDocument(documentId) {
    const { data } = await api.delete(`/security/documents/${documentId}`);
    return data;
  },

  // Security Admin Dashboard
  async getOverview() {
    const { data } = await api.get('/security/overview');
    return data.overview;
  },

  async getAuditLogs(params = {}) {
    const { data } = await api.get('/security/audit-logs', { params });
    return data;
  },

  async verifyAuditChain(limit = 500) {
    const { data } = await api.get('/security/audit-logs/verify', { params: { limit } });
    return data.verification;
  },

  async downloadAuditExport() {
    const res = await api.get('/security/audit-logs/export', { responseType: 'blob' });
    const url = window.URL.createObjectURL(res.data);
    const a = document.createElement('a');
    a.href = url;
    a.download = `taskboard-security-audit-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => window.URL.revokeObjectURL(url), 1000);
  },

  async getIncidents(params = {}) {
    const { data } = await api.get('/security/incidents', { params });
    return data.incidents || [];
  },

  async updateIncident(incidentId, payload) {
    const { data } = await api.patch(`/security/incidents/${incidentId}`, payload);
    return data.incident;
  },

  async getAdminDocuments(status = '') {
    const { data } = await api.get('/security/documents/admin/all', {
      params: status ? { status } : {},
    });
    return data.documents || [];
  },

  async getEmployees() {
    const { data } = await api.get('/security/employees');
    return data.employees || [];
  },

  async lockUser(userId, reason, status = 'suspended') {
    const { data } = await api.post('/security/emergency/lock-user', { userId, reason, status });
    return data;
  },

  async unlockUser(userId, reason) {
    const { data } = await api.post('/security/emergency/unlock-user', { userId, reason });
    return data;
  },

  async revokeUserSessions(userId, reason) {
    const { data } = await api.post('/security/emergency/revoke-sessions', { userId, reason });
    return data;
  },

  async updateSecurityRole(userId, securityRole) {
    const { data } = await api.patch(`/security/users/${userId}/security-role`, { securityRole });
    return data.user;
  },

  async rotateKeys(payload = { dryRun: true }) {
    const { data } = await api.post('/security/keys/rotate', payload);
    return data.rotation;
  },
};

export default securityApi;
