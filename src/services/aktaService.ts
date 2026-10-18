import { Akta, AktaInput, BentukDokumen, UserRole } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import { validateChronology, combineDateTime } from '../utils/validationRules';
import { getPeriodeMonth } from '../utils/dateFormatter';
import { saveAuditLog } from './auditService';
import { generateUUID } from '../utils/uuid';
import {
  getStoredDeeds,
  saveStoredDeeds,
  getStoredCounterRepertorium,
  saveStoredCounterRepertorium,
  getStoredMonthlyCounters,
  saveStoredMonthlyCounters
} from './migrationService';

export interface LedgerFilterOptions {
  searchQuery?: string;
  status?: 'ALL' | 'AKTIF' | 'BATAL';
  jenisAkta?: string;
  startDate?: string;
  endDate?: string;
  periodeMonth?: string; // 'YYYY-MM'
  userRole?: UserRole;
}

export async function fetchAllDeeds(filter?: LedgerFilterOptions): Promise<Akta[]> {
  const client = getSupabaseClient();
  let deeds: Akta[] = [];

  if (client) {
    try {
      let query = client
        .from('akta')
        .select('*')
        .order('nomor_repertorium', { ascending: true });

      if (filter?.status && filter.status !== 'ALL') {
        query = query.eq('status', filter.status);
      }
      if (filter?.jenisAkta && filter.jenisAkta !== 'ALL') {
        query = query.eq('jenis_akta', filter.jenisAkta);
      }
      if (filter?.startDate) {
        query = query.gte('tanggal_akta', filter.startDate);
      }
      if (filter?.endDate) {
        query = query.lte('tanggal_akta', filter.endDate);
      }

      const { data, error } = await query;
      if (!error && data) {
        deeds = data as Akta[];
        if (!filter || Object.keys(filter).length === 0) {
          saveStoredDeeds(deeds);
        }
      } else {
        deeds = getStoredDeeds();
      }
    } catch {
      deeds = getStoredDeeds();
    }
  } else {
    deeds = getStoredDeeds();
  }

  // Filter in memory for local responsiveness & fallback
  let filtered = [...deeds];

  if (filter?.searchQuery) {
    const q = filter.searchQuery.toLowerCase();
    filtered = filtered.filter(
      d =>
        d.nama_akta.toLowerCase().includes(q) ||
        d.para_pihak.toLowerCase().includes(q) ||
        String(d.nomor_akta).includes(q) ||
        String(d.nomor_repertorium).includes(q) ||
        d.sifat_akta.toLowerCase().includes(q)
    );
  }

  if (filter?.status && filter.status !== 'ALL') {
    filtered = filtered.filter(d => d.status === filter.status);
  }

  if (filter?.jenisAkta && filter.jenisAkta !== 'ALL') {
    filtered = filtered.filter(d => d.jenis_akta === filter.jenisAkta);
  }

  if (filter?.startDate) {
    filtered = filtered.filter(d => d.tanggal_akta >= filter.startDate!);
  }

  if (filter?.endDate) {
    filtered = filtered.filter(d => d.tanggal_akta <= filter.endDate!);
  }

  if (filter?.periodeMonth) {
    filtered = filtered.filter(d => d.tanggal_akta.startsWith(filter.periodeMonth!));
  }

  // BR-16: Admin cannot read data para pihak
  if (filter?.userRole === 'ADMIN') {
    filtered = filtered.map(d => ({
      ...d,
      para_pihak: '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***'
    }));
  }

  return filtered;
}

export function getLastCommittedDeed(): Akta | null {
  const deeds = getStoredDeeds();
  if (!deeds.length) return null;
  // Sort by nomor_repertorium descending
  const sorted = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
  return sorted[0] || null;
}

/**
 * Record a single deed (FR-01, FR-02, FR-03, FR-04, FR-05)
 */
export async function recordSingleAkta(
  input: AktaInput,
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; akta?: Akta; error?: string; errorCode?: string }> {
  const client = getSupabaseClient();

  // Try live Supabase RPC first if configured
  if (client) {
    try {
      const { data, error } = await client.rpc('catat_akta', {
        p_tanggal: input.tanggal_akta,
        p_jam: input.jam_akta.length === 5 ? `${input.jam_akta}:00` : input.jam_akta,
        p_nama_akta: input.nama_akta,
        p_jenis_akta: input.jenis_akta,
        p_para_pihak: input.para_pihak,
        p_sifat_akta: input.sifat_akta,
        p_bentuk_dokumen: input.bentuk_dokumen,
        p_actor_name: actorName,
        p_actor_role: actorRole
      });

      if (!error && data && data.length > 0) {
        const row = data[0];
        const newAkta: Akta = {
          id: row.out_id,
          nomor_akta: row.out_nomor_akta,
          periode: getPeriodeMonth(input.tanggal_akta),
          nomor_repertorium: row.out_nomor_repertorium,
          tanggal_akta: input.tanggal_akta,
          jam_akta: input.jam_akta,
          waktu_akta: row.out_waktu_akta,
          nama_akta: input.nama_akta,
          jenis_akta: input.jenis_akta,
          para_pihak: input.para_pihak,
          sifat_akta: input.sifat_akta,
          bentuk_dokumen: input.bentuk_dokumen,
          status: 'AKTIF',
          created_by: `user-${actorRole.toLowerCase()}`,
          created_by_name: actorName,
          created_at: new Date().toISOString(),
          committed_at: new Date().toISOString(),
          updated_at: new Date().toISOString()
        };

        // Sync local storage mirror
        const localDeeds = getStoredDeeds();
        saveStoredDeeds([...localDeeds, newAkta]);
        saveStoredCounterRepertorium({
          id: 1,
          last_number: row.out_nomor_repertorium,
          last_waktu_akta: row.out_waktu_akta,
          updated_at: new Date().toISOString()
        });
        return { success: true, akta: newAkta };
      } else if (error) {
        // Return clear error message from Postgres / Supabase
        return { 
          success: false, 
          error: `Supabase Error: ${error.message} (Kode: ${error.code})`,
          errorCode: error.message.includes('E-KRONO') ? error.message.substring(0, 10) : 'E-DB-01'
        };
      }
    } catch (rpcErr: any) {
      console.error('Supabase RPC call failed:', rpcErr);
      return {
        success: false,
        error: `Gagal menyimpan ke basis data Supabase: ${rpcErr?.message || 'Periksa koneksi atau izin RLS.'}`,
        errorCode: 'E-SUPABASE-FAIL'
      };
    }
  }

  // Local Transactional Engine (Accurately mirrors PostgreSQL Stored Procedure catat_akta)
  const counterRep = getStoredCounterRepertorium();
  const lastTimestamp = counterRep.last_waktu_akta;

  // 1. Validate chronology & 15-minute interval (BR-05 & BR-06)
  const chronoValidation = validateChronology(input.tanggal_akta, input.jam_akta, lastTimestamp);
  if (!chronoValidation.valid) {
    return {
      success: false,
      error: chronoValidation.message,
      errorCode: chronoValidation.code
    };
  }

  // 2. Monthly counter allocation (reset to 1 on new month - BR-01)
  const periode = getPeriodeMonth(input.tanggal_akta);
  const monthlyCounters = getStoredMonthlyCounters();
  const currentMonthLastNumber = monthlyCounters[periode] || 0;
  const nextNomorAkta = currentMonthLastNumber + 1;
  monthlyCounters[periode] = nextNomorAkta;
  saveStoredMonthlyCounters(monthlyCounters);

  // 3. Repertorium cumulative allocation (BR-02)
  const nextNomorRepertorium = counterRep.last_number + 1;
  const newWaktuAkta = combineDateTime(input.tanggal_akta, input.jam_akta);

  counterRep.last_number = nextNomorRepertorium;
  counterRep.last_waktu_akta = newWaktuAkta;
  counterRep.updated_at = new Date().toISOString();
  saveStoredCounterRepertorium(counterRep);

  // 4. Create Akta & Repertorium records
  const newAkta: Akta = {
    id: generateUUID(),
    nomor_akta: nextNomorAkta,
    periode,
    nomor_repertorium: nextNomorRepertorium,
    tanggal_akta: input.tanggal_akta,
    jam_akta: input.jam_akta,
    waktu_akta: newWaktuAkta,
    nama_akta: input.nama_akta,
    jenis_akta: input.jenis_akta,
    para_pihak: input.para_pihak,
    sifat_akta: input.sifat_akta,
    bentuk_dokumen: input.bentuk_dokumen,
    status: 'AKTIF',
    created_by: `user-${actorRole.toLowerCase()}`,
    created_by_name: actorName,
    created_at: new Date().toISOString(),
    committed_at: new Date().toISOString(),
    updated_at: new Date().toISOString()
  };

  const deeds = getStoredDeeds();
  saveStoredDeeds([...deeds, newAkta]);

  // 5. Append-only Audit Trail (BR-12, FR-11)
  saveAuditLog(
    actorName,
    actorRole,
    'INSERT',
    'akta',
    newAkta.id,
    `Akta No. ${nextNomorAkta} / R-${nextNomorRepertorium}`,
    null,
    {
      nomor_akta: nextNomorAkta,
      nomor_repertorium: nextNomorRepertorium,
      tanggal_akta: input.tanggal_akta,
      jam_akta: input.jam_akta,
      nama_akta: input.nama_akta,
      para_pihak: input.para_pihak
    }
  );

  return { success: true, akta: newAkta };
}

/**
 * FR-10: Official Deed Cancellation (Notaris only, mandatory reason, number remains attached)
 */
export async function cancelAkta(
  aktaId: string,
  reason: string,
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  if (actorRole !== 'NOTARIS') {
    return { success: false, error: 'Akses ditolak: Hanya Pejabat Notaris yang berwenang membatalkan akta resmi (FR-10).' };
  }

  if (!reason || !reason.trim()) {
    return { success: false, error: 'Alasan pembatalan wajib diisi secara lengkap (FR-10).' };
  }

  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  if (targetIndex === -1) {
    return { success: false, error: 'Data akta tidak ditemukan.' };
  }

  const target = deeds[targetIndex];
  if (target.status === 'BATAL') {
    return { success: false, error: 'Akta ini sudah dibatalkan sebelumnya.' };
  }

  const beforeState = { ...target };
  const updated: Akta = {
    ...target,
    status: 'BATAL',
    alasan_pembatalan: reason.trim(),
    cancelled_by: `user-${actorRole.toLowerCase()}`,
    cancelled_by_name: actorName,
    updated_at: new Date().toISOString()
  };

  deeds[targetIndex] = updated;
  saveStoredDeeds(deeds);

  // Record audit log
  saveAuditLog(
    actorName,
    actorRole,
    'CANCEL',
    'akta',
    updated.id,
    `Akta No. ${updated.nomor_akta} / R-${updated.nomor_repertorium}`,
    beforeState,
    {
      status: 'BATAL',
      alasan_pembatalan: reason.trim(),
      cancelled_by_name: actorName
    }
  );

  return { success: true };
}

/**
 * Non-numbering field correction (FR-07, BR-15)
 * Staf input can only edit their own deed; Notaris can edit all.
 * Number, repertorium, date, and time cannot be modified!
 */
export async function correctAkta(
  aktaId: string,
  updates: {
    nama_akta?: string;
    jenis_akta?: string;
    para_pihak?: string;
    sifat_akta?: string;
    bentuk_dokumen?: BentukDokumen;
  },
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  if (actorRole === 'ADMIN') {
    return { success: false, error: 'Admin tidak berwenang mengoreksi data akta (BR-16).' };
  }

  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  if (targetIndex === -1) {
    return { success: false, error: 'Data akta tidak ditemukan.' };
  }

  const target = deeds[targetIndex];

  // RBAC check: Staf Input can only edit deeds they created
  if (actorRole === 'STAF_INPUT') {
    if (target.created_by_name && target.created_by_name !== actorName) {
      return { 
        success: false, 
        error: `Akses ditolak: Staf Input hanya dapat mengoreksi data pada akta miliknya sendiri (BR-16). Akta ini dibuat oleh ${target.created_by_name}.` 
      };
    }
  }

  if (target.status === 'BATAL') {
    return { success: false, error: 'Akta yang berstatus BATAL tidak dapat dikoreksi.' };
  }

  const beforeState = { ...target };
  const updated: Akta = {
    ...target,
    nama_akta: updates.nama_akta?.trim() || target.nama_akta,
    jenis_akta: updates.jenis_akta || target.jenis_akta,
    para_pihak: updates.para_pihak?.trim() || target.para_pihak,
    sifat_akta: updates.sifat_akta?.trim() || target.sifat_akta,
    bentuk_dokumen: updates.bentuk_dokumen || target.bentuk_dokumen,
    updated_at: new Date().toISOString()
  };

  deeds[targetIndex] = updated;
  saveStoredDeeds(deeds);

  // Record audit log
  saveAuditLog(
    actorName,
    actorRole,
    'UPDATE',
    'akta',
    updated.id,
    `Akta No. ${updated.nomor_akta} / R-${updated.nomor_repertorium}`,
    beforeState,
    updates
  );

  return { success: true };
}