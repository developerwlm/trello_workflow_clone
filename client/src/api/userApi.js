import api from './axios';

const userApi = {
  async updateProfile(payload) {
    const { data } = await api.patch('/users/me/profile', payload);
    return data.user;
  },

  async updatePreferences(payload) {
    const { data } = await api.patch('/users/me/preferences', payload);
    return data.user;
  },

  async getMyActivity(params = {}) {
    const { data } = await api.get('/users/me/activity', { params });
    return data;
  },

  async getMyCards() {
    const { data } = await api.get('/users/me/cards');
    return data;
  },

  async getMySessions() {
    const { data } = await api.get('/users/me/sessions');
    return data;
  },

  async revokeOtherSessions() {
    const { data } = await api.post('/users/me/sessions/revoke-others');
    return data;
  },

  async downloadPersonalExport() {
    const res = await api.get('/users/me/export', { responseType: 'blob' });
    const url = window.URL.createObjectURL(res.data);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'taskboard-personal-data.json';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  },

  async getMyApplications() {
    const { data } = await api.get('/users/me/applications');
    return data;
  },

  async revokeApplicationRule(ruleId) {
    const { data } = await api.patch(`/users/me/applications/${ruleId}/revoke`);
    return data.rule;
  },
};

export default userApi;
