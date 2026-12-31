import api from './axios';

const workspaceApi = {
  async getWorkspaces() {
    const { data } = await api.get('/workspaces');
    return data.workspaces;
  },

  async createWorkspace(payload) {
    const { data } = await api.post('/workspaces', payload);
    return data.workspace;
  },

  async getWorkspace(id) {
    const { data } = await api.get(`/workspaces/${id}`);
    return data.workspace;
  },

  async updateWorkspace(id, payload) {
    const { data } = await api.patch(`/workspaces/${id}`, payload);
    return data.workspace;
  },

  async inviteMember(workspaceId, payload) {
    const { data } = await api.post(`/workspaces/${workspaceId}/members`, payload);
    return data.workspace;
  },

  async updateMemberRole(workspaceId, userId, role) {
    const { data } = await api.patch(`/workspaces/${workspaceId}/members/${userId}`, { role });
    return data.workspace;
  },

  async removeMember(workspaceId, userId) {
    const { data } = await api.delete(`/workspaces/${workspaceId}/members/${userId}`);
    return data.workspace;
  },
};

export default workspaceApi;
