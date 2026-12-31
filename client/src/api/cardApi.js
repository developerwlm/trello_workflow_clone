import api from './axios';

const cardApi = {
  async getBoardCards(boardId, params = {}) {
    const { data } = await api.get(`/boards/${boardId}/cards`, { params });
    return data.cards;
  },

  async getCardById(cardId) {
    const { data } = await api.get(`/cards/${cardId}`);
    return data;
  },

  async createCard(payload) {
    const { data } = await api.post('/cards', payload);
    return data.card;
  },

  async updateCard(cardId, payload) {
    const { data } = await api.patch(`/cards/${cardId}`, payload);
    return data.card;
  },

  async moveCard(cardId, { targetListId, targetIndex }) {
    const { data } = await api.patch(`/cards/${cardId}/move`, {
      targetListId,
      targetIndex,
    });
    return data;
  },

  async deleteCard(cardId) {
    const { data } = await api.delete(`/cards/${cardId}`);
    return data;
  },

  async createChecklist(cardId, title) {
    const { data } = await api.post(`/cards/${cardId}/checklist`, { title });
    return data.card;
  },

  async deleteChecklist(cardId) {
    const { data } = await api.delete(`/cards/${cardId}/checklist`);
    return data.card;
  },

  async addChecklistItem(cardId, text) {
    const { data } = await api.post(`/cards/${cardId}/checklist/items`, { text });
    return data.card;
  },

  async updateChecklistItem(cardId, itemId, payload) {
    const { data } = await api.patch(`/cards/${cardId}/checklist/items/${itemId}`, payload);
    return data.card;
  },

  async deleteChecklistItem(cardId, itemId) {
    const { data } = await api.delete(`/cards/${cardId}/checklist/items/${itemId}`);
    return data.card;
  },

  async addAttachment(cardId, payload) {
    const { data } = await api.post(`/cards/${cardId}/attachments`, payload);
    return data.card;
  },

  async deleteAttachment(cardId, attachmentId) {
    const { data } = await api.delete(`/cards/${cardId}/attachments/${attachmentId}`);
    return data.card;
  },

  async createComment(cardId, text) {
    const { data } = await api.post(`/cards/${cardId}/comments`, { text });
    return data.comment;
  },

  async updateComment(commentId, text) {
    const { data } = await api.patch(`/comments/${commentId}`, { text });
    return data.comment;
  },

  async deleteComment(commentId) {
    const { data } = await api.delete(`/comments/${commentId}`);
    return data;
  },
};

export default cardApi;
