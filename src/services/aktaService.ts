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

export interface LedgerPaginationOptions extends LedgerFilterOptions {
  page?: number;
  pageSize?: number;
  sortBy?: 'nomor_repertorium' | 'nomor_akta' | 'tanggal_akta';
  sortOrder?: 'asc' | 'desc';
}

export interface PaginatedDeedsResult {
  data: Akta[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export async function fetchPaginatedDeeds(
  options: LedgerPaginationOptions = {}
): Promise<PaginatedDeedsResult> {
  const {
    page = 1,
    pageSize = 20,
    searchQuery = '',
    status = 'ALL',
    jenisAkta = 'ALL',
    startDate,
    endDate,
    periodeMonth,
    userRole,
    sortBy = 'nomor_repertorium',
    sortOrder = 'desc'
  } = options;

  const validPage = Math.max(1, page);
  const validPageSize = Math.max(1, Math.min(100, pageSize));
  const from = (validPage - 1) * validPageSize;
  const to = from + validPageSize - 1;

  const client = getSupabaseClient();
  let deeds: Akta[] = [];
  let totalCount = 0;

  if (client) {
    try {
      let query = client
        .from('akta')
        .select('*', { count: 'exact' });

      if (status && status !== 'ALL') {
        query = query.eq('status', status);
      }
      if (jenisAkta && jenisAkta !== 'ALL') {
        query = query.eq('jenis_akta', jenisAkta);
      }
      if (startDate) {
        query = query.gte('tanggal_akta', startDate);
      }
      if (endDate) {
        query = query.lte('tanggal_akta', endDate);
      }
      if (periodeMonth) {
        query = query.like('tanggal_akta', `${periodeMonth}%`);
      }

      const trimmedSearch = searchQuery.trim();
      if (trimmedSearch) {
        const sanitized = trimmedSearch.replace(/[,()]/g, ' ').trim();
        const isNumeric = /^\d+$/.test(sanitized);
        if (isNumeric) {
          const num = parseInt(sanitized, 10);
          query = query.or(
            `nomor_akta.eq.${num},nomor_repertorium.eq.${num},nama_akta.ilike.%${sanitized}%,para_pihak.ilike.%${sanitized}%,sifat_akta.ilike.%${sanitized}%`
          );
        } else {
          query = query.or(
            `nama_akta.ilike.%${sanitized}%,para_pihak.ilike.%${sanitized}%,sifat_akta.ilike.%${sanitized}%,jenis_akta.ilike.%${sanitized}%`
          );
        }
      }

      query = query
        .order(sortBy, { ascending: sortOrder === 'asc' })
        .range(from, to);

      const { data, count, error } = await query;

      if (!error && data) {
        totalCount = count !== null ? count : data.length;
        deeds = (data as any[]).map((d) => ({
          ...d,
          jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00',
          waktu_akta: d.waktu_akta
            ? String(d.waktu_akta).replace(' ', 'T').substring(0, 16)
            : `${d.tanggal_akta}T${d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'}`
        })) as Akta[];

        // BR-16: Admin cannot read data para pihak
        if (userRole === 'ADMIN') {
          deeds = deeds.map(d => ({
            ...d,
            para_pihak: '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***'
          }));
        }

        return {
          data: deeds,
          totalCount,
          page: validPage,
          pageSize: validPageSize,
          totalPages: Math.ceil(totalCount / validPageSize) || 1
        };
      }
    } catch (e) {
      console.warn('Database paginated query error, falling back to local storage:', e);
    }
  }

  // Fallback to local stored deeds
  let allDeeds = getStoredDeeds().map((d) => ({
    ...d,
    jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'
  }));

  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase().trim();
    allDeeds = allDeeds.filter(
      d =>
        d.nama_akta.toLowerCase().includes(q) ||
        d.para_pihak.toLowerCase().includes(q) ||
        String(d.nomor_akta).includes(q) ||
        String(d.nomor_repertorium).includes(q) ||
        d.sifat_akta.toLowerCase().includes(q)
    );
  }

  if (status && status !== 'ALL') {
    allDeeds = allDeeds.filter(d => d.status === status);
  }

  if (jenisAkta && jenisAkta !== 'ALL') {
    allDeeds = allDeeds.filter(d => d.jenis_akta === jenisAkta);
  }

  if (startDate) {
    allDeeds = allDeeds.filter(d => d.tanggal_akta >= startDate);
  }

  if (endDate) {
    allDeeds = allDeeds.filter(d => d.tanggal_akta <= endDate);
  }

  if (periodeMonth) {
    allDeeds = allDeeds.filter(d => d.tanggal_akta.startsWith(periodeMonth));
  }

  allDeeds.sort((a, b) => {
    let valA = a[sortBy];
    let valB = b[sortBy];
    if (valA < valB) return sortOrder === 'asc' ? -1 : 1;
    if (valA > valB) return sortOrder === 'asc' ? 1 : -1;
    return 0;
  });

  totalCount = allDeeds.length;
  deeds = allDeeds.slice(from, to + 1);

  if (userRole === 'ADMIN') {
    deeds = deeds.map(d => ({
      ...d,
      para_pihak: '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***'
    }));
  }

  return {
    data: deeds,
    totalCount,
    page: validPage,
    pageSize: validPageSize,
    totalPages: Math.ceil(totalCount / validPageSize) || 1
  };
}

export async function fetchAllDeeds(filter?: LedgerFilterOptions): Promise<Akta[]> {
  const client = getSupabaseClient();
  let deeds: Akta[] = [];

  if (client) {
    try {
      let query = client
        .from('akta')
        .select('*')
        .order('nomor_repertorium', { ascending: false });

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
        deeds = (data as any[]).map((d) => ({
          ...d,
          jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00',
          waktu_akta: d.waktu_akta
            ? String(d.waktu_akta).replace(' ', 'T').substring(0, 16)
            : `${d.tanggal_akta}T${d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'}`
        })) as Akta[];
        if (!filter || Object.keys(filter).length === 0) {
          saveStoredDeeds(deeds);
        }
      } else {
        deeds = getStoredDeeds().map((d) => ({
          ...d,
          jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'
        }));
      }
    } catch {
      deeds = getStoredDeeds().map((d) => ({
        ...d,
        jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'
      }));
    }
  } else {
    deeds = getStoredDeeds().map((d) => ({
      ...d,
      jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'
    }));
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
  } else {
    // Single Source of Truth (SOT) Enforcement:
    // User explicitly mandated: Block numbering transactions until Supabase is validly connected
    return {
      success: false,
      error: 'Transaksi penomoran diblokir: Supabase belum terhubung. Sebagai Single Source of Truth (SOT), penomoran wajib dialokasikan langsung melalui PostgreSQL untuk mencegah race condition. Harap sambungkan Supabase terlebih dahulu di bilah status Basis Data.',
      errorCode: 'E-SOT-BLOCKED'
    };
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
  if (actorRole !== 'NOTARIS' && actorRole !== 'ADMIN') {
    return { success: false, error: 'Akses ditolak: Hanya Pejabat Notaris atau Administrator yang berwenang membatalkan akta resmi (FR-10).' };
  }

  if (!reason || !reason.trim()) {
    return { success: false, error: 'Alasan pembatalan wajib diisi secara lengkap (FR-10).' };
  }

  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  const target = targetIndex !== -1 ? deeds[targetIndex] : null;

  if (target && target.status === 'BATAL') {
    return { success: false, error: 'Akta ini sudah dibatalkan sebelumnya.' };
  }

  // Sinkronisasi ke Supabase menggunakan Stored Function / RPC (SECURITY DEFINER)
  // Memungkinkan pembatalan akta secara aman saat tabel akta dibatasi hanya SELECT
  // Menggunakan skema aman berbasis auth.jwt() tanpa passing parameter aktor dari klien
  const client = getSupabaseClient();
  if (client) {
    try {
      const rpcPayload = {
        p_id: aktaId,
        p_alasan: reason.trim()
      };

      let rpcSuccess = false;
      let lastErrorMessage = '';

      // 1. Panggil RPC batalkan_akta (skema JWT: p_id dan p_alasan)
      const { error: rpcError } = await client.rpc('batalkan_akta', rpcPayload);

      if (!rpcError) {
        rpcSuccess = true;
      } else {
        lastErrorMessage = rpcError.message;

        // Coba alias cancel_akta jika fungsi batalkan_akta belum ada
        if (rpcError.message.includes('schema cache') || rpcError.message.includes('does not exist')) {
          const { error: aliasErr } = await client.rpc('cancel_akta', rpcPayload);
          if (!aliasErr) {
            rpcSuccess = true;
          } else {
            // Coba payload dengan legacy parameter jika versi fungsi lama terpasang
            const legacyPayload = {
              p_id: aktaId,
              p_alasan: reason.trim(),
              p_actor_name: actorName,
              p_actor_role: actorRole
            };
            const { error: legacyErr } = await client.rpc('batalkan_akta', legacyPayload);
            if (!legacyErr) {
              rpcSuccess = true;
            }
          }
        }
      }

      if (!rpcSuccess) {
        // Diagnosis pesan error yang informatif
        const isSchemaCacheError =
          lastErrorMessage.toLowerCase().includes('schema cache') ||
          lastErrorMessage.toLowerCase().includes('pgrst202');

        if (isSchemaCacheError) {
          return {
            success: false,
            error: `Fungsi "public.batalkan_akta" belum terdeteksi di cache Supabase (PGRST202). Solusi: Jalankan "GRANT EXECUTE ON FUNCTION public.batalkan_akta TO anon, authenticated, service_role;" dan "NOTIFY pgrst, 'reload schema';" pada SQL Editor Supabase.`
          };
        }

        return {
          success: false,
          error: `Database menolak pembatalan akta: ${lastErrorMessage}`
        };
      }

      // Sinkronisasi status ke tabel repertorium jika ada
      try {
        await client.from('repertorium').update({ status: 'BATAL' }).eq('akta_id', aktaId);
      } catch {
        // Abaikan jika tabel repertorium dihandle langsung oleh trigger / fungsi database
      }
    } catch (err: any) {
      console.error('Exception saat membatalkan akta:', err);
      return {
        success: false,
        error: `Kesalahan jaringan saat membatalkan akta: ${err?.message || 'Database tidak merespons.'}`
      };
    }
  }

  // Sinkronisasi ke local storage mirror HANYA setelah database berhasil
  if (target && targetIndex !== -1) {
    const beforeState = { ...target };
    const updated: Akta = {
      ...target,
      status: 'BATAL',
      alasan_pembatalan: reason.trim(),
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
  }

  return { success: true };
}

/**
 * Non-numbering field correction (FR-07, BR-15)
 * Notaris and Admin have full edit rights. Staf Input can edit their own deeds.
 * Number, repertorium, date, and time cannot be modified!
 * Menggunakan PostgreSQL Stored Function koreksi_akta (SECURITY DEFINER)
 */
export async function correctAkta(
  aktaId: string,
  updates: {
    nama_akta?: string;
    jenis_akta?: string;
    para_pihak?: string;
    sifat_akta?: string;
    bentuk_dokumen?: BentukDokumen;
    status?: 'AKTIF' | 'BATAL';
  },
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  const target = targetIndex !== -1 ? deeds[targetIndex] : null;

  // RBAC check: Staf Input can only edit deeds they created
  if (actorRole === 'STAF_INPUT' && target) {
    if (target.created_by_name && target.created_by_name !== actorName) {
      return { 
        success: false, 
        error: `Akses ditolak: Staf Input hanya dapat mengoreksi data pada akta miliknya sendiri. Akta ini dibuat oleh ${target.created_by_name}.` 
      };
    }
  }

  // Sinkronisasi perubahan ke Supabase menggunakan Stored Function / RPC koreksi_akta (SECURITY DEFINER)
  // Memungkinkan pengeditan data akta secara aman meskipun tabel akta dibatasi hanya SELECT
  const client = getSupabaseClient();
  if (client) {
    try {
      const namaVal = (updates.nama_akta !== undefined ? updates.nama_akta : (target?.nama_akta ?? '')).trim();
      const jenisVal = updates.jenis_akta || target?.jenis_akta || 'Lainnya / Umum';
      const pihakVal = (updates.para_pihak !== undefined ? updates.para_pihak : (target?.para_pihak ?? '')).trim();
      const sifatVal = (updates.sifat_akta !== undefined ? updates.sifat_akta : (target?.sifat_akta || namaVal)).trim();
      const bentukVal = updates.bentuk_dokumen || target?.bentuk_dokumen || 'Minuta';
      const statusVal = updates.status || target?.status || 'AKTIF';

      const rpcPayload = {
        p_id: aktaId,
        p_nama_akta: namaVal,
        p_jenis_akta: jenisVal,
        p_para_pihak: pihakVal,
        p_sifat_akta: sifatVal,
        p_bentuk_dokumen: bentukVal,
        p_status: statusVal,
      };

      let rpcSuccess = false;
      let lastErrorMessage = '';

      // 1. Panggil RPC utama: koreksi_akta (skema JWT modern: identitas aktor diambil otomatis dari auth.jwt())
      const { error: rpcError } = await client.rpc('koreksi_akta', rpcPayload);

      if (!rpcError) {
        rpcSuccess = true;
      } else {
        lastErrorMessage = rpcError.message;

        // Coba alias update_akta jika database memakai nama fungsi alternatif
        if (rpcError.message.includes('schema cache') || rpcError.message.includes('does not exist')) {
          const { error: aliasErr } = await client.rpc('update_akta', rpcPayload);
          if (!aliasErr) {
            rpcSuccess = true;
          } else {
            // Coba payload legacy jika ada fungsi versi lama yang membutuhkan p_actor_name
            const legacyPayload = {
              ...rpcPayload,
              p_actor_name: actorName,
              p_actor_role: actorRole
            };
            const { error: legacyErr } = await client.rpc('koreksi_akta', legacyPayload);
            if (!legacyErr) {
              rpcSuccess = true;
            }
          }
        }
      }

      if (!rpcSuccess) {
        const isSchemaCacheError =
          lastErrorMessage.toLowerCase().includes('schema cache') ||
          lastErrorMessage.toLowerCase().includes('pgrst202');

        if (isSchemaCacheError) {
          return {
            success: false,
            error: `Fungsi "public.koreksi_akta" belum terdeteksi di cache PostgREST Supabase (PGRST202). Solusi: Jalankan "GRANT EXECUTE ON FUNCTION public.koreksi_akta TO anon, authenticated, service_role;" dan "NOTIFY pgrst, 'reload schema';" pada SQL Editor Supabase.`
          };
        }

        return {
          success: false,
          error: `Database menolak koreksi akta: ${lastErrorMessage}`
        };
      }

      // Sinkronisasi juga ke tabel repertorium jika ada perubahan terkait
      try {
        const repPayload: Record<string, any> = {};
        if (updates.nama_akta !== undefined) repPayload.nama_akta = updates.nama_akta.trim();
        if (updates.para_pihak !== undefined) repPayload.para_pihak = updates.para_pihak.trim();
        if (updates.status !== undefined) repPayload.status = updates.status;
        if (Object.keys(repPayload).length > 0) {
          await client.from('repertorium').update(repPayload).eq('akta_id', aktaId);
        }
      } catch {
        // abaikan
      }
    } catch (err: any) {
      console.error('Exception saat update akta ke Supabase:', err);
      return {
        success: false,
        error: `Kesalahan jaringan saat memperbarui Supabase: ${err?.message || 'Gagal menghubungi database.'}`
      };
    }
  }

  // Sinkronisasi ke local storage mirror HANYA setelah database berhasil
  if (target && targetIndex !== -1) {
    const beforeState = { ...target };
    const updated: Akta = {
      ...target,
      nama_akta: updates.nama_akta !== undefined ? updates.nama_akta.trim() : target.nama_akta,
      jenis_akta: updates.jenis_akta || target.jenis_akta,
      para_pihak: updates.para_pihak !== undefined ? updates.para_pihak.trim() : target.para_pihak,
      sifat_akta: updates.sifat_akta !== undefined ? updates.sifat_akta.trim() : target.sifat_akta,
      bentuk_dokumen: updates.bentuk_dokumen || target.bentuk_dokumen,
      status: updates.status || target.status,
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
  }

  return { success: true };
}

/**
 * Penghapusan akta dari Buku Repertorium (Admin & Notaris)
 * Menghapus data dari Supabase (jika terhubung), membersihkan dari local storage mirror,
 * dan mencatat ke immutable audit logs.
 */
export async function deleteAkta(
  aktaId: string,
  actorName: string,
  actorRole: UserRole,
  deleteReason?: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (actorRole !== 'ADMIN' && actorRole !== 'NOTARIS') {
    return {
      success: false,
      error: 'Akses ditolak: Hanya Administrator atau Notaris yang memiliki wewenang untuk menghapus akta.'
    };
  }

  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  if (targetIndex === -1) {
    return { success: false, error: 'Data akta tidak ditemukan pada sistem.' };
  }

  const target = deeds[targetIndex];
  const beforeState = { ...target };

  // 1. Hapus dari Supabase jika terhubung
  const client = getSupabaseClient();
  if (client) {
    try {
      const { data, error: dbError } = await client
        .from('akta')
        .delete()
        .eq('id', aktaId)
        .select();

      if (dbError) {
        console.error('Supabase delete error:', dbError);
        return {
          success: false,
          error: `Supabase menolak penghapusan akta: ${dbError.message} (Kode: ${dbError.code || 'DB_ERROR'}).`
        };
      }

      if (!data || data.length === 0) {
        return {
          success: false,
          error: 'Penghapusan tidak berpengaruh pada database Supabase (0 baris terhapus). Kemungkinan diblokir oleh trigger atau kebijakan RLS.'
        };
      }

      // Hapus dari tabel repertorium jika ada korelasi
      try {
        await client.from('repertorium').delete().eq('id', aktaId);
      } catch {
        // abaikan jika tidak ada tabel terpisah
      }
    } catch (err: any) {
      return {
        success: false,
        error: `Kesalahan koneksi saat menghapus akta: ${err?.message || 'Gagal berkomunikasi dengan basis data.'}`
      };
    }
  }

  // 2. Hapus dari local storage mirror
  const updatedDeeds = deeds.filter(d => d.id !== aktaId);
  saveStoredDeeds(updatedDeeds);

  // 3. Catat ke Audit Trail (Append-only)
  saveAuditLog(
    actorName,
    actorRole,
    'DELETE',
    'akta',
    target.id,
    `Akta No. ${target.nomor_akta} / R-${target.nomor_repertorium}`,
    beforeState,
    {
      deleted_at: new Date().toISOString(),
      deleted_by_name: actorName,
      deleted_by_role: actorRole,
      alasan_penghapusan: deleteReason || 'Dihapus dari Buku Repertorium'
    }
  );

  return {
    success: true,
    message: `Akta No. ${target.nomor_akta} (R-${target.nomor_repertorium}) "${target.nama_akta}" berhasil dihapus dari Buku Repertorium.`
  };
}