
import React from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { UserRole, RolePermission } from '../../types';

type BooleanPermissionKey = {
  [K in keyof RolePermission]:
    RolePermission[K] extends boolean ? K : never;
}[keyof RolePermission];

interface RequireAccessProps {
  children: React.ReactNode;
  allowedRoles?: UserRole[];
  permission?: BooleanPermissionKey;
}

export function RequireAccess({
  children,
  allowedRoles,
  permission
}: RequireAccessProps) {
  const {
    activeRole,
    permissions,
    isLoadingAuth,
    isAuthenticated
  } = useAuth();

  if (isLoadingAuth) return null;

  if (!isAuthenticated) {
    return <Navigate to="/auth" replace />;
  }

  const roleAllowed =
    !allowedRoles || allowedRoles.includes(activeRole);

  const permissionAllowed =
    !permission || permissions[permission] === true;

  if (!roleAllowed || !permissionAllowed) {
    return <Navigate to="/403" replace />;
  }

  return <>{children}</>;
}
