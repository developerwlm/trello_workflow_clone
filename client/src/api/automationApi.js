import api from './axios';

const automationApi = {
  async getBoardAutomations(boardId) {
    const { data } = await api.get(`/boards/${boardId}/automations`);
    return data;
  },

  async createRule(boardId, payload) {
    const { data } = await api.post(`/boards/${boardId}/automations`, payload);
    return data.rule;
  },

  async updateRule(ruleId, payload) {
    const { data } = await api.patch(`/automations/${ruleId}`, payload);
    return data.rule;
  },

  async runRuleNow(ruleId, payload = {}) {
    const { data } = await api.post(`/automations/${ruleId}/run`, payload);
    return data;
  },

  async generateReport(boardId, type) {
    const { data } = await api.post(`/boards/${boardId}/automations/report`, { type });
    return data.report;
  },

  async deleteRule(ruleId) {
    const { data } = await api.delete(`/automations/${ruleId}`);
    return data;
  },
};

export default automationApi;
