import { Akta, AktaClassificationMeta, AktaInput, BentukDokumen, UserRole } from '../types';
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
import { classifyNotaryDeed } from '../utils/classifier';
import { DICTIONARY_VERSION, getActiveDictionarySync, resolveDashboardGroupFromJenisAkta } from './dictionaryService';

export interface LedgerFilterOptions {
  searchQuery?: string;
  status?: 'ALL' | 'AKTIF' | 'BATAL';
  dashboardGroup?: string;
  jenisAkta?: string;
  jenisAktaList?: string[];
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

export type LatestCommittedDeed = Pick<
  Akta,
  'nomor_akta' | 'nomor_repertorium' | 'tanggal_akta' | 'nama_akta' | 'para_pihak' | 'created_by_name'
>;

export async function fetchLatestCommittedDeed(
  userRole?: UserRole
): Promise<LatestCommittedDeed | null> {
  const client = getSupabaseClient();

  if (client) {
    try {
      if (userRole === 'ADMIN') {
        const { data, error } = await client
          .from('akta')
          .select('nomor_akta, nomor_repertorium, tanggal_akta, nama_akta, created_by_name')
          .order('nomor_repertorium', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error) {
          console.warn('Latest deed query failed, falling back to local storage:', error);
        } else if (data) {
          return {
            ...data,
            para_pihak: '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***',
          };
        } else {
          return null;
        }
      } else {
        const { data, error } = await client
          .from('akta')
          .select('nomor_akta, nomor_repertorium, tanggal_akta, nama_akta, para_pihak, created_by_name')
          .order('nomor_repertorium', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (error) {
          console.warn('Latest deed query failed, falling back to local storage:', error);
        } else if (data) {
          return data;
        } else {
          return null;
        }
      }
    } catch (error) {
      console.warn('Latest deed request failed, falling back to local storage:', error);
    }
  }

  const cachedDeed = getLastCommittedDeed();
  if (!cachedDeed) return null;

  const latestDeed: LatestCommittedDeed = {
    nomor_akta: cachedDeed.nomor_akta,
    nomor_repertorium: cachedDeed.nomor_repertorium,
    tanggal_akta: cachedDeed.tanggal_akta,
    nama_akta: cachedDeed.nama_akta,
    para_pihak: cachedDeed.para_pihak,
    created_by_name: cachedDeed.created_by_name,
  };
  return userRole === 'ADMIN'
    ? { ...latestDeed, para_pihak: '*** DIRAHASIAKAN DARI ADMIN (BR-16) ***' }
    : latestDeed;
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
    jenisAktaList = [],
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
      const hasGroupFilter = Boolean(options.dashboardGroup && options.dashboardGroup !== 'ALL');
      let query = client
        .from('akta')
        .select(
          hasGroupFilter ? '*, akta_klasifikasi!inner(*)' : '*, akta_klasifikasi(*)',
          { count: 'exact' }
        );

      if (hasGroupFilter) {
        query = query.eq('akta_klasifikasi.dashboard_group', options.dashboardGroup!);
      }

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
        deeds = (data as any[]).map((d) => {
          const rawMeta = Array.isArray(d.akta_klasifikasi)
            ? d.akta_klasifikasi[0]
            : d.akta_klasifikasi;

          const { akta_klasifikasi: _omit, ...rest } = d;

          return {
            ...rest,
            classification: rawMeta ?? undefined,
            jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00',
            waktu_akta: d.waktu_akta
              ? String(d.waktu_akta).replace(' ', 'T').substring(0, 16)
              : `${d.tanggal_akta}T${d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00'}`
          };
        }) as Akta[];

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

  if (jenisAktaList && jenisAktaList.length > 0) {
    allDeeds = allDeeds.filter(d => jenisAktaList.includes(d.jenis_akta));
  } else if (jenisAkta && jenisAkta !== 'ALL') {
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
      const buildQuery = () => {
        let query = client
          .from('akta')
          .select('*, akta_klasifikasi(*)')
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

        return query;
      };

      // Pagination: menghindari batas maksimum 1.000 baris PostgREST.
      const PAGE_SIZE = 1000;
      const allRows: any[] = [];
      let fetchError = false;

      for (let offset = 0; ; offset += PAGE_SIZE) {
        const { data: chunk, error } = await buildQuery()
          .range(offset, offset + PAGE_SIZE - 1);

        if (error || !chunk) {
          fetchError = true;
          break;
        }

        allRows.push(...chunk);

        if (chunk.length < PAGE_SIZE) {
          break;
        }
      }

      if (!fetchError) {
        deeds = allRows.map((d) => ({
          ...d,
          jam_akta: d.jam_akta
            ? String(d.jam_akta).substring(0, 5)
            : '09:00',
          waktu_akta: d.waktu_akta
            ? String(d.waktu_akta).replace(' ', 'T').substring(0, 16)
            : `${d.tanggal_akta}T${d.jam_akta
              ? String(d.jam_akta).substring(0, 5)
              : '09:00'}`
        })) as Akta[];

        if (!filter || Object.keys(filter).length === 0) {
          saveStoredDeeds(deeds);
        }
      } else {
        deeds = getStoredDeeds().map((d) => ({
          ...d,
          jam_akta: d.jam_akta
            ? String(d.jam_akta).substring(0, 5)
            : '09:00'
        }));
      }
    } catch {
      deeds = getStoredDeeds().map((d) => ({
        ...d,
        jam_akta: d.jam_akta
          ? String(d.jam_akta).substring(0, 5)
          : '09:00'
      }));
    }
  } else {
    deeds = getStoredDeeds().map((d) => ({
      ...d,
      jam_akta: d.jam_akta
        ? String(d.jam_akta).substring(0, 5)
        : '09:00'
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
    filtered = filtered.filter(d =>
      d.tanggal_akta.startsWith(filter.periodeMonth!)
    );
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

export async function fetchDeedCount(): Promise<number> {
  const client = getSupabaseClient();
  if (!client) {
    return getStoredDeeds().length;
  }

  try {
    const { count, error } = await client
      .from('akta')
      .select('id', { count: 'exact', head: true });

    if (error) {
      console.warn('Database deed count query failed, falling back to local storage:', error);
      return getStoredDeeds().length;
    }

    return count ?? 0;
  } catch (error) {
    console.warn('Database deed count request failed, falling back to local storage:', error);
    return getStoredDeeds().length;
  }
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

        // Bangun metadata dari input UI, atau hitung otomatis jika UI belum mengirimnya
        const fallbackEval = !input.classification ? classifyNotaryDeed(input.nama_akta) : null;
        const resolvedGroup = input.classification?.dashboard_group
          ?? fallbackEval?.category?.dashboardGroup
          ?? resolveDashboardGroupFromJenisAkta(input.jenis_akta);

        const meta: AktaClassificationMeta = input.classification ?? {
          category_id: fallbackEval?.category?.id ?? null,
          dashboard_group: resolvedGroup,
          jenis_akta_snapshot: input.jenis_akta,
          status: fallbackEval?.status ?? 'UNKNOWN',
          match_method: fallbackEval?.matchMethod ?? 'NONE',
          confidence: fallbackEval?.confidence ?? 0,
          dictionary_version: DICTIONARY_VERSION,
          is_manual_override:
            Boolean(fallbackEval?.category?.name) &&
            fallbackEval?.category?.name !== input.jenis_akta,
        };

        const { error: metaError } = await client.rpc('simpan_klasifikasi_akta', {
          p_akta_id: row.out_id,
          p_category_id: meta.category_id,
          p_dashboard_group: meta.dashboard_group,
          p_jenis_akta_snapshot: meta.jenis_akta_snapshot || input.jenis_akta,
          p_status: meta.status,
          p_match_method: meta.match_method,
          p_confidence: meta.confidence,
          p_dictionary_version: meta.dictionary_version,
          p_is_manual_override: meta.is_manual_override,
          p_alasan_koreksi: meta.alasan_koreksi ?? null,
          p_actor_name: actorName,
        });

        if (metaError) {
          console.warn('Akta tersimpan, namun gagal menyimpan snapshot klasifikasi:', metaError.message);
        }

        newAkta.classification = meta;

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

  // 1. Validate chronology & interval (BR-05: 5 mins general / 2 mins fidusia, & BR-06)
  const isFidusia = /fidusia/i.test(input.nama_akta || '') || /fidusia/i.test(input.jenis_akta || '');
  const minInterval = isFidusia ? 2 : 5;

  const chronoValidation = validateChronology(input.tanggal_akta, input.jam_akta, lastTimestamp, minInterval, input.nama_akta);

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

  const client = getSupabaseClient();
  if (client) {
    try {
      const rpcPayload = {
        p_id: aktaId,
        p_alasan: reason.trim()
      };

      let rpcSuccess = false;
      let lastErrorMessage = '';

      // 1. Panggil RPC batalkan_akta (Prosedur DB menangani akta, repertorium, dan audit_logs sekaligus)
      const { error: rpcError } = await client.rpc('batalkan_akta', rpcPayload);

      if (!rpcError) {
        rpcSuccess = true;
      } else {
        lastErrorMessage = rpcError.message;

        if (rpcError.message.includes('schema cache') || rpcError.message.includes('does not exist')) {
          const { error: aliasErr } = await client.rpc('cancel_akta', rpcPayload);
          if (!aliasErr) {
            rpcSuccess = true;
          } else {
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
        const isSchemaCacheError =
          lastErrorMessage.toLowerCase().includes('schema cache') ||
          lastErrorMessage.toLowerCase().includes('pgrst202');

        if (isSchemaCacheError) {
          return {
            success: false,
            error: `Fungsi "public.batalkan_akta" belum terdeteksi di cache Supabase (PGRST202).`
          };
        }

        return {
          success: false,
          error: `Database menolak pembatalan akta: ${lastErrorMessage}`
        };
      }

      // 2. Sync local storage mirror secara instan untuk UI
      if (target && targetIndex !== -1) {
        deeds[targetIndex] = {
          ...target,
          status: 'BATAL',
          alasan_pembatalan: reason.trim(),
          cancelled_by_name: actorName,
          updated_at: new Date().toISOString()
        };
        saveStoredDeeds(deeds);
      }

      // KUNCI: Langsung return agar TIDAK memanggil .update('repertorium') atau saveAuditLog() client!
      return { success: true };

    } catch (err: any) {
      console.error('Exception saat membatalkan akta:', err);
      return {
        success: false,
        error: `Kesalahan jaringan saat membatalkan akta: ${err?.message || 'Database tidak merespons.'}`
      };
    }
  }

  // Standalone / Offline Fallback (Hanya jika client === null)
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
    alasan_koreksi?: string;
    classification?: AktaClassificationMeta;
  },
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  const deeds = getStoredDeeds();
  const targetIndex = deeds.findIndex(d => d.id === aktaId);
  const target = targetIndex !== -1 ? deeds[targetIndex] : null;

  if (actorRole === 'STAF_INPUT' && target) {
    if (target.created_by_name && target.created_by_name !== actorName) {
      return {
        success: false,
        error: `Akses ditolak: Staf Input hanya dapat mengoreksi data pada akta miliknya sendiri. Akta ini dibuat oleh ${target.created_by_name}.`
      };
    }
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      const namaVal = (updates.nama_akta !== undefined ? updates.nama_akta : (target?.nama_akta ?? '')).trim();
      const jenisVal = updates.jenis_akta || target?.jenis_akta || 'Lainnya / Umum';
      const pihakVal = (updates.para_pihak !== undefined ? updates.para_pihak : (target?.para_pihak ?? '')).trim();
      const sifatVal = (updates.sifat_akta !== undefined ? updates.sifat_akta : (target?.sifat_akta || namaVal)).trim();
      const bentukVal = updates.bentuk_dokumen || target?.bentuk_dokumen || 'Minuta';
      const currentStatus = target?.status || 'AKTIF';

      const rpcPayload = {
        p_id: aktaId,
        p_nama_akta: namaVal,
        p_jenis_akta: jenisVal,
        p_para_pihak: pihakVal,
        p_sifat_akta: sifatVal,
        p_bentuk_dokumen: bentukVal,
        p_status: currentStatus,
      };

      let rpcSuccess = false;
      let lastErrorMessage = '';

      // 1. Panggil RPC utama: koreksi_akta
      const { error: rpcError } = await client.rpc('koreksi_akta', rpcPayload);

      if (!rpcError) {
        rpcSuccess = true;
      } else {
        lastErrorMessage = rpcError.message;

        if (rpcError.message.includes('schema cache') || rpcError.message.includes('does not exist')) {
          const { error: aliasErr } = await client.rpc('update_akta', rpcPayload);
          if (!aliasErr) {
            rpcSuccess = true;
          } else {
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
            error: `Fungsi "public.koreksi_akta" belum terdeteksi di cache PostgREST Supabase (PGRST202).`
          };
        }

        return {
          success: false,
          error: `Database menolak koreksi akta: ${lastErrorMessage}`
        };
      }

      let appliedOverrideMeta: AktaClassificationMeta | undefined;

      if (updates.classification || updates.jenis_akta) {
        const nextJenis = updates.jenis_akta || target?.jenis_akta || 'Lainnya / Umum';
        const matchedCat = getActiveDictionarySync().find(
          (cat) => cat.name.toLowerCase() === nextJenis.trim().toLowerCase()
        );
        appliedOverrideMeta = updates.classification ?? {
          category_id: matchedCat?.id ?? null,
          dashboard_group: matchedCat?.dashboardGroup ?? resolveDashboardGroupFromJenisAkta(nextJenis),
          jenis_akta_snapshot: nextJenis,
          status: 'MANUAL_OVERRIDE',
          match_method: 'MANUAL',
          confidence: 100,
          dictionary_version: DICTIONARY_VERSION,
          is_manual_override: true,
          alasan_koreksi: updates.alasan_koreksi ?? 'Koreksi kategori akta',
        };

        const { error: klsError } = await client.rpc('simpan_klasifikasi_akta', {
          p_akta_id: aktaId,
          p_category_id: appliedOverrideMeta.category_id,
          p_dashboard_group: appliedOverrideMeta.dashboard_group,
          p_jenis_akta_snapshot: appliedOverrideMeta.jenis_akta_snapshot,
          p_status: appliedOverrideMeta.status,
          p_match_method: appliedOverrideMeta.match_method,
          p_confidence: appliedOverrideMeta.confidence,
          p_dictionary_version: appliedOverrideMeta.dictionary_version,
          p_is_manual_override: appliedOverrideMeta.is_manual_override,
          p_alasan_koreksi: appliedOverrideMeta.alasan_koreksi ?? null,
          p_actor_name: actorName,
        });
        if (klsError) {
          console.warn('Koreksi tersimpan, snapshot klasifikasi gagal diperbarui:', klsError.message);
          appliedOverrideMeta = undefined; // cermin lokal tetap sama dengan database
        }
      }

      // 2. Sync local storage mirror secara instan untuk UI
      if (target && targetIndex !== -1) {
        deeds[targetIndex] = {
          ...target,
          nama_akta: updates.nama_akta !== undefined ? updates.nama_akta.trim() : target.nama_akta,
          jenis_akta: updates.jenis_akta || target.jenis_akta,
          classification: appliedOverrideMeta ?? target.classification,
          para_pihak: updates.para_pihak !== undefined ? updates.para_pihak.trim() : target.para_pihak,
          sifat_akta: updates.sifat_akta !== undefined ? updates.sifat_akta.trim() : target.sifat_akta,
          bentuk_dokumen: updates.bentuk_dokumen || target.bentuk_dokumen,
          updated_at: new Date().toISOString()
        };
        saveStoredDeeds(deeds);
      }

      // KUNCI: Langsung return agar TIDAK memanggil .update('repertorium') atau saveAuditLog() client!
      return { success: true };

    } catch (err: any) {
      console.error('Exception saat update akta ke Supabase:', err);
      return {
        success: false,
        error: `Kesalahan jaringan saat memperbarui Supabase: ${err?.message || 'Gagal menghubungi database.'}`
      };
    }
  }

  // Standalone / Offline Fallback (Hanya jika client === null)
  if (target && targetIndex !== -1) {
    const beforeState = { ...target };
    const updated: Akta = {
      ...target,
      nama_akta: updates.nama_akta !== undefined ? updates.nama_akta.trim() : target.nama_akta,
      jenis_akta: updates.jenis_akta || target.jenis_akta,
      para_pihak: updates.para_pihak !== undefined ? updates.para_pihak.trim() : target.para_pihak,
      sifat_akta: updates.sifat_akta !== undefined ? updates.sifat_akta.trim() : target.sifat_akta,
      bentuk_dokumen: updates.bentuk_dokumen || target.bentuk_dokumen,
      updated_at: new Date().toISOString()
    };

    deeds[targetIndex] = updated;
    saveStoredDeeds(deeds);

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
 * Penghapusan akta terakhir melalui RPC Supabase.
 * Penghapusan akta, repertorium, counter, dan audit
 * diproses secara atomik di database.
 */
export async function deleteAkta(
  aktaId: string,
  actorRole: UserRole,
  deleteReason?: string
): Promise<{ success: boolean; message?: string; error?: string }> {

  // Validasi awal di frontend.
  // Otorisasi sesungguhnya tetap dilakukan oleh RPC.
  if (actorRole !== 'ADMIN' && actorRole !== 'NOTARIS') {
    return {
      success: false,
      error: 'Akses ditolak: Hanya Administrator atau Notaris yang dapat menghapus akta.'
    };
  }

  const reason = deleteReason?.trim();

  if (!reason) {
    return {
      success: false,
      error: 'Alasan penghapusan wajib diisi.'
    };
  }

  const client = getSupabaseClient();

  // Database merupakan Source of Truth.
  // Tidak boleh menghapus hanya dari local storage.
  if (!client) {
    return {
      success: false,
      error: 'E-SOT-BLOCKED: Koneksi Supabase tidak tersedia. Penghapusan dibatalkan.'
    };
  }

  try {
    // Eksekusi satu RPC untuk seluruh proses penghapusan.
    const { data, error: dbError } = await client.rpc(
      'hapus_akta_terakhir',
      {
        p_akta_id: aktaId,
        p_alasan_penghapusan: reason
      }
    );

    if (dbError) {
      console.error('Supabase delete RPC error:', dbError);

      return {
        success: false,
        error: dbError.message || 'Gagal menghapus akta melalui database.'
      };
    }

    if (!data || data.success !== true) {
      return {
        success: false,
        error: data?.message || 'Database tidak mengonfirmasi penghapusan akta.'
      };
    }

    // Bersihkan local storage mirror setelah RPC berhasil.
    // Kegagalan mirror tidak membatalkan transaksi database.
    try {
      const deeds = getStoredDeeds();
      const updatedDeeds = deeds.filter(d => d.id !== aktaId);

      saveStoredDeeds(updatedDeeds);
    } catch (storageError) {
      console.warn(
        'Gagal memperbarui local storage mirror:',
        storageError
      );
    }

    // Audit DELETE sudah dicatat oleh RPC.
    // Jangan memanggil saveAuditLog() lagi.

    return {
      success: true,
      message: data.message || 'Akta terakhir berhasil dihapus.'
    };

  } catch (err: unknown) {
    const message = err instanceof Error
      ? err.message
      : 'Gagal berkomunikasi dengan database.';

    console.error('Delete akta exception:', err);

    return {
      success: false,
      error: message
    };
  }
}
