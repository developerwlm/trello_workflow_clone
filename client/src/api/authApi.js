import api from './axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const authApi = {
  async getProviders() {
    const { data } = await api.get('/auth/providers');
    return data.providers;
  },

  async getMe() {
    const { data } = await api.get('/auth/me');
    return data.user;
  },

  async getSession() {
    const { data } = await api.get('/auth/session');
    return data;
  },

  async register(payload) {
    const { data } = await api.post('/auth/register', payload);
    return data.user;
  },

  async login(payload) {
    const { data } = await api.post('/auth/login', payload);
    if (data?.mfaRequired) {
      return {
        mfaRequired: true,
        mfaChallengeToken: data.mfaChallengeToken,
      };
    }
    return data.user;
  },

  async logout() {
    const { data } = await api.post('/auth/logout');
    return data;
  },

  async forgotPassword(payload) {
    const { data } = await api.post('/auth/forgot-password', payload);
    return data;
  },

  async resetPassword(payload) {
    const { data } = await api.post('/auth/reset-password', payload);
    return data;
  },

  getGoogleAuthUrl() {
    const normalizedBase = API_BASE_URL.endsWith('/')
      ? API_BASE_URL.slice(0, -1)
      : API_BASE_URL;
    return `${normalizedBase}/auth/google`;
  },
};

export default authApi;
