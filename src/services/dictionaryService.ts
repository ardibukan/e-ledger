// src/services/dictionaryService.ts

import { getSupabaseClient } from '../core/supabase/client';
import {
  DashboardGroup,
  DeedCategory,
  NOTARY_DEED_DICTIONARY,
} from '../types/deedCat';

export type CustomRuleType = 'ALIAS' | 'SUB_KATEGORI_BARU';

export interface CustomDictionaryRule {
  id: string;
  tipe_aturan: CustomRuleType;
  dashboard_group: DashboardGroup;
  target_category_id: string | null;
  nama_sub_kategori: string;
  frasa_kunci: string[];
  supporting_keywords?: string[];
  is_active: boolean;
  created_by_name?: string | null;
  created_at?: string;
}

export const DASHBOARD_GROUP_LABELS: Record<DashboardGroup, string> = {
  CORP: 'Korporasi dan Badan Usaha',
  FIN: 'Pembiayaan dan Jaminan',
  OBL: 'Perikatan dan Perjanjian',
  PROP: 'Properti dan Pertanahan Non-PPAT',
  FAM: 'Keluarga, Perkawinan dan Waris',
  LEGAL: 'Kuasa, Pernyataan, Persetujuan dan Pengakuan',
  RELAAS: 'Relaas, Berita Acara dan Akta Khusus',
};

const STORAGE_KEY = 'notary_kamus_kategori_akta_v1';

let inMemoryMergedDictionary: DeedCategory[] | null = null;
let isRemoteSynced = false;
let inFlightSyncPromise: Promise<DeedCategory[]> | null = null;

function readLocalRules(): CustomDictionaryRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalRules(rules: CustomDictionaryRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch (err) {
    console.warn('Gagal menyimpan cache kamus kategori akta ke localStorage:', err);
  }
}

function sanitizePhrase(phrase: string): string {
  return phrase.replace(/^akta\s+/i, '').trim();
}

function mergeRulesWithBaseDictionary(
  customRules: CustomDictionaryRule[]
): DeedCategory[] {
  const clonedBase: DeedCategory[] = NOTARY_DEED_DICTIONARY.map((cat) => ({
    ...cat,
    canonicalNames: [...cat.canonicalNames],
    uniqueIdentifiers: [...cat.uniqueIdentifiers],
    supportingKeywords: [...cat.supportingKeywords],
    exactAbbreviations: [...cat.exactAbbreviations],
    excludedKeywords: [...cat.excludedKeywords],
  }));

  const categoryMap = new Map<string, DeedCategory>(
    clonedBase.map((cat) => [cat.id, cat])
  );

  for (const rule of customRules) {
    if (!rule.is_active) continue;

    const cleanedPhrases = Array.from(
      new Set(rule.frasa_kunci.map(sanitizePhrase).filter(Boolean))
    );
    if (cleanedPhrases.length === 0) continue;

    if (rule.tipe_aturan === 'ALIAS' && rule.target_category_id) {
      const target = categoryMap.get(rule.target_category_id);
      if (target) {
        target.canonicalNames = Array.from(
          new Set([...target.canonicalNames, ...cleanedPhrases])
        );
      }
    } else if (rule.tipe_aturan === 'SUB_KATEGORI_BARU') {
      const customId = `CUSTOM-${rule.id}`;
      const subName = sanitizePhrase(rule.nama_sub_kategori);

      const newCategory: DeedCategory = {
        id: customId,
        dashboardGroup: rule.dashboard_group,
        name: rule.nama_sub_kategori.trim(),
        isActive: true,
        canonicalNames: Array.from(new Set([subName, ...cleanedPhrases])),
        uniqueIdentifiers: cleanedPhrases,
        supportingKeywords: rule.supporting_keywords ?? [],
        exactAbbreviations: [],
        excludedKeywords: [],
      };

      clonedBase.push(newCategory);
      categoryMap.set(customId, newCategory);
    }
  }

  return clonedBase;
}

/**
 * Idempoten: Panggil pada useEffect modul yang melakukan klasifikasi (Satuan, Batch, Migrasi, Akta Khusus).
 * Jika sudah tersinkronisasi, tidak melakukan request jaringan ulang.
 */
export async function ensureDictionarySynced(
  forceRefresh = false
): Promise<DeedCategory[]> {
  if (isRemoteSynced && inMemoryMergedDictionary && !forceRefresh) {
    return inMemoryMergedDictionary;
  }

  if (inFlightSyncPromise && !forceRefresh) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    const client = getSupabaseClient();
    let rules = readLocalRules();

    if (client) {
      try {
        const { data, error } = await client
          .from('kamus_kategori_akta')
          .select('*')
          .eq('is_active', true)
          .order('created_at', { ascending: true });

        if (!error && data) {
          rules = data as CustomDictionaryRule[];
          writeLocalRules(rules);
          isRemoteSynced = true;
        }
      } catch (err) {
        console.warn('Gagal menyinkronkan kamus_kategori_akta, menggunakan cache lokal:', err);
      }
    }

    inMemoryMergedDictionary = mergeRulesWithBaseDictionary(rules);
    inFlightSyncPromise = null;
    return inMemoryMergedDictionary;
  })();

  return inFlightSyncPromise;
}

/**
 * Digunakan secara internal oleh classifyNotaryDeed() agar semua modul otomatis memakai kamus gabungan.
 */
export function getActiveDictionarySync(): DeedCategory[] {
  if (!inMemoryMergedDictionary) {
    inMemoryMergedDictionary = mergeRulesWithBaseDictionary(readLocalRules());
  }
  return inMemoryMergedDictionary;
}

/**
 * Menyimpan aturan ALIAS (hasil REVIEW/UNKNOWN) atau SUB_KATEGORI_BARU melalui RPC SECURITY DEFINER.
 */
export async function saveCustomDictionaryRule(payload: {
  tipe_aturan: CustomRuleType;
  dashboard_group: DashboardGroup;
  target_category_id?: string | null;
  nama_sub_kategori: string;
  frasa_kunci: string[];
  supporting_keywords?: string[];
  actor_name?: string;
}): Promise<{ success: boolean; error?: string }> {
  const cleanedPhrases = Array.from(
    new Set(payload.frasa_kunci.map(sanitizePhrase).filter(Boolean))
  );

  if (cleanedPhrases.length === 0) {
    return { success: false, error: 'Frasa kunci tidak boleh kosong.' };
  }

  // Hindari panggilan RPC jika frasa sudah terdaftar persis sebagai canonicalNames
  const currentDict = getActiveDictionarySync();
  const normalizedIncoming = cleanedPhrases[0].toLowerCase();
  const alreadyExists = currentDict.some((cat) =>
    cat.canonicalNames.some((c) => c.toLowerCase() === normalizedIncoming)
  );

  if (alreadyExists && payload.tipe_aturan === 'ALIAS') {
    return { success: true };
  }

  const client = getSupabaseClient();
  if (!client) {
    return {
      success: false,
      error: 'E-SOT-BLOCKED: Koneksi Supabase tidak tersedia untuk menyimpan aturan kamus.',
    };
  }

  const { data, error } = await client.rpc('simpan_kamus_kategori_akta', {
    p_tipe_aturan: payload.tipe_aturan,
    p_dashboard_group: payload.dashboard_group,
    p_target_category_id:
      payload.tipe_aturan === 'ALIAS' ? payload.target_category_id ?? null : null,
    p_nama_sub_kategori: payload.nama_sub_kategori.trim(),
    p_frasa_kunci: cleanedPhrases,
    p_supporting_keywords: payload.supporting_keywords ?? [],
    p_actor_name: payload.actor_name ?? 'Pengguna',
  });

  if (error) {
    return { success: false, error: error.message };
  }

  if (!data || data.success !== true || !data.data) {
    return {
      success: false,
      error: data?.message || 'Database menolak penyimpanan aturan kamus.',
    };
  }

  const savedRule = data.data as CustomDictionaryRule;
  const updatedRules = [...readLocalRules(), savedRule];
  writeLocalRules(updatedRules);
  inMemoryMergedDictionary = mergeRulesWithBaseDictionary(updatedRules);

  return { success: true };
}

/**
 * Mengubah status aktif aturan kamus melalui RPC SECURITY DEFINER.
 */
export async function toggleCustomDictionaryRuleStatus(
  ruleId: string,
  isActive: boolean
): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Koneksi Supabase tidak tersedia.' };
  }

  const { data, error } = await client.rpc('ubah_status_kamus_kategori_akta', {
    p_id: ruleId,
    p_is_active: isActive,
  });

  if (error || !data || data.success !== true) {
    return {
      success: false,
      error: error?.message || data?.message || 'Gagal memperbarui status kamus.',
    };
  }

  await ensureDictionarySynced(true);
  return { success: true };
}

/**
 * Reverse-Lookup: Menurunkan DashboardGroup dari nilai kolom akta.jenis_akta.
 * Mendukung nama sub-kategori baru maupun label grup makro pada data lama.
 */
export function resolveDashboardGroupFromJenisAkta(
  jenisAkta: string
): DashboardGroup | 'OTHER' {
  const trimmed = (jenisAkta || '').trim();
  if (!trimmed || trimmed === 'Lainnya / Umum') return 'OTHER';

  const dict = getActiveDictionarySync();
  const matchedCat = dict.find(
    (cat) => cat.name.toLowerCase() === trimmed.toLowerCase()
  );
  if (matchedCat) {
    return matchedCat.dashboardGroup;
  }

  const legacyEntry = (
    Object.entries(DASHBOARD_GROUP_LABELS) as [DashboardGroup, string][]
  ).find(([, label]) => label.toLowerCase() === trimmed.toLowerCase());

  return legacyEntry ? legacyEntry[0] : 'OTHER';
}

/**
 * Mengambil seluruh nama sub-kategori dalam suatu DashboardGroup (untuk dropdown & filter .in()).
 */
export function getSubCategoryNamesByGroup(group: DashboardGroup): string[] {
  const dict = getActiveDictionarySync();
  const subNames = dict
    .filter((cat) => cat.isActive && cat.dashboardGroup === group)
    .map((cat) => cat.name);

  return Array.from(new Set([...subNames, DASHBOARD_GROUP_LABELS[group]]));
}