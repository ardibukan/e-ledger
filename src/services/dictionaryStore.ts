// src/services/dictionaryStore.ts
// Penyimpanan & sinkronisasi kamus. TIDAK BOLEH mengimpor classifier atau dictionaryService.

import { getSupabaseClient } from '../core/supabase/client';
import { DashboardGroup, DeedCategory, NOTARY_DEED_DICTIONARY } from '../types/deedCat';
import { normalizeDictKey } from '../utils/textMatch';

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
  alasan_perubahan?: string;
  contoh_judul_akta?: string | null;
  dictionary_version?: string;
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

export function readLocalRules(): CustomDictionaryRule[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function writeLocalRules(rules: CustomDictionaryRule[]): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rules));
  } catch (err) {
    console.warn('Gagal menyimpan cache kamus kategori akta ke localStorage:', err);
  }
}

export function sanitizePhrase(phrase: string): string {
  return phrase.replace(/^akta\s+/i, '').trim();
}

export function mergeRulesWithBaseDictionary(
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

  const categoryMap = new Map<string, DeedCategory>(clonedBase.map((cat) => [cat.id, cat]));
  const baseReservedKeys = new Set<string>();
  for (const baseCat of clonedBase) {
    for (const p of [
      ...baseCat.canonicalNames,
      ...baseCat.uniqueIdentifiers,
      ...baseCat.exactAbbreviations,
    ]) {
      const normalized = normalizeDictKey(p);
      if (normalized) {
        baseReservedKeys.add(normalized);
      }
    }
  }

  for (const rule of customRules) {
    if (!rule.is_active) continue;

    const cleanedPhrases = Array.from(
      new Set(rule.frasa_kunci.map(sanitizePhrase).filter(Boolean))
    ).filter((phrase) => {
      const normalized = normalizeDictKey(phrase);
      return normalized ? !baseReservedKeys.has(normalized) : false;
    });
    if (cleanedPhrases.length === 0) continue;

    for (const phrase of cleanedPhrases) {
      const normalized = normalizeDictKey(phrase);
      if (normalized) {
        baseReservedKeys.add(normalized);
      }
    }

    if (rule.tipe_aturan === 'ALIAS' && rule.target_category_id) {
      const target = categoryMap.get(rule.target_category_id);
      if (target) {
        target.canonicalNames = Array.from(new Set([...target.canonicalNames, ...cleanedPhrases]));
      } else {
        console.warn(`Aturan ALIAS ${rule.id} diabaikan: kategori target ${rule.target_category_id} tidak ada.`);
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

/** Dipakai saveCustomDictionaryRule setelah RPC berhasil. */
export function applyRulesToMemory(rules: CustomDictionaryRule[]): DeedCategory[] {
  inMemoryMergedDictionary = mergeRulesWithBaseDictionary(rules);
  return inMemoryMergedDictionary;
}

/**
 * Idempoten: Panggil pada useEffect modul yang melakukan klasifikasi (Satuan, Batch, Migrasi, Akta Khusus).
 * Jika sudah tersinkronisasi, tidak melakukan request jaringan ulang.
 */
export async function ensureDictionarySynced(forceRefresh = false): Promise<DeedCategory[]> {
  if (isRemoteSynced && inMemoryMergedDictionary && !forceRefresh) {
    return inMemoryMergedDictionary;
  }

  if (inFlightSyncPromise && !forceRefresh) {
    return inFlightSyncPromise;
  }

  inFlightSyncPromise = (async () => {
    try {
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
      return inMemoryMergedDictionary;
    } finally {
      inFlightSyncPromise = null; // selalu dilepas, juga saat terjadi kesalahan
    }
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