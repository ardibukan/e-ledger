import { AuditLog, AuditAction, UserRole } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import { generateUUID } from '../utils/uuid';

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
  const logId = generateUUID();

  const newLog: AuditLog = {
    id: logId,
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

  // 1. Simpan ke LocalStorage (Append-only / offline mirror)
  const updated = [newLog, ...currentLogs];
  if (typeof window !== 'undefined') {
    localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(updated));
  }

  // 2. Jika Supabase aktif, kirim juga ke tabel audit_logs Supabase
  const client = getSupabaseClient();
  if (client) {
    (async () => {
      try {
        const { error } = await client.from('audit_logs').insert({
          id: logId,
          actor_name: actorName,
          actor_role: actorRole,
          action,
          table_name: tableName,
          record_id: recordId.includes('-') && recordId.length === 36 ? recordId : generateUUID(),
          record_identifier: recordIdentifier,
          before_state: beforeState,
          after_state: afterState,
          ip_address: '127.0.0.1',
          created_at: newLog.created_at
        });
        if (error) {
          console.warn('Gagal mencatat audit log ke Supabase:', error.message);
        }
      } catch (err: any) {
        console.warn('Audit log Supabase exception:', err);
      }
    })();
  }

  return newLog;
}

/**
 * Helper untuk menyamarkan nama para pihak bagi peran Admin (BR-16)
 */
function maskLogForAdmin(log: AuditLog): AuditLog {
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
}

/**
 * BR-16: Admin cannot read data para pihak, even in audit trail
 */
export function getMaskedAuditLogsForRole(role: UserRole): AuditLog[] {
  const logs = getStoredAuditLogs();
  if (role !== 'ADMIN') {
    return logs;
  }
  return logs.map(maskLogForAdmin);
}

/**
 * Mengambil log audit secara live dari Supabase jika terhubung,
 * atau fallback ke LocalStorage jika offline/belum terhubung.
 */
export async function fetchAuditLogs(role: UserRole): Promise<AuditLog[]> {
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error } = await client
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false });

      if (!error && data && data.length > 0) {
        let mapped = data as AuditLog[];
        if (role === 'ADMIN') {
          mapped = mapped.map(maskLogForAdmin);
        }
        return mapped;
      }
    } catch (e) {
      console.warn('Gagal membaca audit logs dari Supabase, beralih ke lokal:', e);
    }
  }

  return getMaskedAuditLogsForRole(role);
}