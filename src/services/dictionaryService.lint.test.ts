import { describe, it, expect } from 'vitest';
import * as svc from './dictionaryService';
import { getEffectiveDashboardGroup, lintDictionary, saveCustomDictionaryRule } from './dictionaryService';
import { NOTARY_DEED_DICTIONARY } from '../types/deedCat';
import type { DeedCategory } from '../types/deedCat';
import { classifyNotaryDeed } from '../utils/classifier';
import { mergeRulesWithBaseDictionary } from './dictionaryStore';

const mk = (id: string, u: string[], a: string[] = [], canon = [`x ${id}`]): DeedCategory => ({
  id, dashboardGroup: 'LEGAL', name: id, isActive: true, canonicalNames: canon,
  excludedKeywords: [], uniqueIdentifiers: u, exactAbbreviations: a, supportingKeywords: [],
});
const codes = (d: DeedCategory[]) => lintDictionary(d, []).map((i) => i.code);

describe('API publik dictionaryService (dipakai frontend)', () => {
  it('semua ekspor lama tetap ada', () => {
    for (const name of ['DICTIONARY_VERSION', 'lintDictionary', 'DASHBOARD_GROUP_LABELS', 'ensureDictionarySynced',
      'getActiveDictionarySync', 'saveCustomDictionaryRule', 'toggleCustomDictionaryRuleStatus',
      'resolveDashboardGroupFromJenisAkta', 'getSubCategoryNamesByGroup']) {
      expect((svc as any)[name], name).toBeDefined();
    }
  });
  it('resolveDashboardGroupFromJenisAkta tetap bekerja', () => {
    expect(svc.resolveDashboardGroupFromJenisAkta('Pendirian Perseroan Terbatas (PT)')).toBe('CORP');
    expect(svc.resolveDashboardGroupFromJenisAkta('Lainnya / Umum')).toBe('OTHER');
  });
});

describe('lintDictionary', () => {
  it('kamus asli tidak punya ERROR', () => {
    expect(lintDictionary(NOTARY_DEED_DICTIONARY, []).filter((i) => i.severity === 'ERROR')).toEqual([]);
  });
  it('canonical ganda lintas format terdeteksi', () => {
    expect(codes([mk('A', ['p'], [], ['Akta Hibah Saham']), mk('B', ['q'], [], ['hibah  saham'])])).toContain('DUPLICATE_CANONICAL');
  });
  it('tabrakan singkatan-unique tidak bergantung urutan', () => {
    expect(codes([mk('A', ['zz'], ['sha']), mk('B', ['sha'])])).toContain('UNIQUE_ABBR_COLLISION');
    expect(codes([mk('B', ['sha']), mk('A', ['zz'], ['sha'])])).toContain('UNIQUE_ABBR_COLLISION');
  });
  it('singkatan ganda antar kategori terdeteksi', () => {
    expect(codes([mk('A', ['p'], ['sha']), mk('B', ['q'], ['sha'])])).toContain('DUPLICATE_ABBREVIATION');
  });
  it('alias yatim terdeteksi', () => {
    const rule = {
      id: 'r1', tipe_aturan: 'ALIAS', dashboard_group: 'LEGAL', target_category_id: 'TIDAK_ADA',
      nama_sub_kategori: '', frasa_kunci: ['foo'], is_active: true
    } as any;
    expect(lintDictionary([mk('A', ['p'])], [rule]).map((i) => i.code)).toContain('ORPHAN_ALIAS');
  });
});

describe('getEffectiveDashboardGroup (anti-drift data lama)', () => {
  it('memprioritaskan dashboard_group dari snapshot klasifikasi meskipun jenis_akta tidak dikenali', () => {
    const result = getEffectiveDashboardGroup({
      jenis_akta: 'Sub Kategori Kustom Yang Sudah Dinonaktifkan',
      classification: { dashboard_group: 'FIN' },
    });
    expect(result).toBe('FIN');
  });

  it('melakukan fallback ke resolveDashboardGroupFromJenisAkta jika snapshot belum ada', () => {
    const result = getEffectiveDashboardGroup({
      jenis_akta: 'Pendirian Perseroan Terbatas (PT)',
      classification: null,
    });
    expect(result).toBe('CORP');
  });
});

describe('Tata kelola & invarian kamus (anti-timpa deedCat.ts)', () => {
  it('mergeRulesWithBaseDictionary mengabaikan frasa aturan kustom yang menabrak kamus utama', () => {
    const baseSample = NOTARY_DEED_DICTIONARY.find((c) => c.isActive && c.canonicalNames.length > 0)!;
    const reservedPhrase = baseSample.canonicalNames[0];

    const hijackRule = {
      id: 'hijack-1',
      tipe_aturan: 'SUB_KATEGORI_BARU' as const,
      dashboard_group: 'RELAAS' as const,
      target_category_id: null,
      nama_sub_kategori: 'Kategori Pembajak',
      frasa_kunci: [reservedPhrase],
      is_active: true,
    };

    const merged = mergeRulesWithBaseDictionary([hijackRule]);
    const evalResult = classifyNotaryDeed(`Akta ${reservedPhrase}`, merged);

    // Hasil klasifikasi wajib tetap milik kategori asli di deedCat.ts
    expect(evalResult.category?.id).toBe(baseSample.id);
  });

  it('saveCustomDictionaryRule menolak frasa PPAT/Non-Akta sebelum memanggil RPC', async () => {
    const res = await saveCustomDictionaryRule({
      tipe_aturan: 'SUB_KATEGORI_BARU',
      dashboard_group: 'PROP',
      nama_sub_kategori: 'Jual Beli Tanah PPAT',
      frasa_kunci: ['Akta Jual Beli Tanah'],
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain('terdeteksi sebagai PPAT');
  });

  it('merge mengabaikan variasi format dan singkatan kamus utama', () => {
    const base = NOTARY_DEED_DICTIONARY.find((c) => c.isActive && c.exactAbbreviations.length > 0)!;
    const merged = mergeRulesWithBaseDictionary([{
      id: 'h2', tipe_aturan: 'SUB_KATEGORI_BARU', dashboard_group: 'RELAAS', target_category_id: null,
      nama_sub_kategori: 'Pembajak', frasa_kunci: [base.exactAbbreviations[0].toUpperCase() + '.'], is_active: true,
    }]);
    expect(merged.some((c) => c.id === 'CUSTOM-h2')).toBe(false);
  });

  it('aturan kustom pertama menang atas aturan kedua dengan frasa sama', () => {
    const mk = (id: string) => ({
      id, tipe_aturan: 'SUB_KATEGORI_BARU' as const, dashboard_group: 'OBL' as const,
      target_category_id: null, nama_sub_kategori: `Sub ${id}`, frasa_kunci: ['Konsorsium Riset Antariksa'], is_active: true
    });
    const merged = mergeRulesWithBaseDictionary([mk('a'), mk('b')]);
    expect(merged.some((c) => c.id === 'CUSTOM-a')).toBe(true);
    expect(merged.some((c) => c.id === 'CUSTOM-b')).toBe(false);
  });

  it('saveCustomDictionaryRule menolak duplikasi frasa yang sudah dimiliki kategori lain', async () => {
    const existingCat = NOTARY_DEED_DICTIONARY.find((c) => c.isActive && c.canonicalNames.length > 0)!;

    const res = await saveCustomDictionaryRule({
      tipe_aturan: 'ALIAS',
      dashboard_group: 'RELAAS',
      target_category_id: 'RELAAS_BERITA_ACARA',
      nama_sub_kategori: 'Berita Acara',
      frasa_kunci: [existingCat.canonicalNames[0]],
    });

    expect(res.success).toBe(false);
    expect(res.error).toContain('sudah dimiliki');
  });

  it('invarian konsistensi diri: setiap canonicalName di kamus utama kembali ke kategorinya sendiri', () => {
    const activeCats = NOTARY_DEED_DICTIONARY.filter((c) => c.isActive);
    expect(activeCats.length).toBeGreaterThan(0);

    for (const cat of activeCats) {
      for (const canonical of cat.canonicalNames) {
        const res = classifyNotaryDeed(`Akta ${canonical}`, NOTARY_DEED_DICTIONARY);
        expect(res.category?.id, `Canonical "${canonical}" gagal kembali ke ${cat.id}`).toBe(cat.id);
        expect(['AUTO', 'REVIEW']).toContain(res.status);
      }
    }
  });
});