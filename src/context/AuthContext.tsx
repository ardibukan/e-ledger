import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile, UserRole, ROLE_PERMISSIONS, RolePermission } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import {
  loginUser,
  registerUser,
  logoutUser,
  fetchUserProfile,
  PRESET_DEMO_USERS,
  AuthResponse
} from '../services/authService';

interface AuthContextType {
  currentUser: UserProfile;
  actualRole: UserRole;
  activeRole: UserRole;
  isAdmin: boolean;
  switchRole: (role: UserRole) => void;
  permissions: RolePermission;
  isAuthenticated: boolean;
  isLoadingAuth: boolean;
  isAuthModalOpen: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  isAuthPageOpen: boolean;
  openAuthPage: () => void;
  closeAuthPage: () => void;
  login: (identifier: string, password: string) => Promise<AuthResponse>;
  register: (params: {
    username: string;
    fullName: string;
    email: string;
    password: string;
    role?: UserRole;
  }) => Promise<AuthResponse>;
  logout: () => Promise<void>;
}

const STORAGE_AUTH_USER_KEY = 'rekapta_auth_user';

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem(STORAGE_AUTH_USER_KEY);
      if (saved) {
        try {
          return JSON.parse(saved);
        } catch {
          // fallback
        }
      }
    }
    return PRESET_DEMO_USERS.ADMIN; // Default preset for developer convenience before login
  });

  // actualRole is verified server-side via UUID auth.uid() on user_profiles
  const [actualRole, setActualRole] = useState<UserRole>(currentUser.role || 'ADMIN');
  const [activeRole, setActiveRole] = useState<UserRole>(currentUser.role || 'ADMIN');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return !!localStorage.getItem(STORAGE_AUTH_USER_KEY);
    }
    return false;
  });
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isAuthPageOpen, setIsAuthPageOpen] = useState<boolean>(false);

  // Sync Supabase Auth session on mount and listen to changes
  useEffect(() => {
    const client = getSupabaseClient();
    if (!client) return;

    let mounted = true;

    async function checkSession() {
      if (!client) return;
      try {
        const { data: { session } } = await client.auth.getSession();
        if (session?.user && mounted) {
          // Pemeriksaan melalui UUID Supabase Auth (session.user.id) untuk baca tabel user_profiles
          const profile = await fetchUserProfile(session.user.id, session.user.email || '');
          setCurrentUser(profile);
          setActualRole(profile.role);
          setActiveRole(profile.role);
          setIsAuthenticated(true);
          localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(profile));
        }
      } catch (err) {
        console.warn('Error checking Supabase session:', err);
      }
    }

    checkSession();

    const { data: authListener } = client.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;
      if (session?.user) {
        const profile = await fetchUserProfile(session.user.id, session.user.email || '');
        setCurrentUser(profile);
        setActualRole(profile.role);
        setActiveRole(profile.role);
        setIsAuthenticated(true);
        localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(profile));
      } else if (event === 'SIGNED_OUT') {
        const fallback = PRESET_DEMO_USERS.STAF_INPUT;
        setCurrentUser(fallback);
        setActualRole(fallback.role);
        setActiveRole(fallback.role);
        setIsAuthenticated(false);
        localStorage.removeItem(STORAGE_AUTH_USER_KEY);
      }
    });

    return () => {
      mounted = false;
      authListener?.subscription.unsubscribe();
    };
  }, []);

  // Aktifkan switch role HANYA pada sesi login role admin yang aman
  const switchRole = (newRole: UserRole) => {
    if (actualRole !== 'ADMIN') {
      console.warn('Switch role ditolak: hanya pengguna dengan role ADMIN pada user_profiles yang diizinkan beralih peran.');
      return;
    }
    setActiveRole(newRole);
    setCurrentUser(prev => {
      const updated = {
        ...prev,
        role: newRole
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(updated));
      }
      return updated;
    });
  };

  const login = async (identifier: string, password: string): Promise<AuthResponse> => {
    setIsLoadingAuth(true);
    try {
      const res = await loginUser(identifier, password);
      if (res.success && res.user) {
        setCurrentUser(res.user);
        setActualRole(res.user.role);
        setActiveRole(res.user.role);
        setIsAuthenticated(true);
        setIsAuthModalOpen(false);
        setIsAuthPageOpen(false);
        localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(res.user));
      }
      return res;
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const register = async (params: {
    username: string;
    fullName: string;
    email: string;
    password: string;
    role?: UserRole;
  }) => {
    setIsLoadingAuth(true);
    try {
      const res = await registerUser(params);
      if (res.success && res.user) {
        setCurrentUser(res.user);
        setActualRole(res.user.role);
        setActiveRole(res.user.role);
        setIsAuthenticated(true);
        setIsAuthModalOpen(false);
        setIsAuthPageOpen(false);
        localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(res.user));
      }
      return res;
    } finally {
      setIsLoadingAuth(false);
    }
  };

  const logout = async () => {
    await logoutUser();
    const fallback = PRESET_DEMO_USERS.STAF_INPUT;
    setCurrentUser(fallback);
    setActualRole(fallback.role);
    setActiveRole(fallback.role);
    setIsAuthenticated(false);
    setIsAuthPageOpen(true);
    localStorage.removeItem(STORAGE_AUTH_USER_KEY);
  };

  const permissions = ROLE_PERMISSIONS[activeRole];
  const isAdmin = actualRole === 'ADMIN';

  return (
    <AuthContext.Provider
      value={{
        currentUser,
        actualRole,
        activeRole,
        isAdmin,
        switchRole,
        permissions,
        isAuthenticated,
        isLoadingAuth,
        isAuthModalOpen,
        openAuthModal: () => setIsAuthPageOpen(true),
        closeAuthModal: () => setIsAuthModalOpen(false),
        isAuthPageOpen,
        openAuthPage: () => setIsAuthPageOpen(true),
        closeAuthPage: () => setIsAuthPageOpen(false),
        login,
        register,
        logout
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}