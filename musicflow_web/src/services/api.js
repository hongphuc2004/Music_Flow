import axios from 'axios';
import { clearArtistSession, syncArtistSession } from '../utils/artistSession';

export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';

const api = axios.create({
  baseURL: API_BASE_URL,
  withCredentials: true,
  headers: {
    'Content-Type': 'application/json',
  },
});

let refreshPromise = null;
let accessToken = localStorage.getItem('accessToken') || null;

const apiCache = new Map();

export const clearApiCache = () => {
  apiCache.clear();
};

export const cachedGet = (url, config = {}, ttlMs = 30000) => {
  const cacheKey = JSON.stringify({ url, params: config.params || {} });
  const cached = apiCache.get(cacheKey);
  const now = Date.now();

  if (cached && now - cached.timestamp < ttlMs) {
    return cached.promise;
  }

  const promise = api.get(url, config).catch((error) => {
    apiCache.delete(cacheKey);
    return Promise.reject(error);
  });

  apiCache.set(cacheKey, { timestamp: now, promise });
  return promise;
};

export const setAccessToken = (token) => {
  accessToken = token || null;
  if (token) {
    localStorage.setItem('accessToken', token);
  } else {
    localStorage.removeItem('accessToken');
  }
  apiCache.clear();
};

export const logout = async () => {
  try {
    const storedRefreshToken = localStorage.getItem('refreshToken');
    await api.post('/auth/logout', storedRefreshToken ? { refreshToken: storedRefreshToken } : {});
  } catch (err) {
    console.warn('Logout API error:', err);
  } finally {
    accessToken = null;
    localStorage.removeItem('accessToken');
    localStorage.removeItem('refreshToken');
    apiCache.clear();
    localStorage.removeItem('role');
    localStorage.removeItem('userName');
    localStorage.removeItem('email');
    localStorage.removeItem('userId');
    localStorage.removeItem('userAvatar');
    clearArtistSession();
    window.dispatchEvent(new Event('musicflow-client-session-changed'));
    window.dispatchEvent(new Event('artist-profile-updated'));
  }
};

export const isTokenExpired = (token) => {
  if (!token) return true;
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return true;
    const payload = JSON.parse(atob(parts[1].replace(/-/g, '+').replace(/_/g, '/')));
    if (!payload.exp) return false;
    const now = Math.floor(Date.now() / 1000);
    return payload.exp - 10 < now; // 10-second buffer
  } catch {
    return true;
  }
};

export const refreshAccessToken = async (forceRefresh = false) => {
  const isExpired = isTokenExpired(accessToken);
  if (accessToken && !isExpired && !forceRefresh) {
    return accessToken;
  }
  if (!refreshPromise) {
    const storedRefreshToken = localStorage.getItem('refreshToken');
    refreshPromise = axios
      .post(
        `${API_BASE_URL}/auth/refresh`,
        storedRefreshToken ? { refreshToken: storedRefreshToken } : {},
        {
          withCredentials: true,
          headers: { 'Content-Type': 'application/json' },
        }
      )
      .then((res) => {
        const token = res?.data?.token;
        const newRefreshToken = res?.data?.refreshToken;
        const role = res?.data?.user?.role || (res?.data?.isArtist ? 'artist' : null);
        accessToken = token || null;
        if (token) {
          localStorage.setItem('accessToken', token);
        } else {
          localStorage.removeItem('accessToken');
        }
        if (newRefreshToken) {
          localStorage.setItem('refreshToken', newRefreshToken);
        }
        if (role) {
          localStorage.setItem('role', role);
        }
        if (role === 'artist' || res?.data?.isArtist) {
          syncArtistSession(res?.data?.artist || res?.data?.user);
        } else if (res?.data?.user) {
          const u = res.data.user;
          if (u._id) localStorage.setItem('userId', u._id);
          if (u.name) localStorage.setItem('userName', u.name);
          if (u.email) localStorage.setItem('email', u.email);
          if (u.avatar) localStorage.setItem('userAvatar', u.avatar);
          clearArtistSession();
        }
        window.dispatchEvent(new Event('musicflow-client-session-changed'));
        return token;
      })
      .finally(() => {
        refreshPromise = null;
      });
  }

  return refreshPromise;
};

// Request interceptor for adding auth token
api.interceptors.request.use(
  (config) => {
    if (config.data instanceof FormData) {
      // Let browser/axios set multipart boundary automatically.
      if (config.headers) {
        delete config.headers['Content-Type'];
        delete config.headers['content-type'];
      }
    }
    if (accessToken) {
      config.headers.Authorization = `Bearer ${accessToken}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor for handling errors
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    const status = error.response?.status;
    const requestUrl = originalRequest?.url || '';
    const requestToken = originalRequest?.headers?.Authorization?.split(' ')[1];

    const handleSessionExpiry = () => {
      const currentRole = localStorage.getItem('role');
      const search = window.location.search;
      if (search.includes('auth=login') || search.includes('auth=register')) {
        return;
      }

      accessToken = null;
      localStorage.removeItem('accessToken');
      apiCache.clear();
      localStorage.removeItem('role');
      if (currentRole === 'artist') {
        clearArtistSession();
        window.location.href = '/artist/dashboard?auth=login';
      } else if (currentRole === 'admin') {
        window.location.href = '/adminlogin';
      } else if (currentRole === 'user') {
        window.location.href = '/?auth=login';
      }
    };

    if (
      status === 401 &&
      originalRequest &&
      !originalRequest._retry &&
      !requestUrl.includes('/auth/refresh')
    ) {
      originalRequest._retry = true;

      // If the access token has already been updated in memory by another parallel request,
      // just retry the original request immediately with the new token.
      if (accessToken && accessToken !== requestToken) {
        originalRequest.headers = originalRequest.headers || {};
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return api(originalRequest);
      }

      try {
        const newToken = await refreshAccessToken(true);
        if (newToken) {
          originalRequest.headers = originalRequest.headers || {};
          originalRequest.headers.Authorization = `Bearer ${newToken}`;
          return api(originalRequest);
        }
      } catch {
        // The final 401 handler below decides whether a logged-in session should be redirected.
      }
    }

    const isAuthRoute =
      requestUrl.endsWith('/login') ||
      requestUrl.endsWith('/register') ||
      requestUrl.endsWith('/google') ||
      requestUrl.includes('/auth/login') ||
      requestUrl.includes('/auth/register') ||
      requestUrl.includes('/auth/google') ||
      requestUrl.includes('/auth/forgot-password') ||
      requestUrl.includes('/auth/verify-otp') ||
      requestUrl.includes('/auth/reset-password') ||
      requestUrl.includes('/artist/login') ||
      requestUrl.includes('/artist/google');

    const isMeRoute =
      requestUrl.includes('/artist/me') ||
      requestUrl.includes('/users/me') ||
      requestUrl.includes('/auth/profile');

    if (status === 401 && !isAuthRoute) {
      const currentRole = localStorage.getItem('role');
      if (requestUrl.includes('/artist/') && currentRole !== 'artist') {
        // Do not expire listener/guest session on artist-specific endpoints
      } else {
        handleSessionExpiry();
      }
    } else if (status === 404 && isMeRoute) {
      handleSessionExpiry();
    }

    return Promise.reject(error);
  }
);

// Password Management API
export const changePassword = async ({ currentPassword, newPassword, confirmPassword }) => {
  const res = await api.put('/auth/change-password', {
    currentPassword,
    newPassword,
    confirmPassword,
  });
  return res.data;
};

export const forgotPassword = async (email, role = 'user') => {
  const res = await api.post('/auth/forgot-password', { email, role });
  return res.data;
};

export const verifyOtp = async (email, otp) => {
  const res = await api.post('/auth/verify-otp', { email, otp });
  return res.data;
};

export const resetPassword = async ({ resetToken, newPassword, confirmPassword }) => {
  const res = await api.post('/auth/reset-password', {
    resetToken,
    newPassword,
    confirmPassword,
  });
  return res.data;
};

// Re-export services for backwards compatibility
export { authApi, statsApi, accountsApi, songsApi, playlistsApi, topicsApi } from './admin.service';
export { artistApi } from './artist.service';
export {
  clientAuthApi,
  clientSongsApi,
  clientFavoritesApi,
  clientPlaylistsApi,
  clientAlbumsApi,
  clientMvsApi,
  clientTopicsApi,
  clientArtistApi,
  clientAiApi,
  clientAssistantApi,
  clientUserApi,
  clientCommentsApi,
  resolveSongStreamUrl
} from './client.service';

export default api;

