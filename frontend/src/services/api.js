const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000/api';

const ACCESS_TOKEN_KEY = 'access_token';
const REFRESH_TOKEN_KEY = 'refresh_token';

let refreshPromise = null;

export function getAccessToken() {
  return localStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getRefreshToken() {
  return localStorage.getItem(REFRESH_TOKEN_KEY);
}

export function saveTokens({ access, refresh } = {}) {
  if (access) {
    localStorage.setItem(ACCESS_TOKEN_KEY, access);
  }
  if (refresh) {
    localStorage.setItem(REFRESH_TOKEN_KEY, refresh);
  }
}

export function clearTokens() {
  localStorage.removeItem(ACCESS_TOKEN_KEY);
  localStorage.removeItem(REFRESH_TOKEN_KEY);
}

function extractErrorMessage(errorData, fallback = 'API request failed') {
  if (!errorData) {
    return fallback;
  }
  if (typeof errorData === 'string') {
    return errorData.trim() || fallback;
  }
  if (typeof errorData === 'object') {
    if (typeof errorData.detail === 'string' && errorData.detail.trim()) {
      return errorData.detail;
    }
    if (Array.isArray(errorData.non_field_errors) && errorData.non_field_errors.length > 0) {
      return String(errorData.non_field_errors[0]);
    }
    for (const [field, messages] of Object.entries(errorData)) {
      if (Array.isArray(messages) && messages.length > 0) {
        return `${field}: ${messages[0]}`;
      }
      if (typeof messages === 'string' && messages.trim()) {
        return `${field}: ${messages}`;
      }
    }
  }
  return fallback;
}

async function parseResponseBody(response) {
  if (response.status === 204) {
    return null;
  }
  const text = await response.text();
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

async function refreshAccessToken() {
  if (refreshPromise) {
    return refreshPromise;
  }

  const refreshToken = getRefreshToken();
  if (!refreshToken) {
    clearTokens();
    return null;
  }

  refreshPromise = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/token/refresh/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (!response.ok) {
        clearTokens();
        return null;
      }

      const data = await parseResponseBody(response);
      const hasValidAccess =
        data && typeof data.access === 'string' && data.access.trim().length > 0;
      const hasValidRefresh =
        data && typeof data.refresh === 'string' && data.refresh.trim().length > 0;

      if (!hasValidAccess || !hasValidRefresh) {
        clearTokens();
        return null;
      }

      saveTokens({
        access: data.access,
        refresh: data.refresh,
      });

      return data.access;
    } catch {
      clearTokens();
      return null;
    }
  })().finally(() => {
    refreshPromise = null;
  });

  return refreshPromise;
}

export async function apiRequest(endpoint, options = {}) {
  const {
    headers: customHeaders = {},
    skipAuth = false,
    _retried = false,
    ...fetchOptions
  } = options;

  const isFormData =
    typeof FormData !== 'undefined' && fetchOptions.body instanceof FormData;

  const headers = {
    ...(!isFormData ? { 'Content-Type': 'application/json' } : {}),
    ...customHeaders,
  };

  if (!skipAuth) {
    const token = getAccessToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const response = await fetch(`${API_BASE_URL}${endpoint}`, {
    ...fetchOptions,
    headers,
  });

  const isRefreshEndpoint = endpoint.startsWith('/auth/token/refresh');

  if (response.status === 401 && !skipAuth && !isRefreshEndpoint) {
    if (!_retried && getRefreshToken()) {
      const newAccessToken = await refreshAccessToken();
      if (newAccessToken) {
        const retryHeaders = { ...customHeaders };
        delete retryHeaders.Authorization;
        delete retryHeaders.authorization;
        return apiRequest(endpoint, {
          ...options,
          headers: retryHeaders,
          _retried: true,
        });
      }
    } else {
      clearTokens();
    }
  }

  const data = await parseResponseBody(response);

  if (!response.ok) {
    const error = new Error(extractErrorMessage(data));
    error.status = response.status;
    error.data = data;
    throw error;
  }

  return data;
}

export function getHealthStatus() {
  return apiRequest('/health/', { skipAuth: true });
}
