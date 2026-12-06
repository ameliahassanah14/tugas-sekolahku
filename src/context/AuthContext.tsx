import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest, setAuthToken } from '../lib/api.ts';
import { UserProfile, UserRole } from '../types.ts';

interface RegisterPayload {
  role: UserRole;
  fullName: string;
  email: string;
  username: string;
  password: string;
  schoolName: string;
  subjectName?: string;
  className?: string;
  studentNumber?: string;
}

interface AuthContextValue {
  user: UserProfile | null;
  loading: boolean;
  darkMode: boolean;
  loginWithCredentials: (identifier: string, password: string, role: UserRole) => Promise<void>;
  registerAccount: (payload: RegisterPayload) => Promise<void>;
  loginWithGoogle: (role: UserRole) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateProfile: (data: Partial<{
    fullName: string;
    darkMode: boolean;
    notifyBrowser: boolean;
    notifyBeforeHours: number;
    studentNumber: string;
  }>) => Promise<void>;
  toggleDarkModeLocal: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [darkMode, setDarkMode] = useState<boolean>(false);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
  }, [darkMode]);

  useEffect(() => {
    // Sync Firebase Google Sign-In state if active across reloads
    const unsub = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          setAuthToken(idToken);
          const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
          setUser(res.user);
          setDarkMode(res.user.darkMode);
        } catch {
          // User may not have completed Google profile link yet
        }
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  const loginWithCredentials = async (identifier: string, password: string, role: UserRole) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ identifier, password, role }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setDarkMode(res.user.darkMode);
  };

  const registerAccount = async (payload: RegisterPayload) => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setDarkMode(res.user.darkMode);
  };

  const loginWithGoogle = async (role: UserRole) => {
    const cred = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await cred.user.getIdToken();
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/google', {
      method: 'POST',
      body: JSON.stringify({ idToken, role }),
    });
    setAuthToken(res.token);
    setUser(res.user);
    setDarkMode(res.user.darkMode);
  };

  const logout = async () => {
    setAuthToken(null);
    setUser(null);
    setDarkMode(false);
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed into Firebase
    }
  };

  const refreshUser = async () => {
    const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
    setUser(res.user);
    setDarkMode(res.user.darkMode);
  };

  const updateProfile = async (
    data: Partial<{
      fullName: string;
      darkMode: boolean;
      notifyBrowser: boolean;
      notifyBeforeHours: number;
      studentNumber: string;
    }>
  ) => {
    const res = await apiRequest<{ user: UserProfile }>('/api/profile', {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
    setUser(res.user);
    setDarkMode(res.user.darkMode);
  };

  const toggleDarkModeLocal = async () => {
    const next = !darkMode;
    setDarkMode(next);
    if (user) {
      await updateProfile({ darkMode: next });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        darkMode,
        loginWithCredentials,
        registerAccount,
        loginWithGoogle,
        logout,
        refreshUser,
        updateProfile,
        toggleDarkModeLocal,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
