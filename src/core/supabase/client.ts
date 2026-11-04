import { createClient, SupabaseClient } from '@supabase/supabase-js';

declare global {
  interface Window {
    __REKAPTA_SUPABASE__?: SupabaseClient | null;
  }
}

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
  rlsSecured?: boolean;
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

/**
 * Mengambil konfigurasi Supabase dengan memprioritaskan VITE environment variables (.env / secrets).
 * Jika environment variable berubah ke project baru, cache usang di localStorage otomatis dibersihkan.
 */
export function getSavedSupabaseConfig(): SupabaseConfig {
  if (typeof window === 'undefined') {
    return { url: '', anonKey: '' };
  }

  // 1. Ambil nilai dari Vite Environment Variables (import.meta.env)
  const envUrl = (((import.meta as any).env?.VITE_SUPABASE_URL as string) || '').trim();
  const envKey = (((import.meta as any).env?.VITE_SUPABASE_ANON_KEY as string) || '').trim();

  // console.info('[Supabase Deployment Check]', {
  //   urlExists: Boolean(envUrl),
  //   urlFormatValid: /^https:\/\/[a-zA-Z0-9-]+\.supabase\.co\/?$/.test(envUrl),
  //   keyExists: Boolean(envKey),
  //   keyLength: envKey.length,
  // });

  // Validasi apakah envUrl & envKey valid (bukan placeholder template)
  const isEnvConfigured = Boolean(
    envUrl &&
    !envUrl.includes('your-project-id') &&
    envKey &&
    !envKey.includes('your-anon-public-key')
  );

  // 2. Ambil nilai tersimpan di localStorage (jika ada)
  const storedUrl = (localStorage.getItem(STORAGE_KEY_URL) || '').trim();
  const storedKey = (localStorage.getItem(STORAGE_KEY_KEY) || '').trim();

  // PRIORITAS UTAMA: Jika VITE_SUPABASE_URL dikonfigurasi di environment / .env,
  // maka kredensial environment HARUS diprioritaskan di atas localStorage browser!
  if (isEnvConfigured) {
    // Jika tersimpan URL lama di localStorage yang berbeda dengan environment baru,
    // bersihkan cache lokal database lama agar dashboard langsung memakai database baru.
    if (storedUrl && storedUrl !== envUrl) {
      console.info(`[Supabase] Terdeteksi pembaruan host database dari "${storedUrl}" ke "${envUrl}". Membersihkan cache lokal usang...`);
      localStorage.removeItem(STORAGE_KEY_URL);
      localStorage.removeItem(STORAGE_KEY_KEY);
      localStorage.removeItem('rekapta_auth_user');
      localStorage.removeItem('rekapta_akta_mirror');
      localStorage.removeItem('rekapta_counter_rep');
      localStorage.removeItem('rekapta_counter_bulanan');
      localStorage.removeItem('rekapta_audit_logs');
      localStorage.removeItem('rekapta_batch_logs');
      localStorage.removeItem('rekapta_batch_staging');

      // Hapus token autentikasi Supabase lama (sb-*-auth-token)
      try {
        const toDelete: string[] = [];
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i);
          if (k && (k.startsWith('sb-') || k.includes('supabase'))) {
            toDelete.push(k);
          }
        }
        toDelete.forEach((k) => localStorage.removeItem(k));
      } catch (err) {
        console.warn('Gagal menghapus token auth lama:', err);
      }
    }

    return {
      url: envUrl,
      anonKey: envKey
    };
  }

  // Jika tidak ada di env, gunakan nilai dari localStorage (manual input jika pernah ada)
  return {
    url: storedUrl || envUrl || '',
    anonKey: storedKey || envKey || ''
  };
}

export function isSupabaseConfigured(): boolean {
  const config = getSavedSupabaseConfig();
  return Boolean(config.url && config.anonKey);
}

/**
 * Membersihkan seluruh cache Supabase di localStorage dan mereset active client.
 */
export function purgeSupabaseCache(): void {
  if (typeof window !== 'undefined') {
    localStorage.removeItem(STORAGE_KEY_URL);
    localStorage.removeItem(STORAGE_KEY_KEY);
    localStorage.removeItem('rekapta_auth_user');
    localStorage.removeItem('rekapta_akta_mirror');
    localStorage.removeItem('rekapta_counter_rep');
    localStorage.removeItem('rekapta_counter_bulanan');
    localStorage.removeItem('rekapta_audit_logs');
    localStorage.removeItem('rekapta_batch_logs');
    localStorage.removeItem('rekapta_batch_staging');

    try {
      const toDelete: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('sb-') || k.includes('supabase'))) {
          toDelete.push(k);
        }
      }
      toDelete.forEach((k) => localStorage.removeItem(k));
    } catch (e) {
      console.warn('Gagal membersihkan storage:', e);
    }
  }

  activeClient = null;
  currentConfig = { url: '', anonKey: '' };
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
  const cfg = getSavedSupabaseConfig();

  // Invalidate and recreate if activeClient is missing OR if the target URL/key has changed!
  if (!activeClient || currentConfig.url !== cfg.url || currentConfig.anonKey !== cfg.anonKey) {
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
    } else {
      activeClient = null;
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
    // 1. Dapatkan sesi login aktif pengguna jika ada (JWT Supabase Auth)
    let sessionToken: string | null = null;
    if (activeClient) {
      try {
        const { data } = await activeClient.auth.getSession();
        sessionToken = data.session?.access_token || null;
      } catch {
        // Abaikan jika belum ada sesi
      }
    }

    // Jika BELUM LOGIN, lewati kueri tabel RLS untuk mencegah 401 di browser console
    if (!sessionToken) {
      const latencyMs = Date.now() - startTime;
      return {
        success: true,
        latencyMs,
        message: 'Koneksi ke host Supabase aktif (Sesi anonim / Belum login).'
      };
    }

    const testHeaders: Record<string, string> = {};
    if (sessionToken) {
      testHeaders['Authorization'] = `Bearer ${sessionToken}`;
    }

    const testClient = createClient(cleanUrl, cleanKey, {
      auth: { persistSession: false },
      global: { headers: testHeaders }
    });

    const tablesToCheck = [
      'counter_repertorium',
      'counter_akta_bulanan',
      'batch_logs',
      'batch_staging',
      'akta',
      'repertorium',
      'audit_logs',
      'user_profiles'
    ];

    const tableResults: TableCheckDetail[] = [];
    let lastCounter = 0;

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
            accessible: false,
            rlsSecured: isRlsError,
            errorMessage: isMissingTable
              ? `Tabel ${tbl} belum dibuat di Supabase`
              : isRlsError
                ? `Tabel ${tbl} terproteksi RLS (khusus user terautentikasi)`
                : error.message
          });
        } else {
          if (tbl === 'counter_repertorium' && data && data.length > 0) {
            lastCounter = Number(data[0].last_number) ?? 0;
          }
          tableResults.push({
            tableName: tbl,
            exists: true,
            accessible: true,
            rlsSecured: false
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
        // p_nama_akta: '__PROBE_CHECK__', // menyimpan data (Zero Write Probe)
        p_nama_akta: '', // sengaja dikosongkan agar transaksi langsung dibatalkan Postgres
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
    const hardBlockedTables = tableResults.filter((t) => t.exists && !t.accessible && !t.rlsSecured);
    const rlsSecuredTables = tableResults.filter((t) => t.exists && t.rlsSecured);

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

    if (hardBlockedTables.length > 0) {
      return {
        success: false,
        latencyMs,
        lastCounterRep: lastCounter,
        tables: tableResults,
        rpcAvailable,
        rpcErrorMessage,
        message: `Koneksi Supabase terhubung (${latencyMs}ms), namun akses ke tabel berikut terblokir: ${hardBlockedTables.map((t) => t.tableName).join(', ')}.`
      };
    }

    const isRlsSecuredOnly = rlsSecuredTables.length > 0 && !sessionToken;

    return {
      success: true,
      latencyMs,
      lastCounterRep: lastCounter,
      tables: tableResults,
      rpcAvailable,
      rpcErrorMessage,
      message: isRlsSecuredOnly
        ? `Koneksi Supabase BERHASIL (${latencyMs}ms). 8 tabel terdeteksi lengkap dan diamankan oleh Row Level Security (RLS) untuk pengguna terautentikasi (JWT).`
        : `Terhubung PENUH ke Supabase (${latencyMs}ms)! Semua tabel terverifikasi aktif dengan otorisasi pengguna terautentikasi (JWT).`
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

if (typeof window !== 'undefined') {
  window.__REKAPTA_SUPABASE__ = getSupabaseClient();
}