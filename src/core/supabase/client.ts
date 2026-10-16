import { createClient, SupabaseClient } from '@supabase/supabase-js';

const STORAGE_KEY_URL = 'rekapta_supabase_url';
const STORAGE_KEY_KEY = 'rekapta_supabase_anon_key';

export interface SupabaseConfig {
  url: string;
  anonKey: string;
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
    url: storedUrl || envUrl,
    anonKey: storedKey || envKey
  };
}

export function saveSupabaseConfig(url: string, anonKey: string): void {
  if (typeof window !== 'undefined') {
    localStorage.setItem(STORAGE_KEY_URL, url.trim());
    localStorage.setItem(STORAGE_KEY_KEY, anonKey.trim());
  }
  currentConfig = { url: url.trim(), anonKey: anonKey.trim() };
  if (url && anonKey) {
    try {
      activeClient = createClient(url.trim(), anonKey.trim());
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
        activeClient = createClient(cfg.url, cfg.anonKey);
      } catch (e) {
        console.warn('Failed to initialize Supabase client:', e);
        activeClient = null;
      }
    }
  }
  return activeClient;
}

export async function testSupabaseConnection(url: string, anonKey: string): Promise<{ success: boolean; message: string }> {
  if (!url || !anonKey) {
    return { success: false, message: 'URL dan Anon Key wajib diisi.' };
  }
  try {
    const testClient = createClient(url.trim(), anonKey.trim(), {
      auth: { persistSession: false }
    });
    // Test basic probe
    const { error } = await testClient.from('counter_repertorium').select('id, last_number').limit(1);
    if (error && error.code !== 'PGRST116') {
      // If table doesn't exist yet, probe auth health
      const authTest = await testClient.auth.getSession();
      if (authTest.error) {
        return { success: false, message: `Koneksi gagal: ${error.message}` };
      }
      return { 
        success: true, 
        message: 'Koneksi ke Supabase berhasil! (Catatan: Jalankan skrip migrations.sql di SQL Editor Supabase untuk membuat tabel).' 
      };
    }
    return { success: true, message: 'Koneksi ke basis data Supabase & tabel Repertorium berhasil terhubung!' };
  } catch (err: any) {
    return { success: false, message: err?.message || 'Gagal terhubung ke host Supabase.' };
  }
}
