import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import { fetchPaginatedDeeds, cancelAkta, correctAkta, deleteAkta } from '../../services/aktaService';
import { Akta, AktaClassificationMeta, BentukDokumen, ROLE_PERMISSIONS } from '../../types';
import { formatDateIndo } from '../../utils/dateFormatter';
import {
  DASHBOARD_GROUP_LABELS,
  ensureDictionarySynced,
  getActiveDictionarySync,
  saveCustomDictionaryRule,

  getEffectiveDashboardGroup,
  DICTIONARY_VERSION,
} from '../../services/dictionaryService';
import { DashboardGroup } from '../../types/deedCat';
import { classifyNotaryDeed, ClassificationResult } from '../../utils/classifier';
import { ShowNotification } from '../../components/ui/Notification';
import {
  Search,
  XCircle,
  Edit3,
  Eye,
  AlertTriangle,
  ShieldAlert,
  X,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  Tag
} from 'lucide-react';
import { formatParaPihakMultilist } from '../../utils/spellNumber';
import { DateRangeFilterInput } from '../../components/ui/DateRangeFilter';
import { extractFinanceFromParaPihak } from '../../utils/excelParser';
import { formatDeedTitleCase } from '../../utils/textFormatter';

export const RepertoriumPage: React.FC = () => {
  const { activeRole, currentUser } = useAuth();
  const permissions = ROLE_PERMISSIONS[activeRole];

  const [deeds, setDeeds] = useState<Akta[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Pagination State
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Global Page Feedback Notification (Toast / Alert)
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error' | 'warning';
    message: string;
  } | null>(null);

  // Auto-dismiss feedback after 6 seconds
  useEffect(() => {
    if (feedback) {
      const timer = setTimeout(() => {
        setFeedback(null);
      }, 6000);
      return () => clearTimeout(timer);
    }
  }, [feedback]);

  // Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'BATAL'>('ALL');
  const [groupFilter, setGroupFilter] = useState<DashboardGroup | 'OTHER' | 'ALL'>('ALL');
  const [subCategoryFilter, setSubCategoryFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Debounce search query to reduce database load
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [dictionary, setDictionary] = useState(() => getActiveDictionarySync());

  useEffect(() => {
    ensureDictionarySynced().then((merged) => {
      setDictionary(merged);
    });
  }, []);

  const availableSubCategories = React.useMemo(() => {
    if (groupFilter === 'OTHER') return [];
    return dictionary.filter(
      (c) => c.isActive && (groupFilter === 'ALL' || c.dashboardGroup === groupFilter)
    );
  }, [dictionary, groupFilter]);

  // Check whether current user is allowed to edit a specific deed row
  const getEditPermissionState = (akta: Akta): { allowed: boolean; reason: string } => {
    if (akta.status === 'BATAL') {
      return {
        allowed: false,
        reason: 'Akta yang sudah dibatalkan tidak dapat dikoreksi',
      };
    }

    if (permissions.canEditDeed === 'NONE') {
      return {
        allowed: false,
        reason: 'Peran Anda tidak memiliki hak akses untuk mengoreksi data akta',
      };
    }

    if (permissions.canEditDeed === 'OWN_ONLY') {
      const isOwnerById = Boolean(akta.created_by && currentUser.id && akta.created_by === currentUser.id);
      const isOwnerByName = Boolean(
        akta.created_by_name &&
        currentUser.name &&
        akta.created_by_name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()
      );

      if (!isOwnerById && !isOwnerByName) {
        return {
          allowed: false,
          reason: `Hanya dapat mengoreksi akta milik sendiri (dicatat oleh ${akta.created_by_name || 'pengguna lain'})`,
        };
      }
    }

    return { allowed: true, reason: 'Edit Data Akta (Koreksi)' };
  };

  // Modals - Cancel
  const [selectedAktaForCancel, setSelectedAktaForCancel] = useState<Akta | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);

  // Modals - Edit
  const [selectedAktaForEdit, setSelectedAktaForEdit] = useState<Akta | null>(null);
  const [editNamaAkta, setEditNamaAkta] = useState('');
  const [editJenisAkta, setEditJenisAkta] = useState('');
  const [editParaPihak, setEditParaPihak] = useState('');
  const [editSifatAkta, setEditSifatAkta] = useState('');
  const [editBentukDokumen, setEditBentukDokumen] = useState<BentukDokumen>('Minuta');
  const [isEditing, setIsEditing] = useState(false);

  // State klasifikasi otomatis & override kategori di modal edit
  const [editSelectedGroup, setEditSelectedGroup] = useState<DashboardGroup | 'OTHER'>('OTHER');
  const [editSelectedCategoryId, setEditSelectedCategoryId] = useState<string | null>(null);
  const [editClassification, setEditClassification] = useState<ClassificationResult | null>(null);
  const [isEditManualOverride, setIsEditManualOverride] = useState<boolean>(false);
  const [isEditCreatingNewSub, setIsEditCreatingNewSub] = useState<boolean>(false);
  const [editNewSubCategoryName, setEditNewSubCategoryName] = useState<string>('');
  const [editSaveAsAlias, setEditSaveAsAlias] = useState<boolean>(false);
  const [editAlasanKamus, setEditAlasanKamus] = useState<string>('');
  const canManageDictionary = permissions.canManageDictionary;

  const [isInitialEditLoad, setIsInitialEditLoad] = useState<boolean>(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Modals - Delete
  const [selectedAktaForDelete, setSelectedAktaForDelete] = useState<Akta | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);

  const [detailAkta, setDetailAkta] = useState<Akta | null>(null);

  const loadDeeds = async () => {
    setIsLoading(true);
    try {
      const result = await fetchPaginatedDeeds({
        page,
        pageSize,
        searchQuery: debouncedSearch,
        status: statusFilter,
        dashboardGroup: groupFilter !== 'ALL' ? groupFilter : undefined,
        jenisAkta: subCategoryFilter !== 'ALL' ? subCategoryFilter : undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        userRole: activeRole,
      });
      setDeeds(result.data);
      setTotalCount(result.totalCount);
      setTotalPages(result.totalPages);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadDeeds();
  }, [page, pageSize, debouncedSearch, statusFilter, groupFilter, subCategoryFilter, startDate, endDate, activeRole]);

  // Pagination page numbers generator with ellipsis
  const getPageNumbers = () => {
    const delta = 1;
    const range: (number | string)[] = [];
    const left = Math.max(2, page - delta);
    const right = Math.min(totalPages - 1, page + delta);

    range.push(1);
    if (left > 2) {
      range.push('...');
    }
    for (let i = left; i <= right; i++) {
      range.push(i);
    }
    if (right < totalPages - 1) {
      range.push('...');
    }
    if (totalPages > 1) {
      range.push(totalPages);
    }
    return range;
  };

  // Open modal helpers with pristine state
  const openCancelModal = (akta: Akta) => {
    setSelectedAktaForCancel(akta);
    setCancelReason('');
  };

  const openEditModal = (akta: Akta) => {
    const editState = getEditPermissionState(akta);
    if (!editState.allowed) {
      ShowNotification.error(editState.reason, 'Akses Koreksi Dibatasi');
      return;
    }

    setSelectedAktaForEdit(akta);
    setEditNamaAkta(akta.nama_akta);
    setEditJenisAkta(akta.jenis_akta);
    setEditParaPihak(akta.para_pihak);
    setEditSifatAkta(akta.sifat_akta || akta.nama_akta);
    setEditBentukDokumen(akta.bentuk_dokumen);
    // Sinkronkan group & categoryId awal berdasarkan jenis_akta yang tersimpan
    const activeDict = getActiveDictionarySync();
    const existingCat =
      (akta.classification?.category_id
        ? activeDict.find((c) => c.id === akta.classification?.category_id)
        : null) ??
      activeDict.find((c) => c.name.toLowerCase() === akta.jenis_akta.toLowerCase());

    const groupCode = getEffectiveDashboardGroup(akta);

    setEditSelectedGroup(existingCat ? existingCat.dashboardGroup : groupCode);
    setEditSelectedCategoryId(akta.classification?.category_id ?? existingCat?.id ?? null);
    setEditAlasanKamus('');
    setEditClassification(null);
    setIsEditManualOverride(false);
    setIsEditCreatingNewSub(false);
    setEditNewSubCategoryName('');
    setEditSaveAsAlias(false);
    setIsInitialEditLoad(true);
    setEditModalError(null);
  };

  // Klasifikasi otomatis saat editNamaAkta berubah (debounce 250ms)
  useEffect(() => {
    if (!selectedAktaForEdit) return;

    // Lewati eksekusi pertama saat modal baru dibuka agar kategori lama tidak tertimpa
    if (isInitialEditLoad) {
      setIsInitialEditLoad(false);
      return;
    }

    setEditModalError(null);

    const trimmed = editNamaAkta.trim();
    if (!trimmed) {
      setEditClassification(null);
      setEditSelectedGroup('OTHER');
      setEditSelectedCategoryId(null);
      setEditJenisAkta('Lainnya / Umum');
      setIsEditManualOverride(false);
      setIsEditCreatingNewSub(false);
      setEditNewSubCategoryName('');
      setEditSaveAsAlias(false);
      return;
    }

    const timer = setTimeout(() => {
      const result = classifyNotaryDeed(trimmed, getActiveDictionarySync());
      setEditClassification(result);
      setIsEditManualOverride(false);
      setIsEditCreatingNewSub(false);
      setEditSaveAsAlias(false);

      if (result.category) {
        setEditSelectedGroup(result.category.dashboardGroup);
        setEditSelectedCategoryId(result.category.id);
        setEditJenisAkta(result.category.name);
      } else {
        setEditSelectedGroup('OTHER');
        setEditSelectedCategoryId(null);
        setEditJenisAkta('Lainnya / Umum');
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [editNamaAkta]);

  const openDeleteModal = (akta: Akta) => {
    setSelectedAktaForDelete(akta);
    setDeleteReason('');
  };

  // Handle Cancel Deed (Notaris only - FR-10)
  const handleExecuteCancel = async () => {
    if (!selectedAktaForCancel) return;

    // Validasi input awal
    if (!cancelReason.trim()) {
      ShowNotification.error('Alasan pembatalan wajib diisi secara lengkap (FR-10).');
      return;
    }

    setIsCancelling(true);
    const res = await cancelAkta(selectedAktaForCancel.id, cancelReason, currentUser.name, activeRole);
    setIsCancelling(false);

    if (res.success) {
      const deed = selectedAktaForCancel;
      const successMessage = `Status Akta No. ${deed.nomor_akta} (R-${deed.nomor_repertorium}) "${deed.nama_akta}" berhasil diubah menjadi BATAL.`;

      ShowNotification.success(successMessage, 'Pembatalan Berhasil');

      // Langsung tutup modal dan muat ulang data
      setSelectedAktaForCancel(null);
      setCancelReason('');
      loadDeeds();
    } else {
      ShowNotification.error(res.error || 'Gagal membatalkan akta.', 'Gagal Membatalkan');
    }
  };

  // Handle Edit / Koreksi Data Akta
  const handleExecuteEdit = async () => {
    if (!selectedAktaForEdit) return;

    // Validasi input awal
    const sanitizedNamaAkta = formatDeedTitleCase(editNamaAkta);
    if (!sanitizedNamaAkta) {
      ShowNotification.error('Nama / Judul Akta tidak boleh kosong.');
      return;
    }

    if (isEditCreatingNewSub && !editNewSubCategoryName.trim()) {
      ShowNotification.error('Nama sub-kategori baru wajib diisi.');
      return;
    }

    setEditModalError(null);

    // Evaluasi klasifikasi secara sinkron untuk mencegah bypass debounce saat tombol simpan cepat diklik
    const latestResult = classifyNotaryDeed(editNamaAkta.trim(), getActiveDictionarySync());
    const isUnoverriddenOutOfScope =
      latestResult.status === 'OUT_OF_SCOPE' &&
      (editSelectedGroup === 'OTHER' ||
        editJenisAkta === 'Di Luar Kewenangan (Akta PPAT)' ||
        editJenisAkta === 'Layanan Non-Akta');

    // Blokir pembaruan jika judul berubah menjadi akta PPAT / Non-Akta tanpa override kategori Notaris
    if (isUnoverriddenOutOfScope) {
      const msg =
        latestResult.outOfScopeReason === 'PPAT'
          ? 'Akta PPAT tidak dapat dicatat ke dalam Buku Repertorium Notaris. Pilih kategori Notaris secara manual jika objeknya bukan hak atas tanah.'
          : 'Layanan Non-Akta (Legalisasi/Waarmerking/Covernote) dicatat di buku register khusus, bukan Repertorium Notaris.';
      setEditModalError(msg);
      ShowNotification.error(msg, 'Di Luar Kewenangan Notaris');
      return;
    }

    let resolvedJenisAkta = editJenisAkta;
    let resolvedGroup = editSelectedGroup;
    let resolvedTargetId = editSelectedCategoryId;
    let createdCustomCategoryId: string | null = null;

    if (isEditCreatingNewSub && editNewSubCategoryName.trim()) {
      resolvedJenisAkta = editNewSubCategoryName.trim();
    } else if (editSelectedGroup === 'OTHER' && latestResult.status === 'AUTO' && latestResult.category) {
      // Pengaman sinkron jika tombol simpan diklik sebelum debounce klasifikasi selesai
      resolvedJenisAkta = latestResult.category.name;
      resolvedGroup = latestResult.category.dashboardGroup;
      resolvedTargetId = latestResult.category.id;
    }

    setIsEditing(true);

    if (canManageDictionary && resolvedGroup !== 'OTHER' && (isEditCreatingNewSub || editSaveAsAlias)) {
      const dictRes = await saveCustomDictionaryRule({
        tipe_aturan: isEditCreatingNewSub ? 'SUB_KATEGORI_BARU' : 'ALIAS',
        dashboard_group: resolvedGroup,
        target_category_id: isEditCreatingNewSub ? null : resolvedTargetId,
        nama_sub_kategori: resolvedJenisAkta,
        frasa_kunci: [editNamaAkta.trim()],
        actor_name: currentUser.name,
        alasan_perubahan:
          editAlasanKamus.trim() ||
          (isEditCreatingNewSub
            ? `Penambahan sub-kategori baru saat koreksi akta "${editNamaAkta.trim()}"`
            : `Penambahan alias untuk kategori ${resolvedJenisAkta}`),
        contoh_judul_akta: editNamaAkta.trim(),
      });

      if (!dictRes.success) {
        setIsEditing(false);
        const msg = dictRes.error || 'Aturan kamus ditolak.';
        setEditModalError(msg);
        ShowNotification.error(msg, 'Gagal Menyimpan Kamus');
        return;
      }

      const updatedDict = getActiveDictionarySync();
      setDictionary(updatedDict);

      if (isEditCreatingNewSub) {
        const createdCat = updatedDict.find(
          (c) => c.id.startsWith('CUSTOM-') && c.name === resolvedJenisAkta
        );
        createdCustomCategoryId = createdCat?.id ?? null;
      }
    }

    const isCategoryChanged =
      isEditManualOverride ||
      resolvedJenisAkta !== selectedAktaForEdit.jenis_akta ||
      editNamaAkta.trim() !== selectedAktaForEdit.nama_akta;

    const finalCategoryId = isEditCreatingNewSub ? createdCustomCategoryId : resolvedTargetId;

    const classificationMeta: AktaClassificationMeta | undefined = isCategoryChanged
      ? {
        category_id: finalCategoryId,
        dashboard_group: resolvedGroup,
        jenis_akta_snapshot: resolvedJenisAkta,
        status: isEditManualOverride ? 'MANUAL_OVERRIDE' : latestResult.status,
        match_method: isEditManualOverride ? 'MANUAL' : latestResult.matchMethod,
        confidence: isEditManualOverride ? 100 : latestResult.confidence,
        dictionary_version: DICTIONARY_VERSION,
        is_manual_override: isEditManualOverride,
        alasan_koreksi: isEditManualOverride
          ? editAlasanKamus.trim() || 'Koreksi kategori manual pada buku repertorium'
          : null,
      }
      : undefined;

    const res = await correctAkta(
      selectedAktaForEdit.id,
      {
        nama_akta: editNamaAkta.trim(),
        jenis_akta: resolvedJenisAkta,
        para_pihak: editParaPihak.trim(),
        sifat_akta: editSifatAkta.trim() || editNamaAkta.trim(),
        bentuk_dokumen: editBentukDokumen,
        classification: classificationMeta,
        alasan_koreksi: classificationMeta?.alasan_koreksi ?? undefined,
      },
      currentUser.name,
      activeRole
    );
    setIsEditing(false);

    if (res.success) {
      const deedName = editNamaAkta.trim();
      const repNum = selectedAktaForEdit.nomor_repertorium;
      const aktaNum = selectedAktaForEdit.nomor_akta;
      const successMessage = `Berhasil memperbarui data Akta No. ${aktaNum} (R-${repNum}) "${deedName}".`;

      ShowNotification.success(successMessage, 'Perubahan Tersimpan');

      // Langsung tutup modal dan muat ulang data
      setSelectedAktaForEdit(null);
      loadDeeds();
    } else {
      ShowNotification.error(res.error || 'Gagal menyimpan perubahan data akta.', 'Gagal Menyimpan');
    }
  };

  // Handle Hapus Akta (Admin & Notaris)
  const handleExecuteDelete = async () => {
    if (!selectedAktaForDelete) return;

    // Validasi input awal
    if (!deleteReason.trim()) {
      ShowNotification.error('Alasan penghapusan wajib diisi untuk keperluan Audit Trail.');
      return;
    }

    setIsDeleting(true);

    const res = await deleteAkta(
      selectedAktaForDelete.id,
      activeRole,
      deleteReason.trim()
    );
    setIsDeleting(false);

    if (res.success) {
      const deedName = selectedAktaForDelete.nama_akta;
      const repNum = selectedAktaForDelete.nomor_repertorium;
      const aktaNum = selectedAktaForDelete.nomor_akta;
      const successMessage = res.message || `Akta No. ${aktaNum} (R-${repNum}) "${deedName}" berhasil dihapus dari Buku Repertorium.`;

      ShowNotification.success(successMessage, 'Penghapusan Berhasil');

      // Langsung tutup modal dan muat ulang data
      setSelectedAktaForDelete(null);
      setDeleteReason('');

      if (deeds.length === 1 && page > 1) {
        setPage(p => p - 1);
      } else {
        loadDeeds();
      }
    } else {
      ShowNotification.error(res.error || 'Gagal menghapus akta.', 'Gagal Menghapus');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
            Buku Notaris
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Daftar register terpadu berurutan ketat tanpa celah (gapless). Menampilkan Nomor Akta bulanan dan Nomor Urut kumulatif.
          </p>
        </div>

        {activeRole === 'ADMIN' && (
          <div className="px-3.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-1.5 shadow-2xs">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Kerahasiaan Jabatan (BR-16): Data Para Pihak disamarkan untuk Administrator.</span>
          </div>
        )}
      </div>

      {/* Global Feedback Notification (Toast / Alert Banner) */}
      {feedback && (
        <div className="transition-all animate-in fade-in slide-in-from-top-2 duration-300">
          <AlertBanner
            type={feedback.type}
            message={feedback.message}
            onClose={() => setFeedback(null)}
          />
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
          {/* Search Input */}
          <div className="lg:col-span-4">
            <Input
              placeholder="Cari nomor akta, repertorium, judul, atau para pihak..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-4 h-4" />}
              rightElement={
                searchQuery ? (
                  <button onClick={() => setSearchQuery('')} className="p-1 text-slate-400 hover:text-slate-600">
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : undefined
              }
            />
          </div>

          {/* Dropdown 1: Kelompok Makro */}
          <div className="lg:col-span-3">
            <Select
              className="text-xs"
              value={groupFilter}
              onChange={(e) => {
                const nextGroup = e.target.value as DashboardGroup | 'OTHER' | 'ALL';
                setGroupFilter(nextGroup);
                setSubCategoryFilter(nextGroup === 'OTHER' ? 'Lainnya / Umum' : 'ALL');
                setPage(1);
              }}
              options={[
                { value: 'ALL', label: 'Semua Kelompok Kategori' },
                ...(Object.entries(DASHBOARD_GROUP_LABELS) as [DashboardGroup, string][]).map(
                  ([code, label]) => ({
                    value: code,
                    label,
                  })
                ),
                { value: 'OTHER', label: 'Lainnya / Umum' },
              ]}
            />
          </div>

          {/* Dropdown 2: Sub-Kategori Spesifik */}
          <div className="lg:col-span-3">
            <Select
              className="text-xs"
              value={subCategoryFilter}
              disabled={groupFilter === 'OTHER'}
              onChange={(e) => {
                setSubCategoryFilter(e.target.value);
                setPage(1);
              }}
              options={
                groupFilter === 'OTHER'
                  ? [{ value: 'Lainnya / Umum', label: 'Lainnya / Umum' }]
                  : [
                    {
                      value: 'ALL',
                      label:
                        groupFilter === 'ALL'
                          ? 'Semua Jenis Akta'
                          : `Semua di ${DASHBOARD_GROUP_LABELS[groupFilter]}`,
                    },
                    ...availableSubCategories.map((c) => ({
                      value: c.name,
                      label: c.name,
                    })),
                  ]
              }
            />
          </div>

          {/* Status Filter */}
          <div className="lg:col-span-2">
            <Select
              className="text-xs"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'ALL' | 'AKTIF' | 'BATAL');
                setPage(1);
              }}
              options={[
                { value: 'ALL', label: 'Semua Status' },
                { value: 'AKTIF', label: 'Akta Aktif' },
                { value: 'BATAL', label: 'Akta Batal' },
              ]}
            />
          </div>
        </div>

        {/* Date range filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
          {/* Date Range Filter: Rentang Tanggal */}
          <div className="w-72">
            <DateRangeFilterInput
              startDate={startDate}
              endDate={endDate}
              placeholder="Pilih Rentang Tanggal Filter"
              onChange={({ startDate: newStart, endDate: newEnd }) => {
                setStartDate(newStart);
                setEndDate(newEnd);
                setPage(1);
              }}
            />
          </div>
          {(searchQuery ||
            statusFilter !== 'ALL' ||
            groupFilter !== 'ALL' ||
            subCategoryFilter !== 'ALL' ||
            startDate ||
            endDate) && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setDebouncedSearch('');
                  setStatusFilter('ALL');
                  setGroupFilter('ALL');
                  setSubCategoryFilter('ALL');
                  setStartDate('');
                  setEndDate('');
                  setPage(1);
                }}
                className="text-xs text-rose-600 hover:text-rose-700 font-medium ml-auto cursor-pointer"
              >
                Reset Seluruh Filter
              </button>
            )}
        </div>
      </div>

      {/* Repertorium Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        {isLoading && deeds.length > 0 && (
          <div className="h-0.5 w-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-sky-600 animate-pulse w-full"></div>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-3 px-4 min-w-20 text-center">No. Akta</th>
                <th className="py-3 px-4 w-36 text-center">Tanggal dan Waktu</th>
                <th className="py-3 px-4 text-center min-w-[240px]">Judul Akta</th>
                <th className="py-3 px-4 min-w-[240px]">Para Pihak</th>
                {/* <th className="py-3 px-4 w-24 text-center">Bentuk</th> */}
                <th className="py-3 px-4 w-24 text-center">Status</th>
                <th className="py-3 px-4 w-32 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {deeds.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-14 text-center text-slate-400">
                    {isLoading ? (
                      <div className="flex flex-col items-center justify-center gap-2">
                        <Loader2 className="w-5 h-5 animate-spin text-sky-600 dark:text-sky-400" />
                        <span>Memuat data buku repertorium...</span>
                      </div>
                    ) : (
                      <span>Tidak ada akta yang sesuai dengan kriteria pencarian.</span>
                    )}
                  </td>
                </tr>
              ) : (
                deeds.map((akta) => {
                  const isBatal = akta.status === 'BATAL';
                  return (
                    <tr
                      key={akta.id}
                      className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors ${isBatal ? 'bg-rose-50/20 dark:bg-rose-950/15 text-slate-500' : ''
                        }`}
                    >
                      {/* Kolom 1: Gabungan No. Akta dan No. Urut (Repertorium) */}
                      <td className="py-3.5 px-4 tabular-nums text-center">
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm text-center">
                          {akta.nomor_akta}
                        </div>
                        <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center justify-center gap-1 font-medium">
                          <span className="font-semibold">R-{akta.nomor_repertorium}</span>
                        </div>
                      </td>

                      {/* Kolom 2: Tanggal dan Waktu */}
                      <td className="py-3.5 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">
                          {formatDateIndo(akta.tanggal_akta)}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {akta.jam_akta} WIB
                        </div>
                      </td>

                      {/* Kolom 3: Judul Akta */}
                      <td className="py-3.5 px-2 text-center">
                        <div className="flex flex-col items-center justify-center gap-0.5">
                          {/* Baris 1: Nama / Judul Akta */}
                          <div className={`font-semibold ${isBatal ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                            {akta.nama_akta}
                          </div>

                          {/* Baris 2: Finance Label (Khusus jika ada) */}
                          {(() => {
                            const financeLabel = extractFinanceFromParaPihak(akta.para_pihak);
                            if (!financeLabel) return null;
                            return (
                              <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                                {financeLabel}
                              </span>
                            );
                          })()}

                          {/* Baris 3: Jenis Akta */}
                          {(() => {
                            const groupCode = getEffectiveDashboardGroup(akta);
                            const groupLabel =
                              groupCode !== 'OTHER' ? DASHBOARD_GROUP_LABELS[groupCode] : null;
                            const isLegacyGroupOnly =
                              groupLabel && groupLabel.toLowerCase() === akta.jenis_akta.toLowerCase();

                            return (
                              <div className="flex flex-col items-center justify-center gap-1 mt-0.5">
                                {groupLabel && !isLegacyGroupOnly && (
                                  <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                                    {groupLabel}
                                  </span>
                                )}
                                <span className="text-[9px] font-medium px-1.5 py-0.5 rounded bg-sky-100 dark:bg-sky-900/40 text-sky-700 dark:text-sky-300">
                                  {akta.jenis_akta}
                                </span>
                              </div>
                            );
                          })()}
                        </div>
                      </td>

                      {/* Kolom 4: Para Pihak */}
                      <td className="py-3.5 px-4 max-w-xs text-slate-600 dark:text-slate-300 whitespace-pre-line text-[11px] leading-relaxed text-left">
                        {/* <div className="line-clamp-2 hover:line-clamp-none transition-all"> */}
                        {formatParaPihakMultilist(akta.para_pihak)}
                        {/* </div> */}
                      </td>

                      {/* Kolom 5: Bentuk */}
                      {/* <td className="py-3.5 px-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60">
                          {akta.bentuk_dokumen}
                        </span>
                      </td> */}

                      {/* Kolom 6: Status */}
                      <td className="py-3.5 px-4 text-center">
                        {isBatal ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900">
                            BATAL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900">
                            AKTIF
                          </span>
                        )}
                      </td>

                      {/* Kolom 7: Aksi */}
                      <td className="py-3.5 px-4 text-right">
                        <div className="flex items-center justify-center gap-1">
                          {/* Lihat Detail Lengkap */}
                          <button
                            onClick={() => setDetailAkta(akta)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Lihat Detail Lengkap"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit Data Akta (Koreksi) */}
                          {permissions.canEditDeed !== 'NONE' && (() => {
                            const editState = getEditPermissionState(akta);
                            return (
                              <button
                                onClick={() => openEditModal(akta)}
                                disabled={!editState.allowed}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-400"
                                title={editState.reason}
                              >
                                <Edit3 className="w-4 h-4" />
                              </button>
                            );
                          })()}

                          {/* Cancel Akta (NOTARIS & ADMIN) */}
                          {!isBatal && permissions.canCancelAkta && (
                            <button
                              onClick={() => openCancelModal(akta)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                              title="Batalkan Akta (Wajib Alasan Pembatalan)"
                            >
                              <XCircle className="w-4 h-4" />
                            </button>
                          )}

                          {/* Hapus Akta (Admin & Notaris) */}
                          {(activeRole === 'NOTARIS') && (
                            <button
                              onClick={() => openDeleteModal(akta)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Hapus Akta dari Buku Repertorium"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination Controls Bar */}
        <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          {/* Left: Record Range Summary & Per Page Selector */}
          <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
            <span>
              {totalCount === 0 ? (
                'Tidak ada akta ditemukan'
              ) : (
                <>
                  Menampilkan{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {(page - 1) * pageSize + 1}
                  </strong>{' '}
                  -{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {Math.min(page * pageSize, totalCount)}
                  </strong>{' '}
                  dari{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {totalCount}
                  </strong>{' '}
                  akta
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5 pl-2 sm:border-l sm:border-slate-200 dark:sm:border-slate-800">
              <span className="text-slate-500">Per halaman:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={20}>20</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          {/* Right: Page Navigation Buttons */}
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              {/* First Page */}
              <button
                onClick={() => setPage(1)}
                disabled={page === 1 || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Pertama"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>

              {/* Prev Page */}
              <button
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page === 1 || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page Numbers */}
              <div className="flex items-center gap-1 mx-1">
                {getPageNumbers().map((pNum, idx) => {
                  if (pNum === '...') {
                    return (
                      <span key={`dots-${idx}`} className="px-1.5 text-slate-400 dark:text-slate-500 font-mono">
                        ...
                      </span>
                    );
                  }
                  const isCurrent = pNum === page;
                  return (
                    <button
                      key={`page-${pNum}`}
                      onClick={() => setPage(Number(pNum))}
                      disabled={isLoading}
                      className={`min-w-7 h-7 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${isCurrent
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                    >
                      {pNum}
                    </button>
                  );
                })}
              </div>

              {/* Next Page */}
              <button
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page === totalPages || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Selanjutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Last Page */}
              <button
                onClick={() => setPage(totalPages)}
                disabled={page === totalPages || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Terakhir"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Modal Pembatalan Akta (FR-10, Notaris / Admin) */}
      {
        selectedAktaForCancel && (
          <Modal
            isOpen={Boolean(selectedAktaForCancel)}
            onClose={() => {
              setSelectedAktaForCancel(null);
              setCancelReason('');
            }}
            title="Pembatalan Akta"
            description={`Anda akan menandai status Akta No. ${selectedAktaForCancel.nomor_akta} / R-${selectedAktaForCancel.nomor_repertorium} sebagai BATAL.`}
            maxWidth="md"
          >
            <div className="space-y-4">
              <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-950 dark:text-amber-200">
                <p className="font-bold mb-1">Ketentuan Hukum & Aturan Bisnis BR-11:</p>
                <p className="leading-relaxed">
                  Nomor Akta dan Nomor Repertorium tetap melekat pada e-ledger agar urutan tidak terputus (gapless).
                  Alasan pembatalan wajib dicatat pada log audit imutabel.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Alasan Pembatalan <span className="text-rose-500">*</span>
                </label>
                <textarea
                  rows={3}
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  placeholder="Contoh: Para penghadap membatalkan kesepakatan sebelum pembacaan minuta akta selesai..."
                  className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                  required
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedAktaForCancel(null);
                    setCancelReason('');
                  }}
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={handleExecuteCancel}
                  isLoading={isCancelling}
                >
                  Batalkan Akta
                </Button>
              </div>
            </div>
          </Modal>
        )
      }

      {/* Modal Edit / Koreksi Data Akta */}
      {
        selectedAktaForEdit && (
          <Modal
            isOpen={Boolean(selectedAktaForEdit)}
            onClose={() => {
              setSelectedAktaForEdit(null);
            }}
            title={`Edit & Koreksi Data Akta: No. ${selectedAktaForEdit.nomor_akta} / R-${selectedAktaForEdit.nomor_repertorium}`}
            description="Sesuai BR-15: Nomor Akta, Nomor Repertorium, Tanggal, dan Jam Akta merupakan kunci register yang terkunci."
            maxWidth="lg"
          >
            {editModalError && (
              <AlertBanner
                type="error"
                title="Perubahan Ditolak"
                message={editModalError}
                onClose={() => setEditModalError(null)}
              />
            )}
            <div className="space-y-4">
              <div className="p-3 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs grid grid-cols-2 gap-2">
                <div>
                  <span className="text-slate-500">Nomor Repertorium:</span>
                  <p className="font-mono font-bold text-emerald-600">R-{selectedAktaForEdit.nomor_repertorium}</p>
                </div>
                <div>
                  <span className="text-slate-500">Waktu Akta (Terkunci):</span>
                  <p className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {formatDateIndo(selectedAktaForEdit.tanggal_akta)}, {selectedAktaForEdit.jam_akta} WIB
                  </p>
                </div>
              </div>

              <div>
                <Input
                  label="Nama / Judul Akta"
                  value={editNamaAkta}
                  onChange={(e) => setEditNamaAkta(e.target.value)}
                  onBlur={() => setEditNamaAkta((prev) => formatDeedTitleCase(prev))}
                  placeholder="Contoh: Perjanjian Sewa Menyewa, Kuasa Menjual..."
                  helperText="Kategori otomatis terklasifikasi saat judul akta diubah"
                  required
                />

                {/* Panel Klasifikasi Otomatis & Koreksi Manual (Identik dengan PencatatanAktaPage) */}
                {editNamaAkta.trim() && (() => {
                  const subCategoriesInGroup =
                    editSelectedGroup !== 'OTHER'
                      ? getActiveDictionarySync().filter(
                        (cat) => cat.isActive && cat.dashboardGroup === editSelectedGroup
                      )
                      : [];

                  const isEditOutOfScope =
                    !isEditManualOverride && editClassification?.status === 'OUT_OF_SCOPE';

                  const showInteractiveSelector =
                    !isEditOutOfScope &&
                    (isEditManualOverride ||
                      (editClassification !== null && editClassification.status !== 'AUTO'));

                  // Gabungkan kandidat utama + alternatives sebagai chip pilihan cepat saat REVIEW
                  const quickReviewCandidates =
                    editClassification?.status === 'REVIEW' && editClassification.category
                      ? [
                        {
                          category: editClassification.category,
                          score: editClassification.score,
                          confidence: editClassification.confidence,
                          isTop: true,
                        },
                        ...editClassification.alternatives.map((alt) => ({
                          ...alt,
                          isTop: false,
                        })),
                      ]
                      : [];

                  return (
                    <div
                      className={`mt-2 p-3 rounded-xl border space-y-2.5 text-[11px] ${isEditOutOfScope
                        ? 'bg-[oklch(0.97_0.02_25)] dark:bg-[oklch(0.22_0.04_25)] border-[oklch(0.86_0.07_25)] dark:border-[oklch(0.38_0.09_25)]'
                        : 'bg-slate-50/90 dark:bg-slate-950/60 border-slate-200/80 dark:border-slate-800'
                        }`}
                    >
                      {/* Header Status Klasifikasi */}
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-slate-600 dark:text-slate-300">
                        <div className="flex flex-col gap-1.5">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Tag
                              className={`w-3.5 h-3.5 shrink-0 ${isEditOutOfScope
                                ? 'text-[oklch(0.55_0.18_25)] dark:text-[oklch(0.72_0.15_25)]'
                                : 'text-sky-500'
                                }`}
                            />
                            <span className="font-medium whitespace-nowrap">Kategori Akta:</span>

                            {editClassification?.status === 'REVIEW' && (
                              <span className="px-1.5 py-0.5 rounded bg-[oklch(0.95_0.05_85)] dark:bg-[oklch(0.28_0.06_85)] text-[oklch(0.45_0.12_75)] dark:text-[oklch(0.82_0.11_85)] border border-[oklch(0.85_0.08_85)] dark:border-[oklch(0.40_0.08_85)] font-mono text-[10px]">
                                Perlu Tinjauan • Skor Margin {editClassification.confidence}%
                              </span>
                            )}

                            {editClassification?.status === 'UNKNOWN' && (
                              <span className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono text-[10px]">
                                Belum Dikenali
                              </span>
                            )}
                          </div>

                          {!isEditOutOfScope && !showInteractiveSelector && (
                            <div className="flex items-center gap-1.5 flex-wrap pl-5 mb-0.5">
                              {editSelectedGroup !== 'OTHER' && (
                                <>
                                  <span className="px-2 py-0.5 rounded bg-slate-200/70 dark:bg-slate-800 text-slate-700 dark:text-slate-300 font-medium">
                                    {DASHBOARD_GROUP_LABELS[editSelectedGroup]}
                                  </span>
                                  <span className="text-slate-400">/</span>
                                </>
                              )}
                              <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                                {editJenisAkta}
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="pl-5 sm:pl-0 pr-1 shrink-0 text-right">
                          {!isEditOutOfScope && !showInteractiveSelector && (
                            <button
                              type="button"
                              onClick={() => setIsEditManualOverride(true)}
                              className="text-[10px] sm:text-[11px] font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                            >
                              Ubah Kategori
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Banner Peringatan OUT_OF_SCOPE (PPAT vs NON_AKTA) */}
                      {isEditOutOfScope && (
                        <div className="pl-5 space-y-2">
                          <p className="text-[11px] leading-relaxed text-[oklch(0.40_0.12_25)] dark:text-[oklch(0.84_0.08_25)]">
                            {editClassification?.outOfScopeReason === 'PPAT' ? (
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
                              setIsEditManualOverride(true);
                              setEditSelectedGroup('CORP');
                              const firstCat = getActiveDictionarySync().find(
                                (c) => c.isActive && c.dashboardGroup === 'CORP'
                              );
                              if (firstCat) {
                                setEditSelectedCategoryId(firstCat.id);
                                setEditJenisAkta(firstCat.name);
                              }
                            }}
                            className="text-[10px] font-semibold px-2.5 py-1 rounded-lg border border-[oklch(0.75_0.10_25)] dark:border-[oklch(0.45_0.10_25)] bg-white/80 dark:bg-slate-900 text-[oklch(0.42_0.14_25)] dark:text-[oklch(0.85_0.08_25)] hover:bg-white dark:hover:bg-slate-800 transition-colors cursor-pointer"
                          >
                            Tetap Pilih Kategori Notaris Secara Manual
                          </button>
                        </div>
                      )}

                      {/* Chip Pilihan Cepat Kandidat Teratas saat REVIEW */}
                      {showInteractiveSelector && quickReviewCandidates.length > 0 && (
                        <div className="space-y-1.5 pt-0.5">
                          <span className="text-[10px] font-medium text-slate-500 dark:text-slate-400 block">
                            Kandidat Terdekat (klik untuk memilih cepat):
                          </span>
                          <div className="flex flex-wrap gap-1.5">
                            {quickReviewCandidates.map((cand) => {
                              const isSelected =
                                !isEditCreatingNewSub && editSelectedCategoryId === cand.category.id;
                              return (
                                <button
                                  key={cand.category.id}
                                  type="button"
                                  onClick={() => {
                                    setIsEditManualOverride(true);
                                    setIsEditCreatingNewSub(false);
                                    setEditSelectedGroup(cand.category.dashboardGroup);
                                    setEditSelectedCategoryId(cand.category.id);
                                    setEditJenisAkta(cand.category.name);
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
                            {/* Dropdown 1: Kelompok Makro */}
                            <select
                              value={editSelectedGroup}
                              onChange={(e) => {
                                const nextGroup = e.target.value as DashboardGroup | 'OTHER';
                                setEditSelectedGroup(nextGroup);
                                setIsEditManualOverride(true);
                                setIsEditCreatingNewSub(false);

                                if (nextGroup === 'OTHER') {
                                  setEditSelectedCategoryId(null);
                                  setEditJenisAkta('Lainnya / Umum');
                                } else {
                                  const firstMatch = getActiveDictionarySync().find(
                                    (c) => c.isActive && c.dashboardGroup === nextGroup
                                  );
                                  if (firstMatch) {
                                    setEditSelectedCategoryId(firstMatch.id);
                                    setEditJenisAkta(firstMatch.name);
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

                            {/* Dropdown 2: Sub-Kategori Spesifik */}
                            {editSelectedGroup !== 'OTHER' && (
                              <select
                                value={isEditCreatingNewSub ? '__NEW__' : editSelectedCategoryId ?? ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setIsEditManualOverride(true);

                                  if (val === '__NEW__') {
                                    setIsEditCreatingNewSub(true);
                                    setEditSelectedCategoryId(null);
                                    setEditNewSubCategoryName(
                                      editNamaAkta.trim().replace(/^akta\s+/i, '')
                                    );
                                    setEditSaveAsAlias(true);
                                  } else {
                                    setIsEditCreatingNewSub(false);
                                    const chosen = subCategoriesInGroup.find((c) => c.id === val);
                                    if (chosen) {
                                      setEditSelectedCategoryId(chosen.id);
                                      setEditJenisAkta(chosen.name);
                                    }
                                  }
                                }}
                                className={`w-full font-semibold px-2.5 py-1.5 rounded-lg border text-[11px] focus:outline-none ${editClassification?.status === 'REVIEW'
                                  ? 'text-amber-900 dark:text-amber-200 bg-amber-50/70 dark:bg-amber-950/50 border-amber-300 dark:border-amber-800'
                                  : 'text-slate-800 dark:text-slate-200 bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-700'
                                  }`}
                              >
                                {subCategoriesInGroup.map((cat) => (
                                  <option key={cat.id} value={cat.id}>
                                    {cat.name}
                                  </option>
                                ))}
                                {canManageDictionary && (
                                  <option value="__NEW__">+ Buat Sub-Kategori Baru...</option>
                                )}
                              </select>
                            )}
                          </div>

                          {/* Input nama sub-kategori baru jika memilih opsi __NEW__ */}
                          {editSelectedGroup !== 'OTHER' && isEditCreatingNewSub && (
                            <input
                              type="text"
                              value={editNewSubCategoryName}
                              onChange={(e) => setEditNewSubCategoryName(e.target.value)}
                              onBlur={() => setEditNewSubCategoryName((prev) => formatDeedTitleCase(prev))}
                              placeholder="Masukkan nama sub-kategori baru..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-sky-300 dark:border-sky-800 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] focus:outline-none"
                            />
                          )}

                          {/* Opsi simpan ke kamus khusus NOTARIS / ADMIN */}
                          {canManageDictionary &&
                            editSelectedGroup !== 'OTHER' &&
                            !isEditCreatingNewSub &&
                            editSelectedCategoryId && (
                              <label className="flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer select-none pt-0.5">
                                <input
                                  type="checkbox"
                                  checked={editSaveAsAlias}
                                  onChange={(e) => setEditSaveAsAlias(e.target.checked)}
                                  className="rounded border-slate-300 text-sky-600 focus:ring-sky-500"
                                />
                                <span>
                                  Simpan judul akta ini sebagai alias otomatis untuk{' '}
                                  <strong className="text-slate-800 dark:text-slate-200">{editJenisAkta}</strong>
                                </span>
                              </label>
                            )}

                          {/* Input alasan perubahan kamus / koreksi kategori */}
                          {canManageDictionary && editSelectedGroup !== 'OTHER' && (isEditCreatingNewSub || editSaveAsAlias) && (
                            <input
                              type="text"
                              value={editAlasanKamus}
                              onChange={(e) => setEditAlasanKamus(e.target.value)}
                              placeholder="Alasan penambahan aturan kamus (untuk riwayat audit)..."
                              className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 text-[11px] focus:outline-none focus:border-sky-500"
                            />
                          )}
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Select
                  label="Bentuk Dokumen"
                  value={editBentukDokumen}
                  onChange={(e) => setEditBentukDokumen(e.target.value as BentukDokumen)}
                  options={[
                    { value: 'Minuta', label: 'Minuta' },
                    { value: 'Grosse', label: 'Grosse' },
                    { value: 'Salinan', label: 'Salinan' }
                  ]}
                  className="text-xs"
                />
                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-slate-600">Status Akta</label>
                  <div>
                    <span
                      className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${selectedAktaForEdit?.status === 'BATAL'
                        ? 'bg-rose-100 text-rose-800'
                        : 'bg-emerald-100 text-emerald-800'
                        }`}
                    >
                      {selectedAktaForEdit?.status || 'AKTIF'}
                    </span>
                  </div>
                </div>
              </div>

              <Input
                label="Sifat / Ringkasan Akta"
                value={editSifatAkta}
                onChange={(e) => setEditSifatAkta(e.target.value)}
                placeholder="Sifat atau ringkasan isi akta"
              />

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Para Pihak (Dapat Berupa Multi-baris / Q.Q.)
                </label>
                <textarea
                  rows={3}
                  value={editParaPihak}
                  onChange={(e) => setEditParaPihak(e.target.value)}
                  placeholder="Contoh: 1. Tuan Budi Santoso (Pihak Pertama)&#10;2. Nyonya Siti Aminah (Pihak Kedua)"
                  className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-sky-500/20 focus:border-sky-500 focus:outline-none font-mono disabled:opacity-60 disabled:cursor-not-allowed"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedAktaForEdit(null);
                  }}
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  variant="gradient"
                  onClick={handleExecuteEdit}
                  isLoading={isEditing}
                >
                  Simpan Perubahan
                </Button>
              </div>
            </div>
          </Modal>
        )
      }

      {/* Modal Hapus Akta (Admin & Notaris) */}
      {
        selectedAktaForDelete && (
          <Modal
            isOpen={Boolean(selectedAktaForDelete)}
            onClose={() => {
              setSelectedAktaForDelete(null);
              setDeleteReason('');
            }}
            title={`Hapus Akta: No. ${selectedAktaForDelete.nomor_akta} / R-${selectedAktaForDelete.nomor_repertorium}`}
            description="Konfirmasi penghapusan data akta dari Buku Daftar Akta (Repertorium)."
            maxWidth="md"
          >
            <div className="space-y-4">
              <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl text-xs text-rose-950 dark:text-rose-200 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Peringatan Penghapusan Akta:</p>
                  <p className="leading-relaxed text-[11px] text-rose-900/90 dark:text-rose-300/90">
                    Penghapusan akan menghapus data akta ini dari Buku Repertorium dan menyelaraskan basis data.
                    Seluruh riwayat aksi ini akan dicatat secara permanen pada <strong>Log Audit Imutabel</strong>.
                  </p>
                </div>
              </div>

              <div className="p-3.5 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200 dark:border-slate-800 text-xs space-y-2">
                <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                  <span>Identitas Akta:</span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                    R-{selectedAktaForDelete.nomor_repertorium} · No. {selectedAktaForDelete.nomor_akta}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                  <span>Nama Akta:</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100 max-w-[220px] truncate text-right">
                    {selectedAktaForDelete.nama_akta}
                  </span>
                </div>
                <div className="flex justify-between items-center text-slate-600 dark:text-slate-400">
                  <span>Waktu Akta:</span>
                  <span className="font-mono">
                    {formatDateIndo(selectedAktaForDelete.tanggal_akta)}, {selectedAktaForDelete.jam_akta} WIB
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Alasan Penghapusan <span className="text-rose-500">* (Wajib)</span>
                </label>
                <textarea
                  rows={3}
                  value={deleteReason}
                  onChange={(e) => setDeleteReason(e.target.value)}
                  placeholder="Contoh: Kesalahan input entri oleh staf, pembatalan berkas permohonan sebelum legalisasi..."
                  maxLength={1000}
                  className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                />
                <p className="mt-1 text-[10px] text-slate-500 text-right">
                  {deleteReason.length}/1000 karakter
                </p>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setSelectedAktaForDelete(null);
                    setDeleteReason('');
                  }}
                >
                  Batal
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  onClick={handleExecuteDelete}
                  isLoading={isDeleting}
                >
                  Hapus Akta
                </Button>
              </div>
            </div>
          </Modal>
        )
      }

      {/* Detail Akta Modal */}
      {
        detailAkta && (
          <Modal
            isOpen={Boolean(detailAkta)}
            onClose={() => setDetailAkta(null)}
            title={`Detail Akta No. ${detailAkta.nomor_akta} / R-${detailAkta.nomor_repertorium}`}
            maxWidth="lg"
          >
            <div className="space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 p-4 bg-slate-50 dark:bg-slate-950/60 rounded-xl border border-slate-200/80 dark:border-slate-800">
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Nomor Repertorium:</span>
                  <p className="font-mono font-extrabold text-emerald-600 text-base mt-0.5">R-{detailAkta.nomor_repertorium}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Nomor Akta Bulanan:</span>
                  <p className="font-mono font-extrabold text-slate-900 dark:text-slate-100 text-base mt-0.5">No. {detailAkta.nomor_akta}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Tanggal Akta:</span>
                  <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{formatDateIndo(detailAkta.tanggal_akta)}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Jam Akta (WIB):</span>
                  <p className="font-mono font-semibold text-slate-800 dark:text-slate-200 mt-0.5">{detailAkta.jam_akta} WIB</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Status Record:</span>
                  <p className="font-bold mt-0.5">{detailAkta.status}</p>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 uppercase font-bold">Bentuk Dokumen:</span>
                  <p className="font-semibold mt-0.5">{detailAkta.bentuk_dokumen}</p>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-slate-500 font-semibold">Nama / Judul Akta:</span>
                <p className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 font-semibold text-slate-900 dark:text-slate-100">{detailAkta.nama_akta}</p>
              </div>

              <div className="space-y-1.5">
                <span className="text-slate-500 font-semibold">Para Pihak:</span>
                <p className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line font-mono">{detailAkta.para_pihak}</p>
              </div>

              <div className="space-y-1.5">
                <span className="text-slate-500 font-semibold">Kategori dan Klasifikasi</span>
                <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-sky-700 dark:text-sky-300">{detailAkta.jenis_akta}</span>
                  {detailAkta.classification && (
                    <span className="text-[10px] font-mono text-slate-500 dark:text-slate-400">
                      {detailAkta.classification.status}
                    </span>
                  )}
                </div>
              </div>

              <div>
                <span className="text-[10px] text-slate-500 uppercase font-bold">
                  Dicatat oleh:
                </span>
                <div className="mt-1">
                  <span className="inline-flex rounded-full bg-sky-500/10 px-2.5 py-1 text-xs font-semibold text-sky-600 dark:text-sky-400">
                    {detailAkta.created_by_name || 'Sistem'}
                  </span>
                </div>
              </div>

              {detailAkta.alasan_pembatalan && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl space-y-1 text-rose-950 dark:text-rose-200">
                  <span className="font-bold">Alasan Pembatalan:</span>
                  <p className="leading-relaxed">{detailAkta.alasan_pembatalan}</p>
                  <p className="text-[10px] text-rose-700 dark:text-rose-400 mt-1">
                    Dibatalkan oleh: {detailAkta.cancelled_by_name || 'Notaris'}
                  </p>
                </div>
              )}

              <div className="pt-2 flex justify-end">
                <Button size="sm" variant="outline" onClick={() => setDetailAkta(null)}>
                  Tutup
                </Button>
              </div>
            </div>
          </Modal>
        )
      }
    </div >
  );
};