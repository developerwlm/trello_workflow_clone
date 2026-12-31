import api from './axios';

const boardApi = {
  async getBoards(params = {}) {
    const { data } = await api.get('/boards', { params });
    return data.boards;
  },

  async search(q = '') {
    const { data } = await api.get('/boards/search', { params: { q } });
    return data;
  },

  async createBoard(payload) {
    const { data } = await api.post('/boards', payload);
    return data.board;
  },

  async getBoardById(id) {
    const { data } = await api.get(`/boards/${id}`);
    return data;
  },

  async updateBoard(id, payload) {
    const { data } = await api.patch(`/boards/${id}`, payload);
    return data.board;
  },

  async deleteBoard(id) {
    const { data } = await api.delete(`/boards/${id}`);
    return data;
  },

  async toggleStarBoard(id) {
    const { data } = await api.post(`/boards/${id}/star`);
    return data;
  },

  async inviteMember(boardId, payload) {
    const { data } = await api.post(`/boards/${boardId}/members`, payload);
    return data.board;
  },

  async updateMemberRole(boardId, userId, role) {
    const { data } = await api.patch(`/boards/${boardId}/members/${userId}`, { role });
    return data.board;
  },

  async removeMember(boardId, userId) {
    const { data } = await api.delete(`/boards/${boardId}/members/${userId}`);
    return data.board;
  },

  async getBoardActivities(boardId, limit = 50) {
    const { data } = await api.get(`/boards/${boardId}/activities`, { params: { limit } });
    return data.activities;
  },

  async updateBoardLabel(boardId, payload) {
    const { data } = await api.patch(`/boards/${boardId}/labels`, payload);
    return data.board;
  },
};

export default boardApi;
