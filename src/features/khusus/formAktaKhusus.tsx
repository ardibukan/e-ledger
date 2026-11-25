import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { DateMaskInput } from '../../components/ui/DateMaskInput';
import { TimePicker24 } from '../../components/ui/TimePicker24';
import { PartyBuilder, PartyItem, formatPartiesToLegalString } from '../pencatatan/PartyBuilder';
import { useAuth } from '../../context/AuthContext';
import { Modal } from '../../components/ui/Modal';
import {
  recordAktaKhusus,
  fetchAllAnomalyDeeds,
  deleteAktaKhusus
} from '../../services/aktaKhususService';
import { formatDateIndo, getTodayDateString } from '../../utils/dateFormatter';
import { classifyNotaryDeed, ClassificationResult } from '../../utils/classifier';
import {
  DASHBOARD_GROUP_LABELS,
  ensureDictionarySynced,
  getActiveDictionarySync,
  saveCustomDictionaryRule,
  DICTIONARY_VERSION,
  getEffectiveDashboardGroup
} from '../../services/dictionaryService';
import { DashboardGroup } from '../../types/deedCat';
import { formatDeedTitleCase } from '../../utils/textFormatter';
import { AktaClassificationMeta, AktaKhusus, ROLE_PERMISSIONS } from '../../types';
import {
  FileText,
  CheckCircle2,
  Lock,
  Trash2,
  RefreshCw,
  Search,
  BookOpen,
  Info,
  Scale,
  X,
  Tag,
  List,
  Plus
} from 'lucide-react';
import { formatParaPihakMultilist } from '../../utils/spellNumber';

export const FormAktaKhusus: React.FC = () => {
  const { activeRole, currentUser } = useAuth();

  const [activeTab, setActiveTab] = useState<'list' | 'form'>('list');

  // Form Fields State (Nomor Repertorium & Nomor Akta strictly strings)
  const [nomorRepertorium, setNomorRepertorium] = useState<string>('');
  const [nomorAkta, setNomorAkta] = useState<string>('');
  const [tanggal, setTanggal] = useState<string>(getTodayDateString());
  const [jam, setJam] = useState<string>('09:00');
  const [namaAkta, setNamaAkta] = useState<string>('');
  const [alasanKhusus, setalasanKhusus] = useState<string>('');

  // State kategori otomatis berdasarkan Nama / Judul Akta
  const [selectedGroup, setSelectedGroup] = useState<DashboardGroup | 'OTHER'>('OTHER');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [jenisAkta, setJenisAkta] = useState<string>('Lainnya / Umum');
  const [classification, setClassification] = useState<ClassificationResult | null>(null);

  // State kontrol koreksi manual & pembelajaran kamus
  const [isManualOverride, setIsManualOverride] = useState<boolean>(false);
  const [isCreatingNewSub, setIsCreatingNewSub] = useState<boolean>(false);
  const [newSubCategoryName, setNewSubCategoryName] = useState<string>('');
  const [saveAsAlias, setSaveAsAlias] = useState<boolean>(false);
  const [alasanKamus, setAlasanKamus] = useState<string>('');
  const canManageDictionary = ROLE_PERMISSIONS[activeRole].canManageDictionary;

  useEffect(() => {
    ensureDictionarySynced();
  }, []);

  // Klasifikasi otomatis dengan debounce 250ms
  useEffect(() => {
    const trimmed = namaAkta.trim();
    if (!trimmed) {
      setClassification(null);
      setSelectedGroup('OTHER');
      setSelectedCategoryId(null);
      setJenisAkta('Lainnya / Umum');
      setIsManualOverride(false);
      setIsCreatingNewSub(false);
      setNewSubCategoryName('');
      setAlasanKamus('');
      setSaveAsAlias(false);
      return;
    }

    const timer = setTimeout(() => {
      const result = classifyNotaryDeed(trimmed, getActiveDictionarySync());
      setClassification(result);
      setIsManualOverride(false);
      setIsCreatingNewSub(false);
      setSaveAsAlias(false);
      setAlasanKamus('');

      if (result.status === 'OUT_OF_SCOPE') {
        setSelectedGroup('OTHER');
        setSelectedCategoryId(null);
        setJenisAkta(
          result.outOfScopeReason === 'PPAT'
            ? 'Di Luar Kewenangan (Akta PPAT)'
            : 'Layanan Non-Akta'
        );
      } else if (result.category) {
        setSelectedGroup(result.category.dashboardGroup);
        setSelectedCategoryId(result.category.id);
        setJenisAkta(result.category.name); // Sub-kategori spesifik, bukan label makro
      } else {
        setSelectedGroup('OTHER');
        setSelectedCategoryId(null);
        setJenisAkta('Lainnya / Umum');
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [namaAkta]);

  // Parties Builder
  const [parties, setParties] = useState<PartyItem[]>([
    { id: 'khusus-p1', primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
    { id: 'khusus-p2', primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
  ]);
  const [paraPihak, setParaPihak] = useState<string>('');

  // Operational State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [statusModal, setStatusModal] = useState<{
    isOpen: boolean;
    type: 'success' | 'error';
    title: string;
    message: string;
  }>({ isOpen: false, type: 'success', title: '', message: '' });

  // State Modal Konfirmasi Hapus
  const [deleteModal, setDeleteModal] = useState<{
    isOpen: boolean;
    target: { id: string; repNo: string; aktaNo: string } | null;
  }>({ isOpen: false, target: null });

  // Table State of Anomaly Deeds
  const [anomalyDeeds, setAnomalyDeeds] = useState<AktaKhusus[]>([]);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const loadAnomalyDeeds = async () => {
    setIsLoadingList(true);
    try {
      const data = await fetchAllAnomalyDeeds({ searchQuery });
      setAnomalyDeeds(data);
    } catch (err) {
      console.error('Error fetching anomaly deeds:', err);
    } finally {
      setIsLoadingList(false);
    }
  };

  useEffect(() => {
    if (activeRole === 'NOTARIS') {
      loadAnomalyDeeds();
    }
  }, [activeRole, searchQuery]);

  const handlePartiesChange = (newParties: PartyItem[]) => {
    setParties(newParties);
    const compiled = formatPartiesToLegalString(newParties);
    setParaPihak(compiled);
  };

  const handleResetForm = () => {
    setNomorRepertorium('');
    setNomorAkta('');
    setNamaAkta('');
    setSelectedGroup('OTHER');
    setSelectedCategoryId(null);
    setJenisAkta('Lainnya / Umum');
    setClassification(null);
    setIsManualOverride(false);
    setIsCreatingNewSub(false);
    setNewSubCategoryName('');
    setSaveAsAlias(false);
    setalasanKhusus('');
    setAlasanKamus('');
    setParties([
      { id: `khusus-${Date.now()}-1`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
      { id: `khusus-${Date.now()}-2`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
    ]);
    setParaPihak('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (activeRole !== 'NOTARIS') {
      setStatusModal({
        isOpen: true,
        type: 'error',
        title: 'Akses Ditolak',
        message: 'Hanya Notaris yang memiliki wewenang hukum mencatat akta penomoran khusus.'
      });
      return;
    }

    const sanitizedNamaAkta = formatDeedTitleCase(namaAkta);

    if (!nomorRepertorium.trim()) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Nomor Repertorium (teks) wajib diisi. Contoh: 1234a, 15 bis.' });
      return;
    }
    if (!nomorAkta.trim()) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Nomor Akta (teks) wajib diisi. Contoh: 102a, 102 bis.' });
      return;
    }
    if (!sanitizedNamaAkta) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Nama / Judul Akta wajib diisi.' });
      return;
    }
    if (!paraPihak.trim()) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Para Pihak wajib diisi.' });
      return;
    }
    if (!alasanKhusus.trim()) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Alasan penomoran khusus / sisipan wajib dicantumkan untuk pertanggungjawaban yuridis.' });
      return;
    }
    if (isCreatingNewSub && !newSubCategoryName.trim()) {
      setStatusModal({ isOpen: true, type: 'error', title: 'Validasi Gagal', message: 'Nama sub-kategori baru wajib diisi.' });
      return;
    }

    const latestResult = classifyNotaryDeed(sanitizedNamaAkta, getActiveDictionarySync());

    // Block saving if detected as PPAT / Non-Akta and the user did not manually override
    if (latestResult.status === 'OUT_OF_SCOPE' && !isManualOverride) {
      setStatusModal({
        isOpen: true,
        type: 'error',
        title: 'Di Luar Kewenangan Notaris',
        message:
          latestResult.outOfScopeReason === 'PPAT'
            ? 'Akta PPAT tidak dapat dicatat ke dalam daftar Akta Notaris. Klik "Tetap Pilih Kategori Notaris Secara Manual" jika objeknya bukan hak atas tanah.'
            : 'Layanan Non-Akta (Legalisasi/Waarmerking/Covernote) dicatat di buku register khusus, bukan Akta Notaris.'
      });
      return;
    }

    let resolvedJenisAkta = jenisAkta;
    let resolvedGroup = selectedGroup;
    let resolvedTargetId = selectedCategoryId;

    if (isCreatingNewSub && newSubCategoryName.trim()) {
      resolvedJenisAkta = formatDeedTitleCase(newSubCategoryName);
    } else if (!isManualOverride) {
      if (latestResult.category) {
        resolvedJenisAkta = latestResult.category.name;
        resolvedGroup = latestResult.category.dashboardGroup;
        resolvedTargetId = latestResult.category.id;
      } else {
        resolvedJenisAkta = 'Lainnya / Umum';
        resolvedGroup = 'OTHER';
        resolvedTargetId = null;
      }
    }

    setIsSubmitting(true);

    try {
      let createdCustomCategoryId: string | null = null;

      if (canManageDictionary && resolvedGroup !== 'OTHER' && (isCreatingNewSub || saveAsAlias)) {
        const dictRes = await saveCustomDictionaryRule({
          tipe_aturan: isCreatingNewSub ? 'SUB_KATEGORI_BARU' : 'ALIAS',
          dashboard_group: resolvedGroup,
          target_category_id: isCreatingNewSub ? null : resolvedTargetId,
          nama_sub_kategori: resolvedJenisAkta,
          frasa_kunci: [sanitizedNamaAkta],
          actor_name: currentUser.name,
          alasan_perubahan:
            alasanKamus.trim() ||
            (isCreatingNewSub
              ? `Penambahan sub-kategori baru pada akta khusus "${sanitizedNamaAkta}"`
              : `Penambahan alias untuk kategori ${resolvedJenisAkta}`),
          contoh_judul_akta: sanitizedNamaAkta,
        });

        if (!dictRes.success) {
          setStatusModal({
            isOpen: true,
            type: 'error',
            title: 'Aturan Kamus Ditolak',
            message: dictRes.error || 'Gagal menyimpan aturan ke kamus kategori akta.',
          });
          return;
        }

        if (isCreatingNewSub) {
          const createdCat = getActiveDictionarySync().find(
            (c) => c.id.startsWith('CUSTOM-') && c.name === resolvedJenisAkta
          );
          createdCustomCategoryId = createdCat?.id ?? null;
        }
      }

      const finalCategoryId = isCreatingNewSub ? createdCustomCategoryId : resolvedTargetId;
      const classificationMeta: AktaClassificationMeta = {
        category_id: finalCategoryId,
        dashboard_group: resolvedGroup,
        jenis_akta_snapshot: resolvedJenisAkta,
        status: isManualOverride ? 'MANUAL_OVERRIDE' : latestResult.status,
        match_method: isManualOverride ? 'MANUAL' : latestResult.matchMethod,
        confidence: isManualOverride ? 100 : latestResult.confidence,
        dictionary_version: DICTIONARY_VERSION,
        is_manual_override: isManualOverride,
        alasan_koreksi: isManualOverride
          ? alasanKamus.trim() || 'Pilihan kategori manual pada akta khusus'
          : null,
      };

      const result = await recordAktaKhusus(
        {
          nomor_repertorium: nomorRepertorium.trim(),
          nomor_akta: nomorAkta.trim(),
          tanggal_akta: tanggal,
          jam_akta: jam,
          nama_akta: sanitizedNamaAkta,
          jenis_akta: resolvedJenisAkta,
          para_pihak: paraPihak.trim(),
          sifat_akta: sanitizedNamaAkta,
          bentuk_dokumen: 'Minuta',
          alasan_khusus: alasanKhusus.trim(),
          classification: classificationMeta,
        },
        currentUser.name,
        activeRole
      );

      if (!result.success || !result.akta) {
        setStatusModal({
          isOpen: true,
          type: 'error',
          title: 'Gagal Menyimpan',
          message: result.error || 'Gagal menyimpan akta khusus.'
        });
      } else {

        setStatusModal({
          isOpen: true,
          type: 'success',
          title: 'Berhasil Disimpan',
          message: `Akta khusus berjudul: "${result.akta.nama_akta}" - Nomor Akta: "${result.akta.nomor_akta}" & Repertorium: "${result.akta.nomor_repertorium}" berhasil disimpan di tabel terpisah 'akta_khusus' tanpa memengaruhi counter e-ledger.`
        });
        handleResetForm();
        loadAnomalyDeeds();
        setActiveTab('list');
      }
    } catch (err: any) {
      setStatusModal({
        isOpen: true,
        type: 'error',
        title: 'Kesalahan Sistem',
        message: err?.message || 'Terjadi kesalahan sistem saat menyimpan.'
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  // Trigger Modal Hapus (bukan browser confirm)
  const openDeleteModal = (id: string, repNo: string, aktaNo: string) => {
    setDeleteModal({
      isOpen: true,
      target: { id, repNo, aktaNo }
    });
  };

  // Eksekusi Hapus dari Modal
  const confirmDelete = async () => {
    if (!deleteModal.target) return;
    const { id } = deleteModal.target;

    setDeletingId(id);
    try {
      const res = await deleteAktaKhusus(id, currentUser.name, activeRole);
      if (res.success) {
        setAnomalyDeeds(prev => prev.filter(d => d.id !== id));
        setDeleteModal({ isOpen: false, target: null });
        setStatusModal({
          isOpen: true,
          type: 'success',
          title: 'Berhasil Dihapus',
          message: 'Data akta khusus telah berhasil dihapus dan dicatat dalam Audit Trail.'
        });
      } else {
        setDeleteModal({ isOpen: false, target: null });
        setStatusModal({
          isOpen: true,
          type: 'error',
          title: 'Gagal Menghapus',
          message: res.error || 'Gagal menghapus akta khusus.'
        });
      }
    } catch (err: any) {
      setDeleteModal({ isOpen: false, target: null });
      setStatusModal({
        isOpen: true,
        type: 'error',
        title: 'Kesalahan Sistem',
        message: err?.message || 'Gagal menghapus.'
      });
    } finally {
      setDeletingId(null);
    }
  };

  // RBAC Access Guard: Strictly NOTARIS only
  if (activeRole !== 'NOTARIS') {
    return (
      <div className="max-w-4xl mx-auto py-12 px-4">
        <div className="p-8 rounded-2xl bg-white dark:bg-slate-900 border border-rose-200 dark:border-rose-900/60 shadow-lg text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-rose-100 dark:bg-rose-950/60 flex items-center justify-center text-rose-600 dark:text-rose-400">
            <Lock className="w-8 h-8" />
          </div>
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 font-display">
              Akses Dibatasi — Khusus Pejabat Notaris
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-2 max-w-lg mx-auto">
              Formulir <strong>Akta Khusus</strong> diperuntukkan secara eksklusif bagi Pejabat Notaris (Role: <code>NOTARIS</code>).
              Staf input atau Admin tidak diizinkan menerbitkan nomor akta non-integer atau sisipan demi menjaga integritas data.
            </p>
          </div>
          <div className="pt-2 text-xs text-slate-500 font-mono">
            Sesi aktif Anda saat ini: <span className="font-bold uppercase text-slate-700 dark:text-slate-300">{activeRole}</span>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-5xl mx-auto pb-12">

      {/* Tab Navigation */}
      <div className="sticky top-16 z-20 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 backdrop-blur-xs py-3 -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 border border-slate-200/70 dark:border-slate-700/70">
          <button
            type="button"
            onClick={() => setActiveTab('list')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${activeTab === 'list'
              ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
          >
            <List className="w-3.5 h-3.5" />
            <span>Daftar Akta Khusus</span>
            <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
              {anomalyDeeds.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('form')}
            className={`flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer ${activeTab === 'form'
              ? 'bg-white dark:bg-slate-900 text-purple-700 dark:text-purple-300 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Catat Akta Khusus</span>
          </button>
        </div>
      </div>

      {/* Header */}
      <div>
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-medium text-slate-900 dark:text-slate-100 font-display flex items-center gap-2">
              Pencatatan Akta Khusus
              <span className="text-[10px] font-mono px-2 py-0.5 text-center rounded-full bg-purple-100 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700">
                Wewenang Notaris
              </span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Input nomor repertorium dan nomor akta format string (contoh: <code>1234a</code>, <code>102a</code>, <code>15 bis</code>) yang terisolasi dari tabel akta utama dan tidak menyentuh counter sekuensial.
            </p>
          </div>
        </div>
      </div>

      {/* Safety & Isolation Notice */}
      <div className="p-4 rounded-xl bg-gradient-to-r from-purple-50 via-indigo-50/40 to-sky-50 dark:from-purple-950/40 dark:via-indigo-950/20 dark:to-sky-950/30 border border-purple-200/80 dark:border-purple-800/60 flex items-start gap-3">
        <Info className="w-5 h-5 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />
        <div className="text-xs text-slate-700 dark:text-slate-300 space-y-1">
          <p className="font-semibold text-purple-900 dark:text-purple-200">
            Prinsip Isolasi Data dan Integrasi Laporan:
          </p>
          <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
            <li>
              <strong>Isolasi Penyimpanan:</strong> Data disimpan terpisah pada tabel <strong><code>akta_khusus</code></strong> sehingga tabel utama <code>akta</code> tetap terjaga dengan urutan nomor murni.
            </li>
            <li>
              <strong>Counter Tetap Konsisten:</strong> Sistem tidak menambah nilai <code>counter_repertorium</code> maupun <code>counter_akta_bulanan</code>, sehingga urutan penomoran utama tetap terjaga.
            </li>
            <li>
              <strong>Integrasi Otomatis pada Laporan:</strong> Pada modul Laporan Bulanan, data ini otomatis digabungkan sesuai urutan natural (misalnya: 102 &rarr; 102a &rarr; 103) dan ditampilkan setara dengan akta reguler tanpa label khusus.
            </li>
          </ul>
        </div>
      </div>

      {/* Form Card */}
      {activeTab === 'form' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200 font-display">
                Formulir Akta Khusus
              </h2>
            </div>
            <span className="text-[11px] text-slate-500">
              Semua field bertanda <span className="text-rose-500 font-bold">*</span> wajib diisi
            </span>
          </div>

          <form onSubmit={handleSubmit} className="p-6 space-y-6">

            {/* Section 1: Date & Time */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <DateMaskInput
                label="Tanggal Akta"
                value={tanggal}
                onChange={setTanggal}
                required
              />
              <TimePicker24
                label="Jam Akta (24 Jam WIB)"
                value={jam}
                onChange={setJam}
                required
              />
            </div>

            {/* Section 2: Non-Integer Numbers & Nama Akta (3 Kolom 1 Baris) */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-5 p-4 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-900/40 items-start">

              {/* Kolom 1: Nomor Repertorium */}
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Nomor Repertorium <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 1234a"
                  value={nomorRepertorium}
                  onChange={e => setNomorRepertorium(e.target.value)}
                  required
                  className="font-mono text-sm py-2.5 bg-white dark:bg-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Bisa memuat huruf akhiran, tanda strip, atau istilah latin (misal: <code>1234a</code>).
                </p>
              </div>

              {/* Kolom 2: Nomor Akta Bulanan */}
              <div className="md:col-span-3">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                  Nomor Akta Bulanan <span className="text-rose-500">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="Contoh: 102a"
                  value={nomorAkta}
                  onChange={e => setNomorAkta(e.target.value)}
                  required
                  className="font-mono text-sm py-2.5 bg-white dark:bg-slate-900"
                />
                <p className="text-[11px] text-slate-500 mt-1">
                  Nomor akta dalam bulan bersangkutan (contoh: <code>102a</code>).
                </p>
              </div>

              {/* Kolom 3: Nama / Judul Akta & Auto Badge */}
              <div className="md:col-span-6">
                <Input
                  label="Nama / Judul Akta"
                  placeholder="Contoh: Pelepasan Hak"
                  value={namaAkta}
                  onChange={(e) => setNamaAkta(e.target.value)}
                  onBlur={() => setNamaAkta((prev) => formatDeedTitleCase(prev))}
                  helperText="Kategori otomatis terklasifikasi dari judul akta tanpa perlu input manual"
                  className="font-mono text-sm py-2.5 bg-white dark:bg-slate-900"
                  required
                />
                {/* Panel Klasifikasi Otomatis & Koreksi Manual */}
                {namaAkta.trim() && (() => {
                  const subCategoriesInGroup =
                    selectedGroup !== 'OTHER'
                      ? getActiveDictionarySync().filter(
                        (cat) => cat.isActive && cat.dashboardGroup === selectedGroup
                      )
                      : [];

                  const isOutOfScope =
                    !isManualOverride && classification?.status === 'OUT_OF_SCOPE';

                  const showInteractiveSelector =
                    !isOutOfScope &&
                    (isManualOverride || !classification || classification.status !== 'AUTO');

                  // Gabungkan kandidat utama + alternatives sebagai chip pilihan cepat saat REVIEW
                  const quickReviewCandidates =
                    classification?.status === 'REVIEW' && classification.category
                      ? [
                        {
                          category: classification.category,
                          score: classification.score,
                          confidence: classification.confidence,
                          isTop: true,
                        },
                        ...classification.alternatives.map((alt) => ({
                          ...alt,
                          isTop: false,
                        })),
                      ]
                      : [];

                  return (
                    <div
                      className={`mt-2 p-3 rounded-xl border space-y-2.5 text-[11px] ${isOutOfScope
                        ? 'bg-[oklch(0.97_0.02_25)] dark:bg-[oklch(0.22_0.04_25)] border-[oklch(0.86_0.07_25)] dark:border-[oklch(0.38_0.09_25)]'
                        : 'bg-slate-50/90 dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800'
                        }`}
                    >
                      {/* Header Status Klasifikasi */}
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-slate-600 dark:text-slate-300">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Tag
                              className={`w-3.5 h-3.5 shrink-0 ${isOutOfScope
                                ? 'text-[oklch(0.55_0.18_25)] dark:text-[oklch(0.72_0.15_25)]'
                                : 'text-sky-500'
                                }`}
                            />
                            <span className="font-medium whitespace-nowrap">Kategori Akta:</span>

                            {classification?.status === 'REVIEW' && (
                              <span className="px-1.5 py-0.5 rounded bg-[oklch(0.95_0.05_85)] dark:bg-[oklch(0.28_0.06_85)] text-[oklch(0.45_0.12_75)] dark:text-[oklch(0.82_0.11_85)] border border-[oklch(0.85_0.08_85)] dark:border-[oklch(0.40_0.08_85)] font-mono text-[10px]">
                                Perlu Tinjauan • Skor Margin {classification.confidence}%
                              </span>
                            )}

                            {classification?.status === 'UNKNOWN' && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[10px]">
                                Belum Dikenali
                              </span>
                            )}
                          </div>

                          {!isOutOfScope && !showInteractiveSelector && selectedGroup !== 'OTHER' && (
                            <div className="flex items-center gap-1.5 flex-wrap pl-5 mb-0.5">
                              <span className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                                {DASHBOARD_GROUP_LABELS[selectedGroup]}
                              </span>
                              <span className="text-slate-400">/</span>
                              <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                                {jenisAkta}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="pl-5 sm:pl-0 pr-1 shrink-0 text-right">
                          {!isOutOfScope && !showInteractiveSelector && (
                            <button
                              type="button"
                              onClick={() => setIsManualOverride(true)}
                              className="text-[10px] sm:text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              Ubah Kategori
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Poin 5: Banner Peringatan OUT_OF_SCOPE (PPAT vs NON_AKTA) */}
                      {isOutOfScope && (
                        <div className="pl-5 space-y-2">
                          <p className="text-[11px] leading-relaxed text-[oklch(0.40_0.12_25)] dark:text-[oklch(0.84_0.08_25)]">
                            {classification?.outOfScopeReason === 'PPAT' ? (
                              <>
                                <strong>Terdeteksi Akta PPAT:</strong> Judul ini merupakan akta peralihan/pembebanan hak atas tanah yang dicatat dalam buku daftar akta PPAT, bukan Repertorium Notaris.
                              </>
                            ) : (
                              <>
                                <strong>Terdeteksi Layanan Non-Akta:</strong> Legalisasi, waarmerking, dan covernote dicatat dalam buku register khusus, bukan Akta Notaris.
                              </>
                            )}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setIsManualOverride(true);
                              setSelectedGroup('CORP');
                              const firstCat = getActiveDictionarySync().find(
                                (c) => c.isActive && c.dashboardGroup === 'CORP'
                              );
                              if (firstCat) {
                                setSelectedCategoryId(firstCat.id);
                                setJenisAkta(firstCat.name);
                              }
                            }}
                            className="text-[10px] font-semibold px-2.5 py-1 rounded-lg border border-[oklch(0.75_0.10_25)] dark:border-[oklch(0.45_0.10_25)] bg-white/80 dark:bg-slate-900 text-[oklch(0.42_0.14_25)] dark:text-[oklch(0.85_0.08_25)] hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            Tetap Pilih Kategori Notaris Secara Manual
                          </button>
                        </div>
                      )}

                      {/* Poin 6: Chip Pilihan Cepat Kandidat Teratas saat REVIEW */}
                      {showInteractiveSelector && quickReviewCandidates.length > 0 && (
                        <div className="space-y-1.5 pt-0.5">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 block">
                            Kandidat Terdekat (klik untuk memilih cepat):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {quickReviewCandidates.map((cand) => {
                              const isSelected =
                                !isCreatingNewSub && selectedCategoryId === cand.category.id;
                              return (
                                <button
                                  key={cand.category.id}
                                  type="button"
                                  onClick={() => {
                                    setIsManualOverride(true);
                                    setIsCreatingNewSub(false);
                                    setSelectedGroup(cand.category.dashboardGroup);
                                    setSelectedCategoryId(cand.category.id);
                                    setJenisAkta(cand.category.name);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer flex items-center gap-1.5 ${isSelected
                                    ? 'bg-sky-600 text-white border-sky-600 dark:bg-sky-500 dark:border-sky-500'
                                    : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700 hover:border-sky-400'
                                    }`}
                                >
                                  <span>{cand.category.name}</span>
                                  <span
                                    className={`text-[9px] font-mono px-1 rounded ${isSelected
                                      ? 'bg-sky-700/80 text-sky-100'
                                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                      }`}
                                  >
                                    {cand.score}p
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Dropdown Manual Kelompok Makro & Sub-Kategori */}
                      {showInteractiveSelector && (
                        <div className="space-y-2 pt-1">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                            {/* Dropdown 1: Kelompok Makro (DashboardGroup) */}
                            <select
                              value={selectedGroup}
                              onChange={(e) => {
                                const nextGroup = e.target.value as DashboardGroup | 'OTHER';
                                setSelectedGroup(nextGroup);
                                setIsManualOverride(true);
                                setIsCreatingNewSub(false);

                                if (nextGroup === 'OTHER') {
                                  setSelectedCategoryId(null);
                                  setJenisAkta('Lainnya / Umum');
                                } else {
                                  const firstMatch = getActiveDictionarySync().find(
                                    (c) => c.isActive && c.dashboardGroup === nextGroup
                                  );
                                  if (firstMatch) {
                                    setSelectedCategoryId(firstMatch.id);
                                    setJenisAkta(firstMatch.name);
                                  }
                                }
                              }}
                              className="w-full font-medium px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 text-[11px] focus:outline-none focus:border-sky-500"
                            >
                              {(Object.entries(DASHBOARD_GROUP_LABELS) as [DashboardGroup, string][]).map(
                                ([code, label]) => (
                                  <option key={code} value={code}>
                                    {label}
                                  </option>
                                )
                              )}
                              <option value="OTHER">Lainnya / Umum</option>
                            </select>

                            {/* Dropdown 2: Sub-Kategori Spesifik (category.name) */}
                            {selectedGroup !== 'OTHER' && (
                              <select
                                value={isCreatingNewSub ? '__NEW__' : selectedCategoryId ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setIsManualOverride(true);

                                  if (val === '__NEW__') {
                                    setIsCreatingNewSub(true);
                                    setSelectedCategoryId(null);
                                    setNewSubCategoryName(namaAkta.trim().replace(/^akta\s+/i, ''));
                                    setSaveAsAlias(true);
                                  } else {
                                    setIsCreatingNewSub(false);
                                    const chosen = subCategoriesInGroup.find((c) => c.id === val);
                                    if (chosen) {
                                      setSelectedCategoryId(chosen.id);
                                      setJenisAkta(chosen.name);
                                    }
                                  }
                                }}
                                className={`w-full font-semibold px-2.5 py-1.5 rounded-lg border text-[11px] focus:outline-none ${classification?.status === 'REVIEW'
                                  ? 'text-amber-900 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800'
                                  : 'text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                                  }`}
                              >
                                {subCategoriesInGroup.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </option>
                                ))}
                                <option value="__NEW__">+ Buat Sub-Kategori Baru...</option>
                              </select>
                            )}
                          </div>

                          {/* Input nama sub-kategori baru jika memilih opsi __NEW__ */}
                          {selectedGroup !== 'OTHER' && isCreatingNewSub && (
                            <input
                              type="text"
                              value={newSubCategoryName}
                              onChange={(e) => setNewSubCategoryName(e.target.value)}
                              onBlur={() => setNewSubCategoryName((prev) => formatDeedTitleCase(prev))}
                              placeholder="Masukkan nama sub-kategori baru..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] focus:outline-none"
                            />
                          )}

                          {/* Opsi simpan ke kamus */}
                          {selectedGroup !== 'OTHER' && !isCreatingNewSub && selectedCategoryId && (
                            <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none pt-0.5">
                              <input
                                type="checkbox"
                                checked={saveAsAlias}
                                onChange={(e) => setSaveAsAlias(e.target.checked)}
                                className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                              />
                              <span>
                                Simpan judul akta ini sebagai alias otomatis untuk{' '}
                                <strong className="text-slate-800 dark:text-slate-200">{jenisAkta}</strong>
                              </span>
                            </label>
                          )}

                          {/* Input alasan perubahan kamus untuk jejak audit (muncul jika menyimpan alias/sub-kategori baru) */}
                          {canManageDictionary && selectedGroup !== 'OTHER' && (isCreatingNewSub || saveAsAlias) && (
                            <input
                              type="text"
                              value={alasanKamus}
                              onChange={(e) => setAlasanKamus(e.target.value)}
                              placeholder="Alasan penambahan aturan kamus (opsional, untuk riwayat audit)..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] focus:outline-none focus:border-sky-500"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>
            </div>

            {/* Section 4: Parties (PartyBuilder) */}
            <div className="p-4 rounded-xl bg-slate-50/70 dark:bg-slate-950/40 border border-slate-200/80 dark:border-slate-800 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-purple-600" />
                Para Pihak / Penghadap <span className="text-rose-500">*</span>
              </h3>
              <PartyBuilder
                parties={parties}
                onChange={handlePartiesChange}
                compiledText={paraPihak}
                onCompiledTextChange={setParaPihak}
              />
            </div>

            {/* Section 5: Mandatory Anomaly Justification */}
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Alasan Penomoran Khusus / Sisipan (Wajib bagi Notaris) <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={2}
                placeholder="Contoh: Akta sisipan pengganti perbaikan yuridis berdasarkan persetujuan para pihak dan penetapan kantor notaris."
                value={alasanKhusus}
                onChange={e => setalasanKhusus(e.target.value)}
                required
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Penjelasan ini disimpan ke audit trail dan metadata akta khusus.
              </p>
            </div>

            {/* Submit Actions */}
            <div className="pt-2 flex items-center justify-end gap-3 border-t border-slate-100 dark:border-slate-800">
              <Button
                type="button"
                variant="outline"
                onClick={handleResetForm}
                disabled={isSubmitting}
              >
                Reset Formulir
              </Button>
              <Button
                type="submit"
                variant="gradient"
                isLoading={isSubmitting}
                disabled={isSubmitting}
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                {isSubmitting ? 'Menyimpan Akta Khusus...' : 'Simpan Akta Khusus'}
              </Button>
            </div>
          </form>
        </div>
      )}

      {/* List of Recorded Anomaly Deeds */}
      {activeTab === 'list' && (
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Scale className="w-4 h-4 text-purple-600 dark:text-purple-400" />
              <h2 className="text-lg font-medium text-slate-800 dark:text-slate-200">
                Daftar Akta Khusus ({anomalyDeeds.length})
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5" />
                <input
                  type="text"
                  placeholder="Cari akta khusus..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-1 focus:ring-purple-500 w-48"
                />
              </div>
              <button
                onClick={loadAnomalyDeeds}
                className="p-1.5 text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800"
                title="Muat Ulang"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingList ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {anomalyDeeds.length === 0 ? (
            <div className="p-8 text-center text-slate-500 dark:text-slate-400 text-xs">
              {isLoadingList ? 'Memuat data akta khusus...' : 'Belum ada akta khusus yang tercatat.'}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-center">
                <thead className="bg-slate-50 dark:bg-slate-950/50 text-[11px] font-bold uppercase tracking-wider text-slate-500 border-b border-slate-200/80 dark:border-slate-800">
                  <tr>
                    <th className="px-4 py-3">No. Repertorium</th>
                    <th className="px-4 py-3">No. Akta</th>
                    <th className="px-4 py-3">Tanggal / Waktu</th>
                    <th className="px-4 py-3">Nama Akta</th>
                    <th className="px-4 py-3">Para Pihak</th>
                    <th className="px-4 py-3">Alasan Khusus</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {anomalyDeeds.map(d => (
                    <tr key={d.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-mono font-bold text-purple-700 dark:text-purple-300">
                        {d.nomor_repertorium}
                      </td>
                      <td className="px-4 py-3 font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {d.nomor_akta}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        <div>{formatDateIndo(d.tanggal_akta)}</div>
                        <div className="text-[10px] text-slate-400">{d.jam_akta} WIB</div>
                      </td>
                      <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-[240px]">
                        <div className="flex flex-col items-center gap-1">
                          <span className="truncate w-full" title={d.nama_akta}>
                            {d.nama_akta}
                          </span>

                          {d.jenis_akta && (() => {
                            const groupCode = getEffectiveDashboardGroup(d);
                            const groupLabel =
                              groupCode !== 'OTHER' ? DASHBOARD_GROUP_LABELS[groupCode] : null;
                            const isLegacyGroupOnly =
                              groupLabel && groupLabel.toLowerCase() === d.jenis_akta.toLowerCase();

                            return (
                              <div className="flex flex-col items-center gap-1">
                                {groupLabel && !isLegacyGroupOnly && (
                                  <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                    {groupLabel}
                                  </span>
                                )}
                                <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300">
                                  {d.jenis_akta}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 max-w-xs text-slate-600 dark:text-slate-300 whitespace-pre-line text-[11px] leading-relaxed text-left" title={d.para_pihak}>
                        {formatParaPihakMultilist(d.para_pihak)}
                      </td>
                      <td className="px-4 py-3 text-slate-500 dark:text-slate-400 italic max-w-[200px] truncate" title={d.alasan_khusus}>
                        {d.alasan_khusus}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => openDeleteModal(d.id, d.nomor_repertorium, d.nomor_akta)}
                          disabled={deletingId === d.id}
                          className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors cursor-pointer"
                          title="Hapus Akta Khusus"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      )}

      {/* Modal Status (Sukses / Error) */}
      <Modal
        isOpen={statusModal.isOpen}
        onClose={() => setStatusModal(prev => ({ ...prev, isOpen: false }))}
        title={statusModal.title}
        maxWidth="md"
      >
        <div className="py-2 space-y-5">
          <div className="flex flex-col sm:flex-row items-center sm:items-start text-center sm:text-left gap-3 sm:gap-4">
            <div className={`p-3 rounded-2xl shrink-0 border ${statusModal.type === 'success'
              ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border-emerald-200 dark:border-emerald-800/60'
              : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-800/60'
              }`}>
              {statusModal.type === 'success' ? (
                <CheckCircle2 className="w-6 h-6" />
              ) : (
                <Info className="w-6 h-6" />
              )}
            </div>

            <div className="space-y-1.5 pt-0.5">
              <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display">
                {statusModal.type === 'success' ? 'Transaksi Berhasil' : 'Pemberitahuan Sistem'}
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {statusModal.message}
              </p>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex justify-end">
            <Button
              type="button"
              variant="gradient"
              onClick={() => setStatusModal(prev => ({ ...prev, isOpen: false }))}
              className={
                statusModal.type === 'success'
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs px-5 py-2 rounded-xl'
                  : 'bg-slate-900 hover:bg-slate-800 text-white font-medium text-xs px-5 py-2 rounded-xl'
              }
            >
              Mengerti
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal Konfirmasi Hapus */}
      <Modal
        isOpen={deleteModal.isOpen}
        onClose={() => setDeleteModal({ isOpen: false, target: null })}
        title="Konfirmasi Penghapusan Akta Khusus"
        description="Data yang dihapus akan dicabut dari register terpisah dan riwayatnya disimpan ke Audit Trail."
        maxWidth="md"
      >
        <div className="py-2 space-y-4">
          {deleteModal.target && (
            <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/80 space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Target Akta Khusus:
              </div>
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div>
                  <span className="text-slate-500 block text-[11px]">No. Repertorium</span>
                  <strong className="font-mono text-purple-700 dark:text-purple-300 font-bold text-sm">
                    {deleteModal.target.repNo}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 block text-[11px]">No. Akta</span>
                  <strong className="font-mono text-slate-800 dark:text-slate-200 font-bold text-sm">
                    {deleteModal.target.aktaNo}
                  </strong>
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 flex items-center justify-end gap-2.5 border-t border-slate-100 dark:border-slate-800">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setDeleteModal({ isOpen: false, target: null })}
              icon={<X className="w-3.5 h-3.5" />}
              disabled={deletingId !== null}
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="danger"
              size="sm"
              onClick={confirmDelete}
              isLoading={deletingId !== null}
              icon={<Trash2 className="w-3.5 h-3.5" />}
            >
              {deletingId !== null ? 'Menghapus...' : 'Hapus Akta Khusus'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};