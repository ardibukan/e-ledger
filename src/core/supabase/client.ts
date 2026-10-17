import { createClient, SupabaseClient } from '@supabase/supabase-js';

const STORAGE_KEY_URL = 'rekapta_supabase_url';
const STORAGE_KEY_KEY = 'rekapta_supabase_anon_key';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
}

export interface TableCheckDetail {
  tableName: string;
  exists: boolean;
  accessible: boolean;
  errorMessage?: string;
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
  latencyMs?: number;
  tables?: TableCheckDetail[];
  rpcAvailable?: boolean;
  rpcErrorMessage?: string;
  lastCounterRep?: number;
}

let activeClient: SupabaseClient | null = null;
let currentConfig: SupabaseConfig = {
  url: '',
  anonKey: ''
};

export function getSavedSupabaseConfig(): SupabaseConfig {
  if (typeof window === 'undefined') {
    return { url: '', anonKey: '' };
  }
  const envUrl = (import.meta as any).env?.VITE_SUPABASE_URL || '';
  const envKey = (import.meta as any).env?.VITE_SUPABASE_ANON_KEY || '';

  const storedUrl = localStorage.getItem(STORAGE_KEY_URL);
  const storedKey = localStorage.getItem(STORAGE_KEY_KEY);

  return {
    url: (storedUrl || envUrl || '').trim(),
    anonKey: (storedKey || envKey || '').trim()
  };
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  const cleanUrl = url.trim();
  const cleanKey = anonKey.trim();

  if (typeof window !== 'undefined') {
    if (cleanUrl && cleanKey) {
      localStorage.setItem(STORAGE_KEY_URL, cleanUrl);
      localStorage.setItem(STORAGE_KEY_KEY, cleanKey);
    } else {
      localStorage.removeItem(STORAGE_KEY_URL);
      localStorage.removeItem(STORAGE_KEY_KEY);
    }
  }
  currentConfig = { url: cleanUrl, anonKey: cleanKey };
  if (cleanUrl && cleanKey) {
    try {
      activeClient = createClient(cleanUrl, cleanKey, {
        auth: {
          persistSession: true,
          autoRefreshToken: true
        }
      });
    } catch {
      activeClient = null;
    }
  } else {
    activeClient = null;
  }
}

export function getSupabaseClient(): SupabaseClient | null {
  if (!activeClient) {
    const cfg = getSavedSupabaseConfig();
    currentConfig = cfg;
    if (cfg.url && cfg.anonKey) {
      try {
        activeClient = createClient(cfg.url, cfg.anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true
          }
        });
      } catch (e) {
        console.warn('Failed to initialize Supabase client:', e);
        activeClient = null;
      }
    }
  }
  return activeClient;
}

/**
 * Uji koneksi LIVE nyata ke Supabase Cloud (PostgreSQL)
 * Memverifikasi:
 * 1. Ping REST API Gateway (Latency)
 * 2. Keberadaan 7 tabel inti (counter_repertorium, counter_akta_bulanan, batch_logs, batch_staging, akta, repertorium, audit_logs)
 * 3. Izin RLS (Row Level Security) untuk akses anon/authenticated
 * 4. Ketersediaan Stored Procedure catat_akta()
 */
export async function testSupabaseConnection(url: string, anonKey: string): Promise<ConnectionTestResult> {
  const cleanUrl = (url || '').trim();
  const cleanKey = (anonKey || '').trim();

  if (!cleanUrl || !cleanKey) {
    return { success: false, message: 'URL dan Anon Key wajib diisi lengkap.' };
  }

  const startTime = Date.now();

  try {
    const testClient = createClient(cleanUrl, cleanKey, {
      auth: { persistSession: false }
    });

    const tablesToCheck = [
      'counter_repertorium',
      'counter_akta_bulanan',
      'batch_logs',
      'batch_staging',
      'akta',
      'repertorium',
      'audit_logs'
    ];

    const tableResults: TableCheckDetail[] = [];
    let lastCounter = 1850;

    for (const tbl of tablesToCheck) {
      try {
        const { data, error } = await testClient.from(tbl).select('*').limit(1);
        if (error) {
          const isMissingTable =
            error.code === '42P01' ||
            error.message?.toLowerCase().includes('does not exist') ||
            error.message?.toLowerCase().includes('relation');
          const isRlsError =
            error.code === '42501' ||
            error.message?.toLowerCase().includes('permission denied') ||
            error.message?.toLowerCase().includes('row-level security');

          tableResults.push({
            tableName: tbl,
            exists: !isMissingTable,
            accessible: !error,
            errorMessage: isMissingTable
              ? `Tabel ${tbl} belum dibuat di Supabase`
              : isRlsError
              ? `Tabel ${tbl} terdeteksi, tetapi izin diblokir RLS`
              : error.message
          });
        } else {
          if (tbl === 'counter_repertorium' && data && data.length > 0) {
            lastCounter = data[0].last_number || 1850;
          }
          tableResults.push({
            tableName: tbl,
            exists: true,
            accessible: true
          });
        }
      } catch (err: any) {
        tableResults.push({
          tableName: tbl,
          exists: false,
          accessible: false,
          errorMessage: err?.message || 'Gagal query tabel'
        });
      }
    }

    // Check Stored Procedure catat_akta()
    let rpcAvailable = false;
    let rpcErrorMessage = '';
    try {
      // Panggil catat_akta dengan parameter dummy untuk verifikasi eksistensi routine
      // Jika fungsi ada, validasi tanggal/jam atau parameter akan dievaluasi oleh Postgres
      const { error: rpcErr } = await testClient.rpc('catat_akta', {
        p_tanggal: '1970-01-01',
        p_jam: '00:00:00',
        p_nama_akta: '__PROBE_CHECK__',
        p_jenis_akta: 'PROBE',
        p_para_pihak: 'PROBE',
        p_sifat_akta: 'PROBE',
        p_bentuk_dokumen: 'Minuta',
        p_actor_name: 'System Probe',
        p_actor_role: 'ADMIN'
      });

      if (!rpcErr) {
        rpcAvailable = true;
      } else {
        // Jika errornya adalah E-KRONO (kronologis ditolak) atau parameter, berarti fungsi SUDAH TERDAFTAR dan dieksekusi oleh Postgres!
        if (
          rpcErr.message?.includes('E-KRONO') ||
          rpcErr.message?.includes('violates') ||
          rpcErr.code === 'P0001'
        ) {
          rpcAvailable = true;
        } else if (
          rpcErr.code === '42883' ||
          rpcErr.message?.toLowerCase().includes('could not find the function') ||
          rpcErr.message?.toLowerCase().includes('does not exist')
        ) {
          rpcAvailable = false;
          rpcErrorMessage = 'Stored procedure catat_akta() belum terpasang di database Supabase.';
        } else if (rpcErr.code === '42501') {
          rpcAvailable = false;
          rpcErrorMessage = 'Izin eksekusi catat_akta() belum diberikan ke anon/authenticated (GRANT EXECUTE).';
        } else {
          // Fungsi ada tetapi mengembalikan pesan lain
          rpcAvailable = true;
        }
      }
    } catch (e: any) {
      rpcErrorMessage = e?.message || 'Gagal menguji stored procedure catat_akta';
    }

    const latencyMs = Date.now() - startTime;
    const missingTables = tableResults.filter((t) => !t.exists);
    const blockedTables = tableResults.filter((t) => t.exists && !t.accessible);

    if (missingTables.length > 0) {
      return {
        success: false,
        latencyMs,
        lastCounterRep: lastCounter,
        tables: tableResults,
        rpcAvailable,
        rpcErrorMessage,
        message: `Koneksi ke host Supabase BERHASIL (${latencyMs}ms), namun ${missingTables.length} tabel belum terbentuk (${missingTables.map((t) => t.tableName).join(', ')}). Buka Skrip SQL Migrasi dan jalankan seluruh isi skrip di menu SQL Editor Supabase.`
      };
    }

    if (blockedTables.length > 0) {
      return {
        success: false,
        latencyMs,
        lastCounterRep: lastCounter,
        tables: tableResults,
        rpcAvailable,
        rpcErrorMessage,
        message: `Koneksi Supabase terhubung (${latencyMs}ms), namun akses ke ${blockedTables.length} tabel diblokir oleh RLS (${blockedTables.map((t) => t.tableName).join(', ')}). Harap jalankan bagian RLS Policy pada Skrip SQL di SQL Editor.`
      };
    }

    if (!rpcAvailable) {
      return {
        success: false,
        latencyMs,
        lastCounterRep: lastCounter,
        tables: tableResults,
        rpcAvailable: false,
        rpcErrorMessage,
        message: `Koneksi Supabase terhubung & 7 tabel lengkap (${latencyMs}ms), namun Stored Procedure catat_akta() belum siap: ${rpcErrorMessage || 'Jalankan CREATE FUNCTION catat_akta pada SQL Editor.'}`
      };
    }

    return {
      success: true,
      latencyMs,
      lastCounterRep: lastCounter,
      tables: tableResults,
      rpcAvailable: true,
      message: `Terhubung PENUH ke Supabase (${latencyMs}ms)! Semua 7 tabel (termasuk batch_logs & batch_staging) serta Stored Procedure catat_akta() siap digunakan untuk transaksi atomik.`
    };
  } catch (err: any) {
    const latencyMs = Date.now() - startTime;
    return {
      success: false,
      latencyMs,
      message: `Gagal terhubung ke host Supabase (${err?.message || 'Periksa koneksi jaringan atau URL Project'}).`
    };
  }
}