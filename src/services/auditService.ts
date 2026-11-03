import { AuditLog, AuditAction, UserRole, PaginatedAuditResult } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import { generateUUID } from '../utils/uuid';
import { getCachedClientIp, getClientIp } from './ipService';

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
  const initialIp = getCachedClientIp();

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
    ip_address: initialIp,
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
        const realIp = await getClientIp();
        const finalIp = (realIp && realIp !== '127.0.0.1 (Lokal)') ? realIp : initialIp;

        // Update local storage jika IP baru selesai ter-resolve
        if (finalIp !== initialIp && typeof window !== 'undefined') {
          newLog.ip_address = finalIp;
          const currentNow = getStoredAuditLogs();
          const idx = currentNow.findIndex(l => l.id === logId);
          if (idx !== -1) {
            currentNow[idx].ip_address = finalIp;
            localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(currentNow));
          }
        }

        if (client) {
          const cleanDbIp = finalIp.replace(/\s*\(.*\)$/, '').trim();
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
            ip_address: cleanDbIp,
            created_at: newLog.created_at
          });
          if (error) {
            console.warn('Gagal mencatat audit log ke Supabase:', error.message);
          }}
        } catch (err: any) {
          console.warn('Audit log Supabase exception:', err);
        }
      }) ();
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


  export interface FetchPaginatedAuditLogsParams {
    page?: number;
    pageSize?: number;
    searchQuery?: string;
    actionFilter?: string;
    startDate?: string;
    endDate?: string;
    userRole: UserRole;
  }

  /**
   * Mengambil log audit dengan paginasi dan filter langsung (database Supabase / Local storage).
   */
  export async function fetchPaginatedAuditLogs(
    params: FetchPaginatedAuditLogsParams
  ): Promise<PaginatedAuditResult> {
    const page = Math.max(1, params.page || 1);
    const pageSize = Math.max(1, params.pageSize || 15);
    const { searchQuery, actionFilter, startDate, endDate, userRole } = params;

    // 1. Ekstrak string murni YYYY-MM-DD untuk menghindari proteksi input bertumpuk
    const cleanStartDate = startDate ? startDate.split('T')[0] : '';
    const cleanEndDate = endDate ? endDate.split('T')[0] : '';

    // 2. Hitung timestamp ISO murni sesuai Timezone Lokal (WIB)
    const startIso = cleanStartDate ? new Date(`${cleanStartDate}T00:00:00`).toISOString() : undefined;
    const endIso = cleanEndDate ? new Date(`${cleanEndDate}T23:59:59.999`).toISOString() : undefined;

    const client = getSupabaseClient();
    if (client) {
      try {
        let query = client.from('audit_logs').select('*', { count: 'exact' });

        if (actionFilter && actionFilter !== 'ALL') {
          query = query.eq('action', actionFilter);
        }

        // Gunakan ISO String yang sudah terkonversi tepat dengan timezone lokal
        if (startIso) {
          query = query.gte('created_at', startIso);
        }

        if (endIso) {
          query = query.lte('created_at', endIso);
        }

        if (searchQuery && searchQuery.trim()) {
          const q = searchQuery.trim();
          query = query.or(`actor_name.ilike.%${q}%,record_identifier.ilike.%${q}%,action.ilike.%${q}%,ip_address.ilike.%${q}%`);
        }

        const from = (page - 1) * pageSize;
        const to = from + pageSize - 1;

        const { data, count, error } = await query
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
          .range(from, to);

        if (!error && data !== null) {
          let mapped = data as AuditLog[];
          if (userRole === 'ADMIN') {
            mapped = mapped.map(maskLogForAdmin);
          }
          const totalCount = count !== null && count !== undefined ? count : mapped.length;
          return {
            data: mapped,
            totalCount,
            page,
            pageSize,
            totalPages: Math.ceil(totalCount / pageSize) || 1
          };
        }
      } catch (e) {
        console.warn('Gagal membaca paginasi audit logs dari Supabase, beralih ke lokal:', e);
      }
    }

    // Fallback ke penyimpanan lokal / mirror
    let logs = getMaskedAuditLogsForRole(userRole);

    if (actionFilter && actionFilter !== 'ALL') {
      logs = logs.filter(l => l.action === actionFilter);
    }

    if (startIso) {
      const startMs = new Date(startIso).getTime();
      logs = logs.filter(l => new Date(l.created_at).getTime() >= startMs);
    }

    if (endIso) {
      const endMs = new Date(endIso).getTime();
      logs = logs.filter(l => new Date(l.created_at).getTime() <= endMs);
    }

    if (searchQuery && searchQuery.trim()) {
      const q = searchQuery.trim().toLowerCase();
      logs = logs.filter(l =>
        (l.actor_name && l.actor_name.toLowerCase().includes(q)) ||
        (l.record_identifier && l.record_identifier.toLowerCase().includes(q)) ||
        (l.action && l.action.toLowerCase().includes(q)) ||
        (l.ip_address && l.ip_address.toLowerCase().includes(q))
      );
    }

    const totalCount = logs.length;
    const totalPages = Math.ceil(totalCount / pageSize) || 1;
    const from = (page - 1) * pageSize;
    const paginatedData = logs.slice(from, from + pageSize);

    return {
      data: paginatedData,
      totalCount,
      page,
      pageSize,
      totalPages
    };
  }