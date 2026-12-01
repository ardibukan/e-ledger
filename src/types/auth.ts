export type UserRole = 'STAF_INPUT' | 'NOTARIS' | 'ADMIN';

export interface UserProfile {
  id: string;
  email: string;
  username?: string;
  name: string;
  role: UserRole;
  isActive: boolean;
  avatarUrl?: string;
  createdAt: string;
  ip_address?: string;
  last_sign_in_ip?: string;
}

export interface RolePermission {
  canRecordSingle: boolean;
  canRecordAktaKhusus: boolean;
  canRecordBatch: boolean;
  canViewAllParties: boolean; // Admin cannot view parties according to SRS Table 7 & BR-16
  canCancelAkta: boolean; // Only Notaris
  canEditDeed: 'NONE' | 'OWN_ONLY' | 'ALL'; // Staf Input: OWN_ONLY (non-numbering), Notaris: ALL, Admin: NONE
  canManageUsers: boolean; // Only Admin
  canViewAuditTrail: boolean; // Notaris (full) & Admin (masked)
  canExportReports: boolean; // Staf Input & Notaris
  canImportMigration: boolean; // Only Admin (write-only, cannot view parties)
  canManageBackups: boolean;
  canManageDictionary: boolean; 
}

export const ROLE_PERMISSIONS: Record<UserRole, RolePermission> = {
  STAF_INPUT: {
    canRecordSingle: true,
    canRecordAktaKhusus: false,
    canRecordBatch: true,
    canViewAllParties: true,
    canCancelAkta: false,
    canEditDeed: 'OWN_ONLY',
    canManageUsers: false,
    canViewAuditTrail: false,
    canExportReports: false,
    canImportMigration: false,
    canManageBackups: false,
    canManageDictionary: false,
  },
  NOTARIS: {
    canRecordSingle: true,
    canRecordAktaKhusus: true,
    canRecordBatch: true,
    canViewAllParties: true,
    canCancelAkta: true,
    canEditDeed: 'ALL',
    canManageUsers: false,
    canViewAuditTrail: true,
    canExportReports: true,
    canImportMigration: false,
    canManageBackups: true,
    canManageDictionary: true,
  },
  ADMIN: {
    canRecordSingle: false,
    canRecordAktaKhusus: false,
    canRecordBatch: false,
    canViewAllParties: false, // BR-16: Admin cannot view data para pihak
    canCancelAkta: false,
    canEditDeed: 'NONE',
    canManageUsers: true,
    canViewAuditTrail: true, // masked
    canExportReports: false,
    canImportMigration: true,
    canManageBackups: false,
    canManageDictionary: true,
  },
};