import api from './axios';

const listApi = {
  async getBoardLists(boardId, params = {}) {
    const { data } = await api.get(`/boards/${boardId}/lists`, { params });
    return data.lists;
  },

  async createList(payload) {
    const { data } = await api.post('/lists', payload);
    return data.list;
  },

  async updateList(listId, payload) {
    const { data } = await api.patch(`/lists/${listId}`, payload);
    return data.list;
  },

  async reorderList(listId, targetIndex) {
    const { data } = await api.patch(`/lists/${listId}/reorder`, { targetIndex });
    return data;
  },

  async sortList(listId, sortBy) {
    const { data } = await api.post(`/lists/${listId}/sort`, { sortBy });
    return data.cards;
  },

  async deleteList(listId) {
    const { data } = await api.delete(`/lists/${listId}`);
    return data;
  },
};

export default listApi;
