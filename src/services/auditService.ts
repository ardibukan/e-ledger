import { AuditLog, AuditAction, UserRole } from '../types';

const AUDIT_STORAGE_KEY = 'rekapta_audit_logs';

export function getStoredAuditLogs(): AuditLog[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveAuditLog(
  actorName: string,
  actorRole: UserRole,
  action: AuditAction,
  tableName: string,
  recordId: string,
  recordIdentifier: string,
  beforeState: Record<string, any> | null,
  afterState: Record<string, any> | null
): AuditLog {
  const currentLogs = getStoredAuditLogs();
  const newLog: AuditLog = {
    id: `audit-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    actor_id: `user-${actorRole.toLowerCase()}`,
    actor_name: actorName,
    actor_role: actorRole,
    action,
    table_name: tableName,
    record_id: recordId,
    record_identifier: recordIdentifier,
    before_state: beforeState,
    after_state: afterState,
    ip_address: '127.0.0.1 (WIB)',
    created_at: new Date().toISOString()
  };

  // Append-only (NFR-08)
  const updated = [newLog, ...currentLogs];
  if (typeof window !== 'undefined') {
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
  }
  return newLog;
}

/**
 * BR-16: Admin cannot read data para pihak, even in audit trail
 */
export function getMaskedAuditLogsForRole(role: UserRole): AuditLog[] {
  const logs = getStoredAuditLogs();
  if (role !== 'ADMIN') {
    return logs;
  }

  // Mask para_pihak for Admin
  return logs.map(log => {
    const maskedBefore = log.before_state ? { ...log.before_state } : null;
    const maskedAfter = log.after_state ? { ...log.after_state } : null;

    if (maskedBefore && 'para_pihak' in maskedBefore) {
      maskedBefore.para_pihak = '*** [DIRAHASIAKAN DARI ADMIN - BR-16] ***';
    }
    if (maskedAfter && 'para_pihak' in maskedAfter) {
      maskedAfter.para_pihak = '*** [DIRAHASIAKAN DARI ADMIN - BR-16] ***';
    }

    return {
      ...log,
      before_state: maskedBefore,
      after_state: maskedAfter
    };
  });
}
