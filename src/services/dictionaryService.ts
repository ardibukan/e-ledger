// src/services/dictionaryService.ts
// API publik untuk frontend. Semua ekspor lama dipertahankan (lihat blok re-export).

import { getSupabaseClient } from '../core/supabase/client';
import { DashboardGroup, DeedCategory } from '../types/deedCat';
import { classifyNotaryDeed } from '../utils/classifier';
import { detectOutOfScope } from '../utils/outOfScope';
import { normalizeDictKey, tokenize } from '../utils/textMatch';
import {
  CustomDictionaryRule,
  CustomRuleType,
  DASHBOARD_GROUP_LABELS,
  applyRulesToMemory,
  ensureDictionarySynced,
  getActiveDictionarySync,
  mergeRulesWithBaseDictionary,
  readLocalRules,
  sanitizePhrase,
  writeLocalRules,
} from './dictionaryStore';

// Re-ekspor agar impor lama di frontend tetap bekerja tanpa perubahan
export { DASHBOARD_GROUP_LABELS, ensureDictionarySynced, getActiveDictionarySync };
export type { CustomDictionaryRule, CustomRuleType } from './dictionaryStore';

export const DICTIONARY_VERSION = '2026.11-150';

function detectForbiddenScopePhrase(phrase: string): string | null {
  const hit = detectOutOfScope(tokenize(phrase), normalizeDictKey(phrase));
  return hit ? `${hit.reason} (${hit.matchedPhrase})` : null;
}

export interface DictionaryLintIssue {
  severity: 'ERROR' | 'WARNING';
  code:
  | 'DUPLICATE_CANONICAL'
  | 'DUPLICATE_UNIQUE_IDENTIFIER'
  | 'DUPLICATE_ABBREVIATION'
  | 'UNIQUE_ABBR_COLLISION'
  | 'SUBPHRASE_CROSS_CATEGORY'
  | 'CANONICAL_OUT_OF_SCOPE'
  | 'ORPHAN_ALIAS';
  message: string;
  categoryIds: string[];
  phrase: string;
}

type OwnerMap = Map<string, Set<string>>;

function addOwner(map: OwnerMap, raw: string, categoryId: string): void {
  const key = normalizeDictKey(raw);
  if (!key) return;
  let owners = map.get(key);
  if (!owners) {
    owners = new Set();
    map.set(key, owners);
  }
  owners.add(categoryId);
}

/**
 * Linter kamus untuk dijalankan di CI (Vitest) maupun audit kamus gabungan.
 * Parameter kedua (opsional) memeriksa aturan kustom yatim; pemanggil lama tidak terpengaruh.
 * CI sebaiknya gagal hanya jika ada severity 'ERROR'.
 */
export function lintDictionary(
  dict: DeedCategory[] = getActiveDictionarySync(),
  rules: CustomDictionaryRule[] = []
): DictionaryLintIssue[] {
  const issues: DictionaryLintIssue[] = [];
  const activeCats = dict.filter((c) => c.isActive);

  const canonical: OwnerMap = new Map();
  const unique: OwnerMap = new Map();
  const abbr: OwnerMap = new Map();

  // Lintasan 1: kumpulkan semua pemilik
  for (const cat of activeCats) {
    for (const raw of cat.canonicalNames) {
      addOwner(canonical, raw, cat.id);
      const scopeHit = detectForbiddenScopePhrase(raw);
      if (scopeHit) {
        issues.push({
          severity: 'ERROR',
          code: 'CANONICAL_OUT_OF_SCOPE',
          message: `Canonical "${raw}" (${cat.id}) bertabrakan dengan aturan ${scopeHit}`,
          categoryIds: [cat.id],
          phrase: raw,
        });
      }
    }
    cat.uniqueIdentifiers.forEach((raw) => addOwner(unique, raw, cat.id));
    cat.exactAbbreviations.forEach((raw) => addOwner(abbr, raw, cat.id));
  }

  // Lintasan 2: periksa
  const reportDuplicates = (map: OwnerMap, code: DictionaryLintIssue['code'], label: string) => {
    for (const [key, ids] of map) {
      if (ids.size > 1) {
        issues.push({
          severity: 'ERROR',
          code,
          message: `${label} "${key}" ganda antara ${[...ids].join(', ')}`,
          categoryIds: [...ids],
          phrase: key,
        });
      }
    }
  };
  reportDuplicates(canonical, 'DUPLICATE_CANONICAL', 'Canonical');
  reportDuplicates(unique, 'DUPLICATE_UNIQUE_IDENTIFIER', 'Unique identifier');
  reportDuplicates(abbr, 'DUPLICATE_ABBREVIATION', 'Singkatan');

  for (const [key, abbrIds] of abbr) {
    const uniqueIds = unique.get(key);
    if (uniqueIds) {
      issues.push({
        severity: 'WARNING',
        code: 'UNIQUE_ABBR_COLLISION',
        message: `Frasa "${key}" terdaftar sebagai singkatan (${[...abbrIds].join(', ')}) sekaligus unique (${[...uniqueIds].join(', ')})`,
        categoryIds: [...new Set([...abbrIds, ...uniqueIds])],
        phrase: key,
      });
    }
  }

  // Subfrasa lintas kategori: dibiarkan WARNING (longest-match sudah menanganinya); jangan gagalkan CI
  const allUniques = [...unique.entries()];
  for (const [phraseA, idsA] of allUniques) {
    const wordsA = phraseA.split(' ').length;
    const paddedA = ` ${phraseA} `;
    for (const [phraseB, idsB] of allUniques) {
      if (phraseA === phraseB || phraseB.split(' ').length <= wordsA) continue;
      if ([...idsA].every((id) => idsB.has(id))) continue; // satu kategori: bukan lintas kategori
      if (` ${phraseB} `.includes(paddedA)) {
        issues.push({
          severity: 'WARNING',
          code: 'SUBPHRASE_CROSS_CATEGORY',
          message: `Identifier "${phraseA}" (${[...idsA].join(', ')}) merupakan subfrasa dari "${phraseB}" (${[...idsB].join(', ')})`,
          categoryIds: [...new Set([...idsA, ...idsB])],
          phrase: phraseA,
        });
      }
    }
  }

  // Alias yang menargetkan kategori yang tidak ada
  const knownIds = new Set(dict.map((c) => c.id));
  for (const rule of rules) {
    if (!rule.is_active || rule.tipe_aturan !== 'ALIAS') continue;
    if (!rule.target_category_id || !knownIds.has(rule.target_category_id)) {
      issues.push({
        severity: 'ERROR',
        code: 'ORPHAN_ALIAS',
        message: `Aturan ALIAS ${rule.id} menargetkan kategori yang tidak ada (${rule.target_category_id})`,
        categoryIds: [],
        phrase: rule.frasa_kunci.join(' | '),
      });
    }
  }

  return issues;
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
  alasan_perubahan?: string;
  contoh_judul_akta?: string;

}): Promise<{ success: boolean; error?: string }> {
  const cleanedPhrases = Array.from(
    new Set(payload.frasa_kunci.map(sanitizePhrase).filter(Boolean))
  );

  if (cleanedPhrases.length === 0) {
    return { success: false, error: 'Frasa kunci tidak boleh kosong.' };
  }

  // Hindari panggilan RPC jika frasa sudah terdaftar persis sebagai canonicalNames
  const currentDict = getActiveDictionarySync();

  // 1. Tolak nama sub-kategori baru jika sudah dipakai kategori lain
  if (payload.tipe_aturan === 'SUB_KATEGORI_BARU') {
    const wantedName = normalizeDictKey(payload.nama_sub_kategori);
    if (!wantedName) {
      return { success: false, error: 'Nama sub-kategori baru wajib diisi.' };
    }
    const nameCollision = currentDict.find(
      (cat) => normalizeDictKey(cat.name) === wantedName
    );
    if (nameCollision) {
      return {
        success: false,
        error: `Nama sub-kategori "${payload.nama_sub_kategori.trim()}" sudah digunakan oleh ${nameCollision.id}.`,
      };
    }
  }

  // 2. Cek seluruh frasa terhadap batas kewenangan (PPAT/Non-Akta) & pemilik kategori lain
  for (const phrase of cleanedPhrases) {
    const forbiddenScope = detectForbiddenScopePhrase(phrase);
    if (forbiddenScope) {
      return {
        success: false,
        error: `Frasa "${phrase}" terdeteksi sebagai ${forbiddenScope} dan tidak boleh masuk kamus Notaris.`,
      };
    }

    const key = normalizeDictKey(phrase);
    const ownerCat = currentDict.find(
      (cat) =>
        cat.isActive &&
        (cat.canonicalNames.some((c) => normalizeDictKey(c) === key) ||
          cat.uniqueIdentifiers.some((u) => normalizeDictKey(u) === key))
    );

    if (ownerCat) {
      if (
        payload.tipe_aturan === 'ALIAS' &&
        ownerCat.id === payload.target_category_id
      ) {
        continue;
      }
      return {
        success: false,
        error: `Frasa "${phrase}" sudah dimiliki oleh kategori "${ownerCat.name}" (${ownerCat.id}).`,
      };
    }
  }

  // Saring hanya frasa yang benar-benar baru bagi kategori target ALIAS
  const phrasesToSave =
    payload.tipe_aturan === 'ALIAS'
      ? cleanedPhrases.filter((phrase) => {
        const key = normalizeDictKey(phrase);
        return !currentDict.some(
          (cat) =>
            cat.id === payload.target_category_id &&
            cat.canonicalNames.some((c) => normalizeDictKey(c) === key)
        );
      })
      : cleanedPhrases;

  if (phrasesToSave.length === 0) {
    return { success: true };
  }

  // 3. Simulasi regresi: uji jalur canonical maupun scoring agar tidak membajak kategori lain
  const simulatedRule: CustomDictionaryRule = {
    id: 'SIMULATION',
    tipe_aturan: payload.tipe_aturan,
    dashboard_group: payload.dashboard_group,
    target_category_id: payload.target_category_id ?? null,
    nama_sub_kategori: payload.nama_sub_kategori.trim(),
    frasa_kunci: phrasesToSave,
    supporting_keywords: payload.supporting_keywords ?? [],
    is_active: true,
  };

  const simulatedDict = mergeRulesWithBaseDictionary([
    ...readLocalRules(),
    simulatedRule,
  ]);

  for (const existingCat of currentDict) {
    if (!existingCat.isActive) continue;
    const probes = [
      ...existingCat.canonicalNames.map((c) => `Akta ${c}`),
      ...existingCat.uniqueIdentifiers.map((u) => `Akta ${u} Sejahtera`),
    ];

    for (const sampleTitle of probes) {
      const beforeRes = classifyNotaryDeed(sampleTitle, currentDict);
      const afterRes = classifyNotaryDeed(sampleTitle, simulatedDict);

      if (
        beforeRes.category?.id !== afterRes.category?.id ||
        beforeRes.status !== afterRes.status
      ) {
        return {
          success: false,
          error: `Aturan ditolak karena mengubah hasil klasifikasi "${sampleTitle}" (seharusnya ${existingCat.name}).`,
        };
      }
    }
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
    p_frasa_kunci: phrasesToSave,
    p_supporting_keywords: payload.supporting_keywords ?? [],
    p_actor_name: payload.actor_name ?? 'Pengguna',
    p_alasan_perubahan: payload.alasan_perubahan ?? 'Penyesuaian hasil review klasifikasi',
    p_contoh_judul_akta: payload.contoh_judul_akta ?? null,
    p_dictionary_version: DICTIONARY_VERSION,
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
  applyRulesToMemory(updatedRules);

  return { success: true };
}

/**
 * Mengubah status aktif aturan kamus melalui RPC SECURITY DEFINER.
 */
export async function toggleCustomDictionaryRuleStatus(
  ruleId: string,
  isActive: boolean,
  alasanPerubahan?: string,
  actorName = 'Pengguna'
): Promise<{ success: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) {
    return { success: false, error: 'Koneksi Supabase tidak tersedia.' };
  }

  const { data, error } = await client.rpc('ubah_status_kamus_kategori_akta', {
    p_id: ruleId,
    p_is_active: isActive,
    p_alasan_perubahan: alasanPerubahan?.trim() || 'Perubahan status aktif aturan kamus',
    p_actor_name: actorName,
  });

  if (error || !data || data.success !== true) {
    return {
      success: false,
      error: error?.message || data?.message || 'Gagal memperbarui status kamus.',
    };
  }

  const cachedRules = readLocalRules();
  if (cachedRules.some((rule) => rule.id === ruleId)) {
    const updatedRules = cachedRules.map((rule) =>
      rule.id === ruleId ? { ...rule, is_active: isActive } : rule
    );
    writeLocalRules(updatedRules);
    applyRulesToMemory(updatedRules);
  } else {
    await ensureDictionarySynced(true);
  }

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

export function getEffectiveDashboardGroup(akta: {
  jenis_akta: string;
  classification?: { dashboard_group?: DashboardGroup | 'OTHER' } | null;
}): DashboardGroup | 'OTHER' {
  if (akta.classification?.dashboard_group) {
    return akta.classification.dashboard_group;
  }
  return resolveDashboardGroupFromJenisAkta(akta.jenis_akta);
}