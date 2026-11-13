import React, { createContext, useContext, useState, useEffect } from 'react';
import { UserProfile, UserRole, ROLE_PERMISSIONS, RolePermission } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import {
  loginUser,
  registerUser,
  logoutUser,
  fetchUserProfile,
  updateUserProfileData,
  changePasswordWithValidation,
  requestPasswordResetEmail,
  resendConfirmationEmail,
  updatePasswordDirectly,
  PRESET_DEMO_USERS,
  AuthResponse
} from '../services/authService';
import { initClientIp, getClientIp } from '../services/ipService';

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
  isPasswordRecovery: boolean;
  setIsPasswordRecovery: (val: boolean) => void;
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
  updateProfile: (params: { fullName?: string; avatarUrl?: string }) => Promise<{ success: boolean; user?: UserProfile; message?: string; error?: string }>;
  changePassword: (currentPass: string, newPass: string) => Promise<{ success: boolean; message?: string; error?: string }>;
  requestPasswordReset: (email: string) => Promise<{ success: boolean; message?: string; error?: string }>;
  resendConfirmEmail: (email: string) => Promise<{ success: boolean; message?: string; error?: string }>;
  completePasswordRecovery: (newPass: string) => Promise<{ success: boolean; message?: string; error?: string }>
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
    return PRESET_DEMO_USERS.STAF_INPUT; // Default preset for developer convenience before login
  });

  // actualRole is verified server-side via UUID auth.uid() on user_profiles
  const [actualRole, setActualRole] = useState<UserRole>(currentUser.role || 'STAF_INPUT');
  const [activeRole, setActiveRole] = useState<UserRole>(currentUser.role || 'STAF_INPUT');
  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return !!localStorage.getItem(STORAGE_AUTH_USER_KEY);
    }
    return false;
  });
  // const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(false);
  const [isLoadingAuth, setIsLoadingAuth] = useState<boolean>(() => !!getSupabaseClient());
  const [isAuthModalOpen, setIsAuthModalOpen] = useState<boolean>(false);
  const [isAuthPageOpen, setIsAuthPageOpen] = useState<boolean>(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      const hash = window.location.hash;
      const search = window.location.search;
      const hasError = hash.includes('error=') || search.includes('error=');
      if (hasError) return false;
      return hash.includes('type=recovery') || search.includes('type=recovery');
    }
    return false;
  });

  // Sync Supabase Auth session on mount and listen to changes
  useEffect(() => {
    // Inisialisasi pendeteksian IP publik asli pengguna
    initClientIp();

    const client = getSupabaseClient();
    if (!client) {
      // In demo mode, ensure IP is set
      getClientIp().then(ip => {
        setCurrentUser(prev => ({ ...prev, ip_address: ip, last_sign_in_ip: ip }));
      }).catch(() => { });
      return;
    }

    let mounted = true;

    async function checkSession() {
      if (!client) return;
      try {
        const { data: { session } } = await client.auth.getSession();
        if (session?.user && mounted) {
          // Pemeriksaan melalui UUID Supabase Auth (session.user.id) untuk baca tabel user_profiles
          const profile = await fetchUserProfile(session.user.id, session.user.email || '');
          const realIp = await getClientIp();
          const profileWithIp: UserProfile = {
            ...profile,
            ip_address: realIp,
            last_sign_in_ip: realIp
          };
          setCurrentUser(profileWithIp);
          setActualRole(profileWithIp.role);
          setActiveRole(profileWithIp.role);
          setIsAuthenticated(true);
          localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(profileWithIp));
        }
      } catch (err) {
        console.warn('Error checking Supabase session:', err);
      } finally {
        if (mounted) {
          setIsLoadingAuth(false);
        }
      }
    }

    checkSession();

    const { data: authListener } = client.auth.onAuthStateChange(async (event, session) => {
      if (!mounted) return;

      if (event === 'PASSWORD_RECOVERY') {
        setIsPasswordRecovery(true);
      }

      if (event === 'USER_UPDATED') {
        return;
      }

      if (session?.user) {
        try {
          const profile = await fetchUserProfile(session.user.id, session.user.email || '');
          const realIp = await getClientIp();
          const profileWithIp: UserProfile = {
            ...profile,
            ip_address: realIp,
            last_sign_in_ip: realIp
          };
          if (mounted) {
            setCurrentUser(profileWithIp);
            setActualRole(profileWithIp.role);
            setActiveRole(profileWithIp.role);
            setIsAuthenticated(true);
            localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(profileWithIp));
          }
        } catch (err) {
          console.warn('Gagal memuat profil pengguna dari database:', err);
        }
      } else if (event === 'SIGNED_OUT') {
        const fallback = PRESET_DEMO_USERS.STAF_INPUT;
        setCurrentUser(fallback);
        setActualRole(fallback.role);
        setActiveRole(fallback.role);
        setIsAuthenticated(false);
        localStorage.removeItem(STORAGE_AUTH_USER_KEY);
      }

      if (mounted) {
        setIsLoadingAuth(false);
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
    // setIsLoadingAuth(true);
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
  };

  const register = async (params: {
    username: string;
    fullName: string;
    email: string;
    password: string;
    role?: UserRole;
  }): Promise<AuthResponse> => {
    // setIsLoadingAuth(true);

    const res = await registerUser(params);
    // Hanya langsung login jika email TIDAK membutuhkan konfirmasi dan mengembalikan session aktif
    if (res.success && !res.requiresEmailConfirmation && res.user) {
      setCurrentUser(res.user);
      setActualRole(res.user.role);
      setActiveRole(res.user.role);
      setIsAuthenticated(true);
      setIsAuthModalOpen(false);
      setIsAuthPageOpen(false);
      localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(res.user));
    }
    return res;
  };


  const updateProfile = async (params: { fullName?: string; avatarUrl?: string }) => {
    try {
      const res = await updateUserProfileData(params);
      if (res.success && res.user) {
        setCurrentUser(res.user);
        if (typeof window !== 'undefined') {
          localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(res.user));
        }
      } else if (res.success) {
        setCurrentUser(prev => {
          const updated = {
            ...prev,
            name: params.fullName !== undefined ? params.fullName : prev.name,
            avatarUrl: params.avatarUrl !== undefined ? params.avatarUrl : prev.avatarUrl
          };
          if (typeof window !== 'undefined') {
            localStorage.setItem(STORAGE_AUTH_USER_KEY, JSON.stringify(updated));
          }
          return updated;
        });
      }
      return res;
    } finally {
    }
  };

  const changePassword = async (currentPass: string, newPass: string) => {
    try {
      return await changePasswordWithValidation(currentPass, newPass);
    } finally {
    }
  };

  const requestPasswordReset = async (email: string) => {
    try {
      return await requestPasswordResetEmail(email);
    } finally {
      // setIsLoadingAuth(false);
    }
  };

  const resendConfirmEmail = async (email: string) => {
    // setIsLoadingAuth(true);
    try {
      return await resendConfirmationEmail(email);
    } finally {
      // setIsLoadingAuth(false);
    }
  };

  const completePasswordRecovery = async (newPass: string) => {
    // setIsLoadingAuth(true);
    try {
      const res = await updatePasswordDirectly(newPass);
      if (res.success) {
        setIsPasswordRecovery(false);
        // Clear recovery hash from URL if present
        if (typeof window !== 'undefined' && window.history.replaceState) {
          window.history.replaceState(null, '', window.location.pathname);
        }
      }
      return res;
    } finally {
      // setIsLoadingAuth(false);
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
        isPasswordRecovery,
        setIsPasswordRecovery,
        isAuthPageOpen,
        openAuthPage: () => setIsAuthPageOpen(true),
        closeAuthPage: () => setIsAuthPageOpen(false),
        login,
        register,
        logout,
        updateProfile,
        changePassword,
        requestPasswordReset,
        resendConfirmEmail,
        completePasswordRecovery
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