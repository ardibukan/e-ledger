import React, { createContext, useContext, useState } from 'react';
import { UserProfile, UserRole, ROLE_PERMISSIONS, RolePermission } from '../types';

interface AuthContextType {
  currentUser: UserProfile;
  activeRole: UserRole;
  switchRole: (role: UserRole) => void;
  permissions: RolePermission;
}

const PRESET_USERS: Record<UserRole, UserProfile> = {
  STAF_INPUT: {
    id: 'user-staf-input-01',
    email: 'staf.input@rekapta.legal',
    name: 'Ardiansyah (Staf Input)',
    role: 'STAF_INPUT',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  },
  NOTARIS: {
    id: 'user-notaris-lia',
    email: 'notaris.lia@rekapta.legal',
    name: 'Lia Amalia, S.H. (Notaris)',
    role: 'NOTARIS',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  },
  ADMIN: {
    id: 'user-admin-it',
    email: 'admin.it@rekapta.legal',
    name: 'Admin Teknis IT',
    role: 'ADMIN',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  }
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [activeRole, setActiveRole] = useState<UserRole>('STAF_INPUT');

  const switchRole = (role: UserRole) => {
    setActiveRole(role);
  };

  const currentUser = PRESET_USERS[activeRole];
  const permissions = ROLE_PERMISSIONS[activeRole];

  return (
    <AuthContext.Provider value={{ currentUser, activeRole, switchRole, permissions }}>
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
