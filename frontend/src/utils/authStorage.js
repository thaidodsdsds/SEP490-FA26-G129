/**
 * Quản lý phiên đăng nhập ĐỘC LẬP THEO TỪNG TAB TRÌNH DUYỆT (sessionStorage).
 *
 * - Trên Web (/internal/*, /login...): sử dụng sessionStorage riêng biệt cho từng tab,
 *   cho phép mở song song nhiều tab (Sales, Head of Sales, Head of Tech, CEO, Admin, KTV...)
 *   trong cùng một cửa sổ trình duyệt (kể cả cửa sổ thường hay ẩn danh) mà KHÔNG đè token nhau.
 * - Trên Mobile PWA (/mobile): đồng bộ thêm với localStorage để Kỹ thuật viên giữ phiên
 *   khi tắt/mở lại trình duyệt ở chế độ Ngoại tuyến (Offline).
 */

const TOKEN_KEY = 'isocal_token';
const USER_KEY = 'isocal_user';

const isMobileRoute = () =>
  typeof window !== 'undefined' && window.location.pathname.startsWith('/mobile');

export function getAuthToken() {
  if (typeof window === 'undefined') return null;
  try {
    const tabToken = window.sessionStorage.getItem(TOKEN_KEY);
    if (tabToken) return tabToken;
    if (isMobileRoute()) {
      return window.localStorage.getItem(TOKEN_KEY);
    }
    return null;
  } catch {
    return null;
  }
}

export function setAuthToken(token) {
  if (typeof window === 'undefined') return;
  try {
    if (token) {
      window.sessionStorage.setItem(TOKEN_KEY, token);
      if (isMobileRoute()) {
        window.localStorage.setItem(TOKEN_KEY, token);
      }
    }
  } catch {
    // ignore storage quota errors
  }
}

export function clearAuthToken() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
    if (isMobileRoute()) {
      window.localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // ignore
  }
}

export function getAuthUser() {
  if (typeof window === 'undefined') return null;
  try {
    const raw =
      window.sessionStorage.getItem(USER_KEY) ||
      (isMobileRoute() ? window.localStorage.getItem(USER_KEY) : null);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setAuthUser(account) {
  if (typeof window === 'undefined') return;
  try {
    const serialized = JSON.stringify(account);
    window.sessionStorage.setItem(USER_KEY, serialized);
    if (isMobileRoute()) {
      window.localStorage.setItem(USER_KEY, serialized);
    }
  } catch {
    // ignore
  }
}

export function clearAuthSession() {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(TOKEN_KEY);
    window.sessionStorage.removeItem(USER_KEY);
    if (isMobileRoute()) {
      window.localStorage.removeItem(TOKEN_KEY);
      window.localStorage.removeItem(USER_KEY);
    }
  } catch {
    // ignore
  }
}
