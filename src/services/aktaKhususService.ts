import { AktaKhusus, AktaKhususInput, UserRole } from '../types';
import { getSupabaseClient } from '../core/supabase/client';
import { saveAuditLog } from './auditService';
import { generateUUID } from '../utils/uuid';
import { sanitizeTime, sanitizeAndValidateDate, getPeriodeMonth } from '../utils/dateFormatter';
import { fetchAllDeeds } from './aktaService';

export const STORAGE_KEY_AKTA_KHUSUS = 'rekapta_deeds_khusus';

export function getStoredAnomalyDeeds(): AktaKhusus[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_KEY_AKTA_KHUSUS);
    if (!raw) return [];
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function saveStoredAnomalyDeeds(deeds: AktaKhusus[]): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_AKTA_KHUSUS, JSON.stringify(deeds));
  }
}

/**
 * Natural sorting helper for deed and repertorium numbers (e.g. 102, 102a, 102b, 103)
 */
export function naturalCompare(a: string | number, b: string | number): number {
  const strA = String(a).trim();
  const strB = String(b).trim();

  return strA.localeCompare(strB, undefined, {
    numeric: true,
    sensitivity: 'base'
  });
}

/**
 * Record a single anomaly deed into the isolated akta_khusus table.
 * Crucial constraint: Does NOT touch or increment counter_repertorium or counter_akta_bulanan!
 */
export async function recordAktaKhusus(
  input: AktaKhususInput,
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; akta?: AktaKhusus; error?: string }> {
  // RBAC: Hanya Notaris yang memiliki wewenang hukum mencatat akta khusus/sisipan
  if (actorRole !== 'NOTARIS') {
    return {
      success: false,
      error: 'Akses ditolak: Hanya Pejabat Notaris yang berwenang mencatat akta bernomor khusus.'
    };
  }

  const cleanNomorRep = String(input.nomor_repertorium || '').trim();
  const cleanNomorAkta = String(input.nomor_akta || '').trim();
  const cleanAlasan = String(input.alasan_khusus || '').trim();

  if (!cleanNomorRep) {
    return { success: false, error: 'Nomor Repertorium (teks/string) wajib diisi.' };
  }
  if (!cleanNomorAkta) {
    return { success: false, error: 'Nomor Akta (teks/string) wajib diisi.' };
  }
  if (!cleanAlasan) {
    return { success: false, error: 'Alasan penomoran khusus/sisipan wajib dicantumkan oleh Notaris.' };
  }
  if (!input.nama_akta || !input.nama_akta.trim()) {
    return { success: false, error: 'Nama/Judul akta wajib diisi.' };
  }
  if (!input.para_pihak || !input.para_pihak.trim()) {
    return { success: false, error: 'Para pihak wajib diisi.' };
  }

  const dateCheck = sanitizeAndValidateDate(input.tanggal_akta);
  if (!dateCheck.isValid) {
    return { success: false, error: `Tanggal tidak valid: ${dateCheck.error || 'gunakan format dd-mm-yyyy'}` };
  }

  const timeCheck = sanitizeTime(input.jam_akta);
  if (!timeCheck.isValid) {
    return { success: false, error: `Format jam tidak valid: ${timeCheck.error || 'gunakan format 24 jam (HH:mm / HH.mm)'}` };
  }

  const validDateIso = dateCheck.iso;
  const validTimeFormatted = timeCheck.formatted;
  const fullJam = validTimeFormatted.length === 5 ? `${validTimeFormatted}:00` : validTimeFormatted;
  const waktuAktaIso = `${validDateIso}T${validTimeFormatted}:00`;
  const periode = getPeriodeMonth(validDateIso) + '-01';

  const newAnomaly: AktaKhusus = {
    id: generateUUID(),
    nomor_akta: cleanNomorAkta,
    periode,
    nomor_repertorium: cleanNomorRep,
    tanggal_akta: validDateIso,
    jam_akta: validTimeFormatted,
    waktu_akta: waktuAktaIso,
    nama_akta: input.nama_akta.trim(),
    jenis_akta: input.jenis_akta || 'Lainnya / Umum',
    para_pihak: input.para_pihak.trim(),
    sifat_akta: input.sifat_akta.trim() || input.nama_akta.trim(),
    bentuk_dokumen: input.bentuk_dokumen || 'Minuta',
    status: 'AKTIF',
    alasan_khusus: cleanAlasan,
    created_by: `user-${actorRole.toLowerCase()}`,
    created_by_name: actorName,
    created_at: new Date().toISOString(),
    committed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    is_khusus: true
  };

  // 1. Simpan ke Supabase jika terhubung (tabel terpisah: akta_khusus)
  const client = getSupabaseClient();
  if (client) {
    try {
      const { error: dbError } = await client.from('akta_khusus').insert({
        id: newAnomaly.id,
        nomor_akta: newAnomaly.nomor_akta,
        periode: newAnomaly.periode,
        nomor_repertorium: newAnomaly.nomor_repertorium,
        tanggal_akta: newAnomaly.tanggal_akta,
        jam_akta: fullJam,
        waktu_akta: newAnomaly.waktu_akta,
        nama_akta: newAnomaly.nama_akta,
        jenis_akta: newAnomaly.jenis_akta,
        para_pihak: newAnomaly.para_pihak,
        sifat_akta: newAnomaly.sifat_akta,
        bentuk_dokumen: newAnomaly.bentuk_dokumen,
        status: newAnomaly.status,
        alasan_khusus: newAnomaly.alasan_khusus,
        created_by_name: actorName,
        created_at: newAnomaly.created_at,
        committed_at: newAnomaly.committed_at,
        updated_at: newAnomaly.updated_at
      });

      if (dbError) {
        console.warn('[akta_khusus] Supabase insert note:', dbError.message);
      }
    } catch (err: any) {
      console.warn('[akta_khusus] Gagal koneksi Supabase:', err?.message);
    }
  }

  // 2. Simpan ke mirror lokal
  const existing = getStoredAnomalyDeeds();
  // Cegah duplikasi nomor repertorium khusus yang sama
  const duplicateIndex = existing.findIndex(e => e.nomor_repertorium.toLowerCase() === cleanNomorRep.toLowerCase());
  if (duplicateIndex !== -1) {
    return {
      success: false,
      error: `Nomor Repertorium "${cleanNomorRep}" sudah terdaftar pada daftar akta khusus.`
    };
  }

  saveStoredAnomalyDeeds([...existing, newAnomaly]);

  // 3. Catat ke Immutable Audit Log
  saveAuditLog(
    actorName,
    actorRole,
    'INSERT',
    'akta_khusus',
    newAnomaly.id,
    `Akta Khusus No. ${newAnomaly.nomor_akta} / R-${newAnomaly.nomor_repertorium}`,
    null,
    {
      nomor_akta: newAnomaly.nomor_akta,
      nomor_repertorium: newAnomaly.nomor_repertorium,
      tanggal_akta: newAnomaly.tanggal_akta,
      alasan_khusus: newAnomaly.alasan_khusus,
      catatan_arsip: 'Disimpan pada tabel terpisah akta_khusus tanpa mengubah counter kumulatif.'
    }
  );

  return { success: true, akta: newAnomaly };
}

/**
 * Fetch all special deeds from Supabase and local storage
 */
export async function fetchAllAnomalyDeeds(filter?: {
  periodeMonth?: string;
  searchQuery?: string;
}): Promise<AktaKhusus[]> {
  const client = getSupabaseClient();
  let deeds: AktaKhusus[] = [];

  if (client) {
    try {
      let query = client.from('akta_khusus').select('*');
      if (filter?.periodeMonth) {
        query = query.like('tanggal_akta', `${filter.periodeMonth}%`);
      }
      const { data, error } = await query;
      if (!error && data) {
        deeds = (data as any[]).map(d => ({
          ...d,
          jam_akta: d.jam_akta ? String(d.jam_akta).substring(0, 5) : '09:00',
          is_khusus: true
        }));
        saveStoredAnomalyDeeds(deeds);
      } else {
        deeds = getStoredAnomalyDeeds();
      }
    } catch {
      deeds = getStoredAnomalyDeeds();
    }
  } else {
    deeds = getStoredAnomalyDeeds();
  }

  let filtered = [...deeds];
  if (filter?.periodeMonth) {
    filtered = filtered.filter(d => d.tanggal_akta.startsWith(filter.periodeMonth!));
  }
  if (filter?.searchQuery) {
    const q = filter.searchQuery.toLowerCase();
    filtered = filtered.filter(d =>
      d.nama_akta.toLowerCase().includes(q) ||
      d.para_pihak.toLowerCase().includes(q) ||
      d.nomor_akta.toLowerCase().includes(q) ||
      d.nomor_repertorium.toLowerCase().includes(q)
    );
  }

  return filtered.sort((a, b) => naturalCompare(a.nomor_repertorium, b.nomor_repertorium));
}

/**
 * Delete an anomaly deed
 */
export async function deleteAktaKhusus(
  id: string,
  actorName: string,
  actorRole: UserRole
): Promise<{ success: boolean; error?: string }> {
  if (actorRole !== 'NOTARIS') {
    return { success: false, error: 'Akses ditolak: Hanya Notaris yang berwenang menghapus akta khusus.' };
  }

  const existing = getStoredAnomalyDeeds();
  const target = existing.find(e => e.id === id);
  if (!target) {
    return { success: false, error: 'Data akta khusus tidak ditemukan.' };
  }

  const client = getSupabaseClient();
  if (client) {
    try {
      await client.from('akta_khusus').delete().eq('id', id);
    } catch (err: any) {
      console.warn('Gagal menghapus dari Supabase akta_khusus:', err?.message);
    }
  }

  const updated = existing.filter(e => e.id !== id);
  saveStoredAnomalyDeeds(updated);

  saveAuditLog(
    actorName,
    actorRole,
    'DELETE',
    'akta_khusus',
    id,
    `Hapus Akta Khusus No. ${target.nomor_akta} / R-${target.nomor_repertorium}`,
    target,
    { deleted_at: new Date().toISOString(), deleted_by: actorName }
  );

  return { success: true };
}

export type UnifiedDeed = {
  id: string;
  nomor_akta: string | number;
  periode: string;
  nomor_repertorium: string | number;
  tanggal_akta: string;
  jam_akta: string;
  waktu_akta: string;
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  sifat_akta: string;
  bentuk_dokumen: string;
  status: 'AKTIF' | 'BATAL';
  alasan_pembatalan?: string | null;
  is_khusus?: boolean;
  alasan_khusus?: string;
  created_by_name?: string;
};

/**
 * Merges regular deeds and anomaly deeds for report generation without distinct badges.
 * Natural sort orders entries smoothly (e.g. 102, 102a, 103).
 */
export async function fetchMergedDeedsForReport(periodeMonth?: string): Promise<UnifiedDeed[]> {
  const [regularDeeds, anomalyDeeds] = await Promise.all([
    fetchAllDeeds({ periodeMonth }),
    fetchAllAnomalyDeeds({ periodeMonth })
  ]);

  const regularUnified: UnifiedDeed[] = regularDeeds.map(d => ({
    id: d.id,
    nomor_akta: d.nomor_akta,
    periode: d.periode,
    nomor_repertorium: d.nomor_repertorium,
    tanggal_akta: d.tanggal_akta,
    jam_akta: d.jam_akta,
    waktu_akta: d.waktu_akta,
    nama_akta: d.nama_akta,
    jenis_akta: d.jenis_akta,
    para_pihak: d.para_pihak,
    sifat_akta: d.sifat_akta,
    bentuk_dokumen: d.bentuk_dokumen,
    status: d.status,
    alasan_pembatalan: d.alasan_pembatalan,
    is_khusus: false,
    created_by_name: d.created_by_name
  }));

  const anomalyUnified: UnifiedDeed[] = anomalyDeeds.map(d => ({
    id: d.id,
    nomor_akta: d.nomor_akta,
    periode: d.periode,
    nomor_repertorium: d.nomor_repertorium,
    tanggal_akta: d.tanggal_akta,
    jam_akta: d.jam_akta,
    waktu_akta: d.waktu_akta,
    nama_akta: d.nama_akta,
    jenis_akta: d.jenis_akta,
    para_pihak: d.para_pihak,
    sifat_akta: d.sifat_akta,
    bentuk_dokumen: d.bentuk_dokumen,
    status: d.status,
    is_khusus: true,
    alasan_khusus: d.alasan_khusus,
    created_by_name: d.created_by_name
  }));

  const combined = [...regularUnified, ...anomalyUnified];

  // Natural sort: first by date, then by time, then natural sort on repertorium number
  return combined.sort((a, b) => {
    // 1. Sort by date
    if (a.tanggal_akta !== b.tanggal_akta) {
      return a.tanggal_akta.localeCompare(b.tanggal_akta);
    }
    // 2. Sort by natural repertorium number (e.g. 1234, 1234a, 1235)
    const repCompare = naturalCompare(a.nomor_repertorium, b.nomor_repertorium);
    if (repCompare !== 0) return repCompare;
    // 3. Sort by natural deed number
    return naturalCompare(a.nomor_akta, b.nomor_akta);
  });
}