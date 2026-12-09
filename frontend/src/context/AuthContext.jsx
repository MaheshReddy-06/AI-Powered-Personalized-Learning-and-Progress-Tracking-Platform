import { createContext, useContext, useEffect, useState } from 'react';
import {
  apiRequest,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  saveTokens,
} from '../services/api';

const AuthContext = createContext(null);

function extractValidSession(profileData) {
  if (
    !profileData ||
    typeof profileData !== 'object' ||
    !profileData.user ||
    typeof profileData.user !== 'object'
  ) {
    throw new Error('Invalid user profile response.');
  }
  return { user: profileData.user, profile: profileData };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    async function restoreSession() {
      const hasToken = Boolean(getAccessToken() || getRefreshToken());
      if (!hasToken) {
        if (isMounted) {
          setLoading(false);
        }
        return;
      }

      try {
        const profileData = await apiRequest('/users/me/');
        const session = extractValidSession(profileData);
        if (isMounted) {
          setUser(session.user);
          setProfile(session.profile);
        }
      } catch {
        clearTokens();
        if (isMounted) {
          setUser(null);
          setProfile(null);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    restoreSession();

    return () => {
      isMounted = false;
    };
  }, []);

  async function login(username, password) {
    const tokens = await apiRequest('/auth/login/', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify({ username, password }),
    });

    const access = tokens?.access;
    const refresh = tokens?.refresh;
    const hasValidAccess =
      typeof access === 'string' && access.trim().length > 0;
    const hasValidRefresh =
      typeof refresh === 'string' && refresh.trim().length > 0;

    if (!hasValidAccess || !hasValidRefresh) {
      throw new Error('Authentication succeeded without valid tokens.');
    }

    saveTokens({
      access,
      refresh,
    });

    try {
      const profileData = await apiRequest('/users/me/');
      const session = extractValidSession(profileData);
      setUser(session.user);
      setProfile(session.profile);
      return session.profile;
    } catch (error) {
      clearTokens();
      setUser(null);
      setProfile(null);
      throw error;
    }
  }

  async function register(formData) {
    const data = await apiRequest('/auth/register/', {
      method: 'POST',
      skipAuth: true,
      body: JSON.stringify(formData),
    });

    const access = data?.tokens?.access;
    const refresh = data?.tokens?.refresh;
    const hasValidAccess =
      typeof access === 'string' && access.trim().length > 0;
    const hasValidRefresh =
      typeof refresh === 'string' && refresh.trim().length > 0;

    if (!hasValidAccess || !hasValidRefresh) {
      throw new Error('Registration succeeded without valid authentication tokens.');
    }

    saveTokens({
      access,
      refresh,
    });

    setUser(data.user || null);
    setProfile(data.profile || null);
    return data;
  }

  async function logout() {
    try {
      if (getRefreshToken()) {
        await apiRequest('/users/me/');
        const latestRefresh = getRefreshToken();
        if (latestRefresh) {
          await apiRequest('/auth/logout/', {
            method: 'POST',
            body: JSON.stringify({ refresh: latestRefresh }),
          });
        }
      }
    } catch {
      // Ignore API errors so local logout always succeeds
    } finally {
      clearTokens();
      setUser(null);
      setProfile(null);
    }
  }

  function updateProfile(profileData) {
    if (!profileData || typeof profileData !== 'object') {
      return;
    }
    setProfile(profileData);
    if (profileData.user) {
      setUser(profileData.user);
    }
  }

  const value = {
    user,
    profile,
    loading,
    isAuthenticated: Boolean(user),
    login,
    register,
    logout,
    updateProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider.');
  }
  return context;
}
