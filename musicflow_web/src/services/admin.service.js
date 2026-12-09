import api from './api';

// Auth API
export const authApi = {
  login: (credentials) => api.post('/admin/auth/login', credentials),
};

// Dashboard Stats API
export const statsApi = {
  getDashboard: () => api.get('/admin/stats/dashboard'),
  cleanCache: () => api.post('/admin/system/clean-cache'),
  backupDb: () => api.post('/admin/system/backup'),
  regenAi: () => api.post('/admin/system/regen-ai'),
  getCloudinaryUsage: () => api.get('/admin/system/cloudinary-usage'),
};

// Accounts API (users + artists)
export const accountsApi = {
  getAll: () => api.get('/admin/accounts'),
  create: (payload) => api.post('/admin/accounts', payload),
  update: (id, payload) => api.put(`/admin/accounts/${id}`, payload),
  delete: (id) => api.delete(`/admin/accounts/${id}`),
  getUserAiQuota: (id, accountRole = 'user') =>
    api.get(`/admin/users/${id}/ai-quota`, { params: { accountRole } }),
  updateUserAiQuota: (id, payload) => api.put(`/admin/users/${id}/ai-quota`, payload),
};


// Songs API
export const songsApi = {
  getAll: (params) => api.get('/admin/songs', { params }),
  matchMetadata: (formData, config = {}) => api.post('/admin/songs/match-metadata', formData, {
    ...config,
    headers: { 'Content-Type': 'multipart/form-data', ...(config.headers || {}) },
  }),
  create: (formData) => api.post('/admin/songs', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  update: (id, formData) => api.put(`/admin/songs/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  delete: (id) => api.delete(`/admin/songs/${id}`),
  updateVisibility: (id, isPublic) => api.patch(`/admin/songs/${id}/visibility`, { isPublic }),
  updatePremium: (id, isPremium) => api.patch(`/admin/songs/${id}/premium`, { isPremium }),
  moderate: (id) => api.post(`/admin/songs/${id}/moderate`),
};


// Playlists API
export const playlistsApi = {
  getAll: (params) => api.get('/admin/playlists', { params }),
  getById: (id) => api.get(`/admin/playlists/${id}`),
  create: (payload) => {
    if (payload instanceof FormData) {
      return api.post('/admin/playlists', payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return api.post('/admin/playlists', payload);
  },
  update: (id, payload) => {
    if (payload instanceof FormData) {
      return api.put(`/admin/playlists/${id}`, payload, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
    }
    return api.put(`/admin/playlists/${id}`, payload);
  },
  delete: (id) => api.delete(`/admin/playlists/${id}`),
};

// Topics API
export const topicsApi = {
  getAll: (params) => api.get('/admin/topics', { params }),
  create: (formData) => api.post('/admin/topics', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  update: (id, formData) => api.put(`/admin/topics/${id}`, formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  }),
  delete: (id) => api.delete(`/admin/topics/${id}`),
  getSongsByTopic: (id) => api.get(`/admin/topics/${id}/songs`),
};

// Premium Management API
export const adminPremiumApi = {
  getStats: () => api.get('/admin/premium/stats'),
  // Plans CRUD
  getPlans: () => api.get('/admin/premium/plans'),
  grantUserPlan: (userId, payload) => api.post(`/admin/premium/users/${userId}/grants`, payload),
  createPlan: (payload) => api.post('/admin/premium/plans', payload),
  updatePlan: (id, payload) => api.put(`/admin/premium/plans/${id}`, payload),
  deletePlan: (id) => api.delete(`/admin/premium/plans/${id}`),
  // Transactions
  getTransactions: (params) => api.get('/admin/premium/transactions', { params }),
  // Subscriptions
  getSubscriptions: (params) => api.get('/admin/premium/subscriptions', { params }),
};

// Admin Notifications API
export const adminNotificationsApi = {
  getAll: () => api.get('/admin/notifications'),
};

// Advertisements Management API
export const adminAdsApi = {
  getStats: () => api.get('/admin/ads/stats/overview'),
  getAll: (params) => api.get('/admin/ads', { params }),
  getById: (id) => api.get(`/admin/ads/${id}`),
  create: (payload) => api.post('/admin/ads', payload),
  update: (id, payload) => api.put(`/admin/ads/${id}`, payload),
  toggleActive: (id) => api.patch(`/admin/ads/${id}/toggle`),
  delete: (id) => api.delete(`/admin/ads/${id}`),
};
