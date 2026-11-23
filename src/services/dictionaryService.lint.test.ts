import { describe, it, expect } from 'vitest';
import * as svc from './dictionaryService';
import { lintDictionary } from './dictionaryService';
import { NOTARY_DEED_DICTIONARY } from '../types/deedCat';
import type { DeedCategory } from '../types/deedCat';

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
    const rule = { id: 'r1', tipe_aturan: 'ALIAS', dashboard_group: 'LEGAL', target_category_id: 'TIDAK_ADA',
      nama_sub_kategori: '', frasa_kunci: ['foo'], is_active: true } as any;
    expect(lintDictionary([mk('A', ['p'])], [rule]).map((i) => i.code)).toContain('ORPHAN_ALIAS');
  });
});