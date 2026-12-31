import api from './axios';

const notificationApi = {
  async getNotifications(unreadOnly = false) {
    const { data } = await api.get('/notifications', {
      params: unreadOnly ? { unreadOnly: 'true' } : {},
    });
    return data;
  },

  async markRead(notificationId) {
    const { data } = await api.patch(`/notifications/${notificationId}/read`);
    return data.notification;
  },

  async markAllRead() {
    const { data } = await api.post('/notifications/mark-all-read');
    return data;
  },
};

export default notificationApi;
