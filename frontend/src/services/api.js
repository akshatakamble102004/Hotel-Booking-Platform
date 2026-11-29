import axios from 'axios';

export const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';
export const API_ORIGIN = API_URL.replace(/\/api\/?$/, '');
const TOKEN_KEY = 'shms_token';

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

const http = axios.create({ baseURL: API_URL, timeout: 30000 });

http.interceptors.request.use((config) => {
  const token = tokenStore.get();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// An expired session anywhere logs the user out (AuthContext listens for this event).
http.interceptors.response.use(
  (res) => res,
  (err) => {
    if (err.response && err.response.status === 401 && tokenStore.get()) {
      tokenStore.clear();
      window.dispatchEvent(new Event('auth:expired'));
    }
    return Promise.reject(err);
  },
);

/** User-friendly message from a structured API error ({ success:false, message }). */
export function errorMessage(err, fallback = 'Something went wrong. Please try again.') {
  if (err && err.response && err.response.data && err.response.data.message) return err.response.data.message;
  if (err && err.code === 'ECONNABORTED') return 'The request timed out. Please try again.';
  if (err && !err.response) return 'Cannot reach the server. Is the backend running?';
  return fallback;
}

const data = (p) => p.then((r) => r.data.data);

export const authApi = {
  login: (body) => data(http.post('/auth/login', body)),
  me: () => data(http.get('/auth/me')),
  // Email-first registration: start -> verify -> complete (multipart: details + optional photo)
  registerStart: (email) => data(http.post('/auth/register/start', { email })),
  registerResend: (email) => data(http.post('/auth/register/resend', { email })),
  registerVerify: (email, otp) => data(http.post('/auth/register/verify', { email, otp })),
  registerComplete: (formData) => data(http.post('/auth/register/complete', formData)),
};

/** The signed-in user's own personal information (no user ids: always "me"). */
export const profileApi = {
  get: () => data(http.get('/me/profile')),
  update: (body) => data(http.patch('/me/profile', body)),
  uploadAvatar: (file) => { const fd = new FormData(); fd.append('avatar', file); return data(http.post('/me/avatar', fd)); },
  removeAvatar: () => data(http.delete('/me/avatar')),
  changePassword: (currentPassword, newPassword) => data(http.put('/me/password', { currentPassword, newPassword })),
  startEmailChange: (newEmail, currentPassword) => data(http.post('/me/email-change', { newEmail, currentPassword })),
  resendEmailChange: () => data(http.post('/me/email-change/resend')),
  verifyEmailChange: (otp) => data(http.post('/me/email-change/verify', { otp })),
  cancelEmailChange: () => data(http.delete('/me/email-change')),
};

export const hotelApi = {
  list: (params) => data(http.get('/hotels', { params })),
  get: (id) => data(http.get(`/hotels/${id}`)),
  rooms: (id) => data(http.get(`/hotels/${id}/rooms`)),
  // First lookup for an area can take a minute (public OpenStreetMap servers); results are cached afterwards.
  nearby: (id, params) => data(http.get(`/hotels/${id}/nearby`, { params, timeout: 120000 })),
  reviews: (id, params) => data(http.get(`/hotels/${id}/reviews`, { params })),
  submitReview: (id, body) => data(http.post(`/hotels/${id}/reviews`, body)),
  quote: (id, roomId, params) => data(http.get(`/hotels/${id}/rooms/${roomId}/quote`, { params })),
};

export const travellerApi = {
  dashboard: () => data(http.get('/travellers/me/dashboard')),
  getPreferences: () => data(http.get('/travellers/me/preferences')),
  savePreferences: (body) => data(http.put('/travellers/me/preferences', body)),
  favourites: () => data(http.get('/travellers/me/favourites')),
  addFavourite: (hotelId) => data(http.post(`/travellers/me/favourites/${hotelId}`)),
  removeFavourite: (hotelId) => data(http.delete(`/travellers/me/favourites/${hotelId}`)),
  recommendations: (params) => data(http.get('/recommendations', { params })),
  planTrip: (body) => data(http.post('/trips/plan', body)),
  analyzeReview: (body) => data(http.post('/reviews/analyze', body)),
  chat: (body) => data(http.post('/chat', body)),
};

export const bookingApi = {
  create: (quoteToken) => data(http.post('/bookings', { quoteToken })),
  list: (params) => data(http.get('/bookings', { params })),
  get: (id) => data(http.get(`/bookings/${id}`)),
  cancel: (id) => data(http.post(`/bookings/${id}/cancel`)),
  activeAtHotel: (hotelId) => data(http.get(`/travellers/me/hotels/${hotelId}/active-booking`)),
};

const crud = (base) => ({
  list: (params) => data(http.get(base, { params })),
  create: (body) => data(http.post(base, body)),
  update: (id, body) => data(http.put(`${base}/${id}`, body)),
  remove: (id) => data(http.delete(`${base}/${id}`)),
});

export const managerApi = {
  kycStatus: () => data(http.get('/manager/kyc')),
  submitKyc: (formData) => data(http.post('/kyc', formData)),
  hotels: crud('/manager/hotels'),
  rooms: crud('/manager/rooms'),
  uploadHotelPanorama: (id, fd) => data(http.post(`/manager/hotels/${id}/panorama`, fd)),
  uploadRoomPanorama: (id, fd) => data(http.post(`/manager/rooms/${id}/panorama`, fd)),
  bookings: (params) => data(http.get('/manager/bookings', { params })),
  updateBooking: (id, body) => data(http.patch(`/manager/bookings/${id}`, body)),
  roomCalendar: (id, params) => data(http.get(`/manager/rooms/${id}/calendar`, { params })),
  setCalendarPrice: (id, body) => data(http.put(`/manager/rooms/${id}/calendar`, body)),
  overview: (params) => data(http.get('/manager/analytics/overview', { params })),
  cancellation: (params) => data(http.get('/manager/analytics/cancellation', { params })),
  predictCancellation: (body) => data(http.post('/manager/analytics/cancellation/predict', body)),
  adr: (params) => data(http.get('/manager/analytics/adr', { params })),
  predictAdr: (body) => data(http.post('/manager/analytics/adr/predict', body)),
  demand: (params) => data(http.get('/manager/analytics/demand', { params })),
  models: () => data(http.get('/manager/analytics/models')),
  growth: () => data(http.get('/manager/growth')),
  inventory: (scope) => {
    const base = scope === 'RESTAURANT' ? '/manager/restaurant-inventory' : '/manager/inventory';
    return { ...crud(base), adjust: (id, delta) => data(http.patch(`${base}/${id}/quantity`, { delta })) };
  },
};

export const adminApi = {
  emailStatus: () => data(http.get('/admin/email-status')),
  kyc: (status) => data(http.get('/admin/kyc', { params: { status } })),
  review: (id, body) => data(http.patch(`/admin/kyc/${id}`, body)),
  flaggedReviews: () => data(http.get('/admin/reviews/flagged')),
  moderate: (id, moderationStatus) => data(http.patch(`/admin/reviews/${id}`, { moderationStatus })),
  analytics: () => data(http.get('/admin/analytics')),
  users: (params) => data(http.get('/admin/users', { params })),
  setUserStatus: (id, isActive) => data(http.patch(`/admin/users/${id}/status`, { isActive })),
  managers: (params) => data(http.get('/admin/managers', { params })),
  hotels: (params) => data(http.get('/admin/hotels', { params })),
  setHotelStatus: (id, isActive, reason) => data(http.patch(`/admin/hotels/${id}/status`, { isActive, reason })),
  bookings: (params) => data(http.get('/admin/bookings', { params })),
  activity: (params) => data(http.get('/admin/activity', { params })),
  /** KYC documents are fetched with the JWT and shown via a blob URL (never a public link). */
  document: async (id, which) => {
    const res = await http.get(`/kyc/${id}/documents/${which}`, { responseType: 'blob' });
    return URL.createObjectURL(res.data);
  },
};

export default http;
