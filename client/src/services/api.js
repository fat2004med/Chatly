import axios from 'axios';
import { API_URL } from '../config';

// The JWT lives in an httpOnly cookie, so it is sent automatically and never touched by JavaScript.
export const http = axios.create({ baseURL: `${API_URL}/api`, withCredentials: true, timeout: 30000 });

http.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const url = err.config?.url || '';
    if (status === 401 && !url.startsWith('/auth/')) window.dispatchEvent(new Event('auth:expired'));
    const message = err.response?.data?.error || (err.code === 'ECONNABORTED' ? 'Request timed out' : err.message === 'Network Error' ? 'Cannot reach the server' : 'Something went wrong');
    return Promise.reject(Object.assign(new Error(message), { status, details: err.response?.data?.details }));
  }
);

const data = (p) => p.then((r) => r.data);

const toForm = (fields, file, fileField) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined && v !== null) fd.append(k, typeof v === 'object' ? JSON.stringify(v) : v);
  if (file) fd.append(fileField, file);
  return fd;
};

export const authApi = {
  register: (fields, avatar) => data(http.post('/auth/register', toForm(fields, avatar, 'avatar'))),
  login: (identifier, password) => data(http.post('/auth/login', { identifier, password })),
  logout: () => data(http.post('/auth/logout')),
  logoutAll: () => data(http.post('/auth/logout-all')),
  forgotPassword: (email) => data(http.post('/auth/forgot-password', { email })),
  resetPassword: (body) => data(http.post('/auth/reset-password', body)),
  changePassword: (body) => data(http.post('/auth/change-password', body)),
};

export const userApi = {
  me: () => data(http.get('/users/me')),
  update: (body) => data(http.put('/users/me', body)),
  updateAvatar: (file) => data(http.put('/users/me/avatar', toForm({}, file, 'avatar'))),
  removeAvatar: () => data(http.delete('/users/me/avatar')),
  privacy: (body) => data(http.put('/users/privacy', body)),
  notificationSettings: (body) => data(http.put('/users/notification-settings', body)),
  preferences: (body) => data(http.put('/users/preferences', body)),
  search: (q, signal) => data(http.get('/users/search', { params: { q }, signal })),
  get: (id) => data(http.get(`/users/${id}`)),
  block: (id) => data(http.post(`/users/${id}/block`)),
  unblock: (id) => data(http.delete(`/users/${id}/block`)),
  blocked: () => data(http.get('/users/blocked')),
  report: (id, body) => data(http.post(`/users/${id}/report`, body)),
};

export const conversationApi = {
  list: () => data(http.get('/conversations')),
  get: (id) => data(http.get(`/conversations/${id}`)),
  openPrivate: (userId) => data(http.post('/conversations', { userId })),
  action: (id, action, extra = {}) => data(http.put(`/conversations/${id}`, { action, ...extra })),
  remove: (id) => data(http.delete(`/conversations/${id}`)),
  read: (id) => data(http.post(`/conversations/${id}/read`)),
  media: (id) => data(http.get(`/conversations/${id}/media`)),
};

export const messageApi = {
  list: (conversationId, params) => data(http.get(`/messages/${conversationId}`, { params })),
  send: (body) => data(http.post('/messages', body)),
  edit: (id, text) => data(http.put(`/messages/${id}`, { text })),
  remove: (id, scope) => data(http.delete(`/messages/${id}`, { params: { scope } })),
  react: (id, emoji) => data(http.post(`/messages/${id}/reactions`, { emoji })),
  star: (id) => data(http.post(`/messages/${id}/star`)),
  starred: () => data(http.get('/messages/starred')),
  forward: (id, conversationIds) => data(http.post(`/messages/${id}/forward`, { conversationIds })),
  info: (id) => data(http.get(`/messages/${id}/info`)),
};

export const groupApi = {
  create: ({ name, description, participantIds }, image) => data(http.post('/groups', toForm({ name, description, participantIds }, image, 'image'))),
  update: (id, fields, image) => data(image ? http.put(`/groups/${id}`, toForm(fields, image, 'image')) : http.put(`/groups/${id}`, fields)),
  removeImage: (id) => data(http.delete(`/groups/${id}/image`)),
  addMembers: (id, userIds) => data(http.post(`/groups/${id}/members`, { userIds })),
  removeMember: (id, userId) => data(http.delete(`/groups/${id}/members/${userId}`)),
  promote: (id, userId) => data(http.post(`/groups/${id}/admins/${userId}`)),
  demote: (id, userId) => data(http.delete(`/groups/${id}/admins/${userId}`)),
  leave: (id) => data(http.post(`/groups/${id}/leave`)),
};

export const statusApi = {
  feed: () => data(http.get('/status')),
  create: (fields, file, onProgress) =>
    data(http.post('/status', toForm(fields, file, 'media'), { onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : 0), timeout: 0 })),
  view: (id) => data(http.post(`/status/${id}/view`)),
  viewers: (id) => data(http.get(`/status/${id}/viewers`)),
  remove: (id) => data(http.delete(`/status/${id}`)),
};

export const notificationApi = {
  list: () => data(http.get('/notifications')),
  read: (id) => data(http.put(`/notifications/${id}/read`)),
  readAll: () => data(http.put('/notifications/read-all')),
  remove: (id) => data(http.delete(`/notifications/${id}`)),
  clear: () => data(http.delete('/notifications')),
};

export const callApi = {
  history: () => data(http.get('/calls')),
  config: () => data(http.get('/calls/config')),
};

export const searchApi = {
  global: (q, conversationId, signal) => data(http.get('/search', { params: { q, conversationId }, signal })),
};

export const uploadApi = {
  upload: (file, { onProgress, duration, signal } = {}) =>
    data(
      http.post('/uploads', toForm(duration ? { duration } : {}, file, 'file'), {
        onUploadProgress: (e) => onProgress?.(e.total ? e.loaded / e.total : 0),
        timeout: 0,
        signal,
      })
    ),
};
