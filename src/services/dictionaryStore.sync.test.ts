import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const { getSavedSupabaseConfigMock, getSupabaseClientMock } = vi.hoisted(() => ({
  getSavedSupabaseConfigMock: vi.fn(),
  getSupabaseClientMock: vi.fn(),
}));

vi.mock('../core/supabase/client', () => ({
  getSavedSupabaseConfig: getSavedSupabaseConfigMock,
  getSupabaseClient: getSupabaseClientMock,
}));

const PROJECT_URL = 'https://ledger.example.test';
const STORAGE_KEY = 'notary_kamus_kategori_akta_v1';
const STORAGE_SYNCED_AT_KEY = `${STORAGE_KEY}_synced_at`;
const STORAGE_SYNCED_PROJECT_KEY = `${STORAGE_KEY}_synced_project`;
const STORAGE_ATTEMPTED_AT_KEY = `${STORAGE_KEY}_attempted_at`;
const storage = new Map<string, string>();
const localStorageMock = {
  getItem: vi.fn((key: string) => storage.get(key) ?? null),
  setItem: vi.fn((key: string, value: string) => storage.set(key, value)),
};

const rule = {
  id: 'rule-1',
  tipe_aturan: 'SUB_KATEGORI_BARU' as const,
  dashboard_group: 'OBL' as const,
  target_category_id: null,
  nama_sub_kategori: 'Konsorsium Riset Antariksa',
  frasa_kunci: ['Konsorsium Riset Antariksa'],
  is_active: true,
};

function createClient(response: { data: unknown; error: unknown }) {
  const order = vi.fn().mockResolvedValue(response);
  const eq = vi.fn(() => ({ order }));
  const select = vi.fn(() => ({ eq }));
  const from = vi.fn(() => ({ select }));
  const rpc = vi.fn().mockResolvedValue({ data: { success: true }, error: null });
  const client = { from, rpc };
  getSupabaseClientMock.mockReturnValue(client);
  return { client, from, select, eq, order, rpc };
}

describe('sinkronisasi kamus kategori akta', () => {
  beforeEach(() => {
    vi.resetModules();
    storage.clear();
    vi.stubGlobal('localStorage', localStorageMock);
    getSupabaseClientMock.mockReset();
    getSavedSupabaseConfigMock.mockReturnValue({ url: PROJECT_URL, anonKey: '' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('memakai cache localStorage yang masih segar tanpa query Supabase', async () => {
    storage.set(STORAGE_KEY, JSON.stringify([rule]));
    storage.set(STORAGE_SYNCED_AT_KEY, String(Date.now()));
    storage.set(STORAGE_SYNCED_PROJECT_KEY, PROJECT_URL);
    const { from } = createClient({ data: [], error: null });
    const { ensureDictionarySynced } = await import('./dictionaryStore');

    const dictionary = await ensureDictionarySynced();

    expect(from).not.toHaveBeenCalled();
    expect(dictionary.some((category) => category.id === 'CUSTOM-rule-1')).toBe(true);
  });

  it('tidak memakai cache dari project Supabase yang berbeda', async () => {
    storage.set(STORAGE_KEY, JSON.stringify([rule]));
    storage.set(STORAGE_SYNCED_AT_KEY, String(Date.now()));
    storage.set(STORAGE_SYNCED_PROJECT_KEY, 'https://another-ledger.example.test');
    const { from } = createClient({ data: [], error: null });
    const { ensureDictionarySynced } = await import('./dictionaryStore');

    await ensureDictionarySynced();

    expect(from).toHaveBeenCalledTimes(1);
  });

  it('mengambil hanya kolom aturan yang diperlukan saat refresh paksa', async () => {
    const refreshedRule = { ...rule, id: 'rule-2', nama_sub_kategori: 'Rekayasa Penerbangan' };
    storage.set(STORAGE_KEY, JSON.stringify([rule]));
    storage.set(STORAGE_SYNCED_AT_KEY, String(Date.now()));
    const { select } = createClient({ data: [refreshedRule], error: null });
    const { ensureDictionarySynced } = await import('./dictionaryStore');

    const dictionary = await ensureDictionarySynced(true);

    expect(select).toHaveBeenCalledWith(
      'id, tipe_aturan, dashboard_group, target_category_id, nama_sub_kategori, frasa_kunci, supporting_keywords, is_active'
    );
    expect(dictionary.some((category) => category.id === 'CUSTOM-rule-2')).toBe(true);
  });

  it('mengantrekan refresh paksa dan menyatukan refresh paksa yang berjalan bersamaan', async () => {
    const { from } = createClient({ data: [], error: null });
    const { ensureDictionarySynced } = await import('./dictionaryStore');

    await Promise.all([
      ensureDictionarySynced(),
      ensureDictionarySynced(true),
      ensureDictionarySynced(true),
    ]);

    expect(from).toHaveBeenCalledTimes(2);
  });

  it('menahan percobaan ulang singkat jika sinkronisasi gagal', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { from } = createClient({ data: null, error: new Error('offline') });
    const { ensureDictionarySynced } = await import('./dictionaryStore');

    await ensureDictionarySynced();
    await ensureDictionarySynced();

    expect(from).toHaveBeenCalledTimes(1);
    expect(storage.has(STORAGE_ATTEMPTED_AT_KEY)).toBe(true);
  });

  it('memperbarui cache lokal setelah toggle tanpa mengunduh ulang seluruh kamus', async () => {
    storage.set(STORAGE_KEY, JSON.stringify([rule]));
    storage.set(STORAGE_SYNCED_AT_KEY, String(Date.now()));
    const { from, rpc } = createClient({ data: [], error: null });
    const { toggleCustomDictionaryRuleStatus } = await import('./dictionaryService');
    const { getActiveDictionarySync, readLocalRules } = await import('./dictionaryStore');

    const result = await toggleCustomDictionaryRuleStatus('rule-1', false);

    expect(result.success).toBe(true);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(from).not.toHaveBeenCalled();
    expect(readLocalRules()[0].is_active).toBe(false);
    expect(getActiveDictionarySync().some((category) => category.id === 'CUSTOM-rule-1')).toBe(false);
  });
});
