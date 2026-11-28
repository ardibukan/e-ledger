// src/services/dictionaryStore.ts
// Penyimpanan & sinkronisasi kamus. TIDAK BOLEH mengimpor classifier atau dictionaryService.

import { getSavedSupabaseConfig, getSupabaseClient } from '../core/supabase/client';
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
const STORAGE_SYNCED_AT_KEY = `${STORAGE_KEY}_synced_at`;
const STORAGE_SYNCED_PROJECT_KEY = `${STORAGE_KEY}_synced_project`;
const STORAGE_ATTEMPTED_AT_KEY = `${STORAGE_KEY}_attempted_at`;
const STORAGE_ATTEMPTED_PROJECT_KEY = `${STORAGE_ATTEMPTED_AT_KEY}_project`;
const SYNC_CACHE_TTL_MS = 5 * 60 * 1000;
const SYNC_RETRY_DELAY_MS = 30 * 1000;

let inMemoryMergedDictionary: DeedCategory[] | null = null;
let isRemoteSynced = false;
let lastSuccessfulSyncAt = 0;
let lastSyncedProjectUrl = '';
let lastSyncAttemptAt = 0;
let lastSyncAttemptProjectUrl = '';
let inFlightSyncPromise: Promise<DeedCategory[]> | null = null;
let queuedForceRefreshPromise: Promise<DeedCategory[]> | null = null;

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

function readTimestamp(key: string): number {
  try {
    const timestamp = Number(localStorage.getItem(key));
    return Number.isFinite(timestamp) && timestamp > 0 ? timestamp : 0;
  } catch {
    return 0;
  }
}

function writeTimestamp(key: string, timestamp: number): void {
  try {
    localStorage.setItem(key, String(timestamp));
  } catch (err) {
    console.warn('Gagal menyimpan waktu sinkronisasi kamus kategori akta:', err);
  }
}

function isCacheForProject(projectUrl: string): boolean {
  if (!projectUrl) return false;
  try {
    return localStorage.getItem(STORAGE_SYNCED_PROJECT_KEY) === projectUrl;
  } catch {
    return false;
  }
}

function wasAttemptedForProject(projectUrl: string): boolean {
  if (!projectUrl) return false;
  try {
    return localStorage.getItem(STORAGE_ATTEMPTED_PROJECT_KEY) === projectUrl;
  } catch {
    return false;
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

function startDictionarySync(): Promise<DeedCategory[]> {
  const syncPromise = Promise.resolve().then(async () => {
    try {
      const client = getSupabaseClient();
      let rules = readLocalRules();

      if (client) {
        lastSyncAttemptAt = Date.now();
        lastSyncAttemptProjectUrl = getSavedSupabaseConfig().url;
        writeTimestamp(STORAGE_ATTEMPTED_AT_KEY, lastSyncAttemptAt);
        try {
          localStorage.setItem(STORAGE_ATTEMPTED_PROJECT_KEY, lastSyncAttemptProjectUrl);
        } catch (err) {
          console.warn('Gagal menyimpan project percobaan sinkronisasi kamus:', err);
        }

        try {
          const { data, error } = await client
            .from('kamus_kategori_akta')
            .select(
              'id, tipe_aturan, dashboard_group, target_category_id, nama_sub_kategori, frasa_kunci, supporting_keywords, is_active'
            )
            .eq('is_active', true)
            .order('created_at', { ascending: true });

          if (error) {
            console.warn('Gagal menyinkronkan kamus_kategori_akta, menggunakan cache lokal:', error);
          } else if (data) {
            rules = data as CustomDictionaryRule[];
            writeLocalRules(rules);
            lastSuccessfulSyncAt = Date.now();
            writeTimestamp(STORAGE_SYNCED_AT_KEY, lastSuccessfulSyncAt);
            lastSyncedProjectUrl = lastSyncAttemptProjectUrl;
            try {
              localStorage.setItem(STORAGE_SYNCED_PROJECT_KEY, lastSyncedProjectUrl);
            } catch (err) {
              console.warn('Gagal menyimpan project kamus kategori akta:', err);
            }
            isRemoteSynced = true;
          }
        } catch (err) {
          console.warn('Gagal menyinkronkan kamus_kategori_akta, menggunakan cache lokal:', err);
        }
      }

      inMemoryMergedDictionary = mergeRulesWithBaseDictionary(rules);
      return inMemoryMergedDictionary;
    } finally {
      if (inFlightSyncPromise === syncPromise) {
        inFlightSyncPromise = null;
      }
    }
  });

  inFlightSyncPromise = syncPromise;
  return syncPromise;
}

/**
 * Memakai cache per-project selama lima menit agar navigasi dan pembukaan ulang tab tidak mengunduh ulang kamus.
 */
export async function ensureDictionarySynced(forceRefresh = false): Promise<DeedCategory[]> {
  if (forceRefresh && queuedForceRefreshPromise) {
    return queuedForceRefreshPromise;
  }

  if (inFlightSyncPromise && !forceRefresh) {
    return inFlightSyncPromise;
  }

  if (inFlightSyncPromise && forceRefresh) {
    const activeSync = inFlightSyncPromise;
    queuedForceRefreshPromise = activeSync
      .then(startDictionarySync, startDictionarySync)
      .finally(() => {
        queuedForceRefreshPromise = null;
      });
    return queuedForceRefreshPromise;
  }

  if (!forceRefresh) {
    const now = Date.now();
    const projectUrl = getSavedSupabaseConfig().url;
    if (
      isRemoteSynced &&
      inMemoryMergedDictionary &&
      projectUrl &&
      lastSyncedProjectUrl === projectUrl &&
      now - lastSuccessfulSyncAt < SYNC_CACHE_TTL_MS
    ) {
      return inMemoryMergedDictionary;
    }

    const cachedAt = readTimestamp(STORAGE_SYNCED_AT_KEY);
    if (
      isCacheForProject(projectUrl) &&
      cachedAt &&
      now >= cachedAt &&
      now - cachedAt < SYNC_CACHE_TTL_MS
    ) {
      inMemoryMergedDictionary = mergeRulesWithBaseDictionary(readLocalRules());
      isRemoteSynced = true;
      lastSuccessfulSyncAt = cachedAt;
      lastSyncedProjectUrl = projectUrl;
      return inMemoryMergedDictionary;
    }

    const sameProjectAttempt =
      lastSyncAttemptProjectUrl === projectUrl || wasAttemptedForProject(projectUrl);
    const attemptedAt = sameProjectAttempt
      ? Math.max(
          lastSyncAttemptProjectUrl === projectUrl ? lastSyncAttemptAt : 0,
          readTimestamp(STORAGE_ATTEMPTED_AT_KEY)
        )
      : 0;
    if (attemptedAt && now >= attemptedAt && now - attemptedAt < SYNC_RETRY_DELAY_MS) {
      inMemoryMergedDictionary ??= mergeRulesWithBaseDictionary(readLocalRules());
      return inMemoryMergedDictionary;
    }
  }

  return startDictionarySync();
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