import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import { fetchPaginatedDeeds, cancelAkta, correctAkta, deleteAkta } from '../../services/aktaService';
import { Akta, BentukDokumen } from '../../types';
import { formatDateIndo } from '../../utils/dateFormatter';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import {
  Search,
  XCircle,
  Edit3,
  Eye,
  AlertTriangle,
  BookOpen,
  ShieldAlert,
  X,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Loader2
} from 'lucide-react';
import { formatParaPihakMultilist } from '../../utils/spellNumber';
import { DateRangeFilterInput } from '../../components/ui/DateRangeFilter';
import { extractFinanceFromParaPihak } from '../../utils/excelParser';

export const RepertoriumPage: React.FC = () => {
  const { activeRole, currentUser } = useAuth();
  const [deeds, setDeeds] = useState<Akta[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Pagination State
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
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
  const [categoryFilter, setCategoryFilter] = useState('ALL');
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

  // Modals - Cancel
  const [selectedAktaForCancel, setSelectedAktaForCancel] = useState<Akta | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);
  const [cancelSuccess, setCancelSuccess] = useState<string | null>(null);

  // Modals - Edit
  const [selectedAktaForEdit, setSelectedAktaForEdit] = useState<Akta | null>(null);
  const [editNamaAkta, setEditNamaAkta] = useState('');
  const [editJenisAkta, setEditJenisAkta] = useState('');
  const [editParaPihak, setEditParaPihak] = useState('');
  const [editSifatAkta, setEditSifatAkta] = useState('');
  const [editBentukDokumen, setEditBentukDokumen] = useState<BentukDokumen>('Minuta');
  const [isEditing, setIsEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [editSuccess, setEditSuccess] = useState<string | null>(null);

  // Modals - Delete
  const [selectedAktaForDelete, setSelectedAktaForDelete] = useState<Akta | null>(null);
  const [deleteReason, setDeleteReason] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSuccess, setDeleteSuccess] = useState<string | null>(null);

  const [detailAkta, setDetailAkta] = useState<Akta | null>(null);

  const loadDeeds = async () => {
    setIsLoading(true);
    try {
      const result = await fetchPaginatedDeeds({
        page,
        pageSize,
        searchQuery: debouncedSearch,
        status: statusFilter,
        jenisAkta: categoryFilter,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        userRole: activeRole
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
  }, [page, pageSize, debouncedSearch, statusFilter, categoryFilter, startDate, endDate, activeRole]);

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
    setCancelError(null);
    setCancelSuccess(null);
  };

  const openEditModal = (akta: Akta) => {
    if (akta.status === 'BATAL') return;

    setSelectedAktaForEdit(akta);
    setEditNamaAkta(akta.nama_akta);
    setEditJenisAkta(akta.jenis_akta);
    setEditParaPihak(akta.para_pihak);
    setEditSifatAkta(akta.sifat_akta || akta.nama_akta);
    setEditBentukDokumen(akta.bentuk_dokumen);
    setEditError(null);
    setEditSuccess(null);
  };

  const openDeleteModal = (akta: Akta) => {
    setSelectedAktaForDelete(akta);
    setDeleteReason('');
    setDeleteError(null);
    setDeleteSuccess(null);
  };

  // Handle Cancel Deed (Notaris only - FR-10)
  const handleExecuteCancel = async () => {
    if (!selectedAktaForCancel) return;
    if (!cancelReason.trim()) {
      setCancelError('Alasan pembatalan wajib diisi secara lengkap (FR-10).');
      setCancelSuccess(null);
      return;
    }

    setIsCancelling(true);
    setCancelError(null);
    setCancelSuccess(null);
    const res = await cancelAkta(selectedAktaForCancel.id, cancelReason, currentUser.name, activeRole);
    setIsCancelling(false);

    if (res.success) {
      const deed = selectedAktaForCancel;
      const successMessage = `Status Akta No. ${deed.nomor_akta} (R-${deed.nomor_repertorium}) "${deed.nama_akta}" berhasil diubah menjadi BATAL. Perubahan tercatat pada Audit Trail.`;

      // Notifikasi sukses di dalam dialog
      setCancelSuccess(successMessage);
      setCancelError(null);

      // Notifikasi banner halaman
      setFeedback({
        type: 'success',
        message: successMessage
      });
      loadDeeds();

      // Tutup otomatis dialog setelah 1.5 detik
      setTimeout(() => {
        setSelectedAktaForCancel(null);
        setCancelSuccess(null);
        setCancelReason('');
      }, 1500);
    } else {
      setCancelSuccess(null);
      setCancelError(res.error || 'Gagal membatalkan akta.');
      setFeedback({
        type: 'error',
        message: res.error || 'Gagal membatalkan akta.'
      });
    }
  };

  const handleExecuteEdit = async () => {
    if (!selectedAktaForEdit) return;
    if (!editNamaAkta.trim()) {
      setEditError('Nama / Judul Akta tidak boleh kosong.');
      setEditSuccess(null);
      return;
    }

    setIsEditing(true);
    setEditError(null);
    setEditSuccess(null);

    const res = await correctAkta(
      selectedAktaForEdit.id,
      {
        nama_akta: editNamaAkta.trim(),
        jenis_akta: editJenisAkta,
        para_pihak: editParaPihak.trim(),
        sifat_akta: editSifatAkta.trim() || editNamaAkta.trim(),
        bentuk_dokumen: editBentukDokumen,
      },
      currentUser.name,
      activeRole
    );
    setIsEditing(false);

    if (res.success) {
      const deedName = editNamaAkta.trim();
      const repNum = selectedAktaForEdit.nomor_repertorium;
      const aktaNum = selectedAktaForEdit.nomor_akta;
      const successMessage = `Berhasil memperbarui data Akta No. ${aktaNum} (R-${repNum}) "${deedName}". Data tersimpan dan dicatat pada Audit Trail.`;

      // Notifikasi sukses di dalam dialog
      setEditSuccess(successMessage);
      setEditError(null);

      // Notifikasi banner halaman
      setFeedback({
        type: 'success',
        message: successMessage
      });
      loadDeeds();

      // Tutup otomatis dialog setelah 1.5 detik
      setTimeout(() => {
        setSelectedAktaForEdit(null);
        setEditSuccess(null);
      }, 1500);
    } else {
      setEditSuccess(null);
      setEditError(res.error || 'Gagal mengoreksi data akta.');
      setFeedback({
        type: 'error',
        message: res.error || 'Gagal menyimpan perubahan data akta.'
      });
    }
  };

  const handleExecuteDelete = async () => {
    if (!selectedAktaForDelete) return;

    setIsDeleting(true);
    setDeleteError(null);
    setDeleteSuccess(null);

    const res = await deleteAkta(
      selectedAktaForDelete.id,
      currentUser.name,
      activeRole,
      deleteReason.trim()
    );
    setIsDeleting(false);

    if (res.success) {
      const deedName = selectedAktaForDelete.nama_akta;
      const repNum = selectedAktaForDelete.nomor_repertorium;
      const aktaNum = selectedAktaForDelete.nomor_akta;
      const successMessage = res.message || `Akta No. ${aktaNum} (R-${repNum}) "${deedName}" berhasil dihapus dari Buku Repertorium.`;

      // Notifikasi sukses di dalam dialog
      setDeleteSuccess(successMessage);
      setDeleteError(null);

      // Notifikasi banner halaman
      setFeedback({
        type: 'success',
        message: successMessage
      });

      if (deeds.length === 1 && page > 1) {
        setPage(p => p - 1);
      } else {
        loadDeeds();
      }

      // Tutup otomatis dialog setelah 1.5 detik
      setTimeout(() => {
        setSelectedAktaForDelete(null);
        setDeleteSuccess(null);
        setDeleteReason('');
      }, 1500);
    } else {
      setDeleteSuccess(null);
      setDeleteError(res.error || 'Gagal menghapus akta.');
      setFeedback({
        type: 'error',
        message: res.error || 'Gagal menghapus akta.'
      });
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <span>Buku Notaris</span>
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
          <div className="lg:col-span-6">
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

          {/* Status Filter */}
          <div className="lg:col-span-3">
            <Select className="text-xs"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as any);
                setPage(1);
              }}
              options={[
                { value: 'ALL', label: 'Semua Status (Aktif & Batal)' },
                { value: 'AKTIF', label: 'Hanya Akta Aktif' },
                { value: 'BATAL', label: 'Hanya Akta Batal' }
              ]}
            />
          </div>

          {/* Category Filter */}
          <div className="lg:col-span-3">
            <Select className="text-xs"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              options={[
                { value: 'ALL', label: 'Semua Kategori Akta' },
                ...DEFAULT_DEED_CATEGORIES.map(c => ({ value: c.name, label: c.name }))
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
          {(searchQuery || statusFilter !== 'ALL' || categoryFilter !== 'ALL' || startDate || endDate) && (
            <button
              onClick={() => {
                setSearchQuery('');
                setDebouncedSearch('');
                setStatusFilter('ALL');
                setCategoryFilter('ALL');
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
                <th className="py-3 px-4 min-20 text-center">No. Akta</th>
                <th className="py-3 px-4 w-36 text-center">Tanggal dan Waktu</th>
                <th className="py-3 px-4 text-center">Judul Akta</th>
                <th className="py-3 px-4 min-w-[200px]">Para Pihak</th>
                <th className="py-3 px-4 w-24 text-center">Bentuk</th>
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
                          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                            {akta.jenis_akta}
                          </span>

                          {/* Baris 4: Sifat Akta (Jika ada dan berbeda dari nama akta) */}
                          {akta.sifat_akta && akta.sifat_akta !== akta.nama_akta && (
                            <span className="text-[11px] italic text-slate-400">
                              {akta.sifat_akta}
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Kolom 4: Para Pihak */}
                      <td className="py-3.5 px-4 max-w-xs text-slate-600 dark:text-slate-300 whitespace-pre-line text-[11px] leading-relaxed text-left">
                        {/* <div className="line-clamp-2 hover:line-clamp-none transition-all"> */}
                        {formatParaPihakMultilist(akta.para_pihak)}
                        {/* </div> */}
                      </td>

                      {/* Kolom 5: Bentuk */}
                      <td className="py-3.5 px-4 text-center">
                        <span className="inline-block px-2.5 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium text-slate-700 dark:text-slate-300 border border-slate-200/60 dark:border-slate-700/60">
                          {akta.bentuk_dokumen}
                        </span>
                      </td>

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
                          {activeRole !== 'ADMIN' && (
                            <button
                              onClick={() => openEditModal(akta)}
                              disabled={akta.status === 'BATAL'}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-transparent disabled:hover:text-slate-400"
                              title={
                                akta.status === 'BATAL'
                                  ? "Akta yang sudah dibatalkan tidak dapat dikoreksi/diedit"
                                  : "Edit Data Akta (Koreksi)"
                              }
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Cancel Akta (NOTARIS & ADMIN) */}
                          {!isBatal && (activeRole === 'NOTARIS') && (
                            <button
                              onClick={() => openCancelModal(akta)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 transition-colors cursor-pointer"
                              title="Batalkan Akta Resmi (Wajib Alasan - UUJN)"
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

      {/* Modal Pembatalan Akta Resmi (FR-10, Notaris / Admin) */}
      {selectedAktaForCancel && (
        <Modal
          isOpen={Boolean(selectedAktaForCancel)}
          onClose={() => {
            setSelectedAktaForCancel(null);
            setCancelError(null);
            setCancelSuccess(null);
            setCancelReason('');
          }}
          title="Pembatalan Resmi Akta Notaris"
          description={`Anda akan menandai status Akta No. ${selectedAktaForCancel.nomor_akta} / R-${selectedAktaForCancel.nomor_repertorium} sebagai BATAL.`}
          maxWidth="md"
        >
          <div className="space-y-4">
            {/* Banner Sukses di dalam Dialog */}
            {cancelSuccess && (
              <AlertBanner
                type="success"
                title="Pembatalan Berhasil"
                message={cancelSuccess}
              />
            )}

            {/* Banner Error di dalam Dialog */}
            {cancelError && (
              <AlertBanner
                type="error"
                title="Gagal Membatalkan Akta"
                message={cancelError}
                onClose={() => setCancelError(null)}
              />
            )}

            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-950 dark:text-amber-200">
              <p className="font-bold mb-1">Ketentuan Hukum UUJN & Aturan Bisnis BR-11:</p>
              <p className="leading-relaxed">
                Nomor Akta dan Nomor Repertorium tetap melekat pada buku ledger agar urutan tidak terputus (gapless).
                Alasan pembatalan wajib dicatat pada log audit imutabel.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alasan Pembatalan Resmi <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Para penghadap membatalkan kesepakatan sebelum pembacaan minuta akta selesai..."
                disabled={Boolean(cancelSuccess)}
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
                  setCancelError(null);
                  setCancelSuccess(null);
                  setCancelReason('');
                }}
              >
                {cancelSuccess ? 'Tutup' : 'Batal'}
              </Button>
              <Button
                size="sm"
                variant={cancelSuccess ? 'outline' : 'danger'}
                onClick={handleExecuteCancel}
                isLoading={isCancelling}
                disabled={Boolean(cancelSuccess)}
              >
                {cancelSuccess ? 'Status Telah BATAL' : 'Tetapkan Status BATAL'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Edit / Koreksi Data Akta */}
      {selectedAktaForEdit && (
        <Modal
          isOpen={Boolean(selectedAktaForEdit)}
          onClose={() => {
            setSelectedAktaForEdit(null);
            setEditError(null);
            setEditSuccess(null);
          }}
          title={`Edit & Koreksi Data Akta: No. ${selectedAktaForEdit.nomor_akta} / R-${selectedAktaForEdit.nomor_repertorium}`}
          description="Sesuai BR-15: Nomor Akta, Nomor Repertorium, Tanggal, dan Jam Akta merupakan kunci register yang terkunci."
          maxWidth="lg"
        >
          <div className="space-y-4">
            {/* Banner Sukses di dalam Dialog */}
            {editSuccess && (
              <AlertBanner
                type="success"
                title="Perubahan Berhasil Disimpan"
                message={editSuccess}
              />
            )}

            {/* Banner Error di dalam Dialog */}
            {editError && (
              <AlertBanner
                type="error"
                title="Gagal Menyimpan Perubahan"
                message={editError}
                onClose={() => setEditError(null)}
              />
            )}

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

            <Input
              label="Nama / Judul Akta"
              value={editNamaAkta}
              onChange={(e) => setEditNamaAkta(e.target.value)}
              placeholder="Contoh: Perjanjian Sewa Menyewa, Kuasa Menjual..."
              disabled={Boolean(editSuccess)}
              required
            />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Select
                label="Kategori / Jenis Akta"
                value={editJenisAkta}
                onChange={(e) => setEditJenisAkta(e.target.value)}
                disabled={Boolean(editSuccess)}
                options={DEFAULT_DEED_CATEGORIES.map(c => ({ value: c.name, label: c.name }))}
              />
              <Select
                label="Bentuk Dokumen"
                value={editBentukDokumen}
                onChange={(e) => setEditBentukDokumen(e.target.value as BentukDokumen)}
                disabled={Boolean(editSuccess)}
                options={[
                  { value: 'Minuta', label: 'Minuta' },
                  { value: 'Grosse', label: 'Grosse' },
                  { value: 'Salinan', label: 'Salinan' }
                ]}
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
              disabled={Boolean(editSuccess)}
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
                disabled={Boolean(editSuccess)}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-sky-500/20 focus:border-sky-500 focus:outline-none font-mono disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedAktaForEdit(null);
                  setEditError(null);
                  setEditSuccess(null);
                }}
              >
                {editSuccess ? 'Tutup' : 'Batal'}
              </Button>
              <Button
                size="sm"
                variant="gradient"
                onClick={handleExecuteEdit}
                isLoading={isEditing}
                disabled={Boolean(editSuccess)}
              >
                {editSuccess ? 'Perubahan Tersimpan!' : 'Simpan Perubahan'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Hapus Akta (Admin & Notaris) */}
      {selectedAktaForDelete && (
        <Modal
          isOpen={Boolean(selectedAktaForDelete)}
          onClose={() => {
            setSelectedAktaForDelete(null);
            setDeleteError(null);
            setDeleteSuccess(null);
            setDeleteReason('');
          }}
          title={`Hapus Akta: No. ${selectedAktaForDelete.nomor_akta} / R-${selectedAktaForDelete.nomor_repertorium}`}
          description="Konfirmasi penghapusan data akta dari Buku Daftar Akta (Repertorium)."
          maxWidth="md"
        >
          <div className="space-y-4">
            {/* Banner Sukses di dalam Dialog */}
            {deleteSuccess && (
              <AlertBanner
                type="success"
                title="Penghapusan Berhasil"
                message={deleteSuccess}
              />
            )}

            {/* Banner Error di dalam Dialog */}
            {deleteError && (
              <AlertBanner
                type="error"
                title="Gagal Menghapus Akta"
                message={deleteError}
                onClose={() => setDeleteError(null)}
              />
            )}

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
                Alasan Penghapusan (Opsional/Catatan Audit)
              </label>
              <textarea
                rows={3}
                value={deleteReason}
                onChange={(e) => setDeleteReason(e.target.value)}
                placeholder="Contoh: Kesalahan input entri oleh staf, pembatalan berkas permohonan sebelum legalisasi..."
                disabled={Boolean(deleteSuccess)}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setSelectedAktaForDelete(null);
                  setDeleteError(null);
                  setDeleteSuccess(null);
                  setDeleteReason('');
                }}
              >
                {deleteSuccess ? 'Tutup' : 'Batal'}
              </Button>
              <Button
                size="sm"
                variant={deleteSuccess ? 'outline' : 'danger'}
                onClick={handleExecuteDelete}
                isLoading={isDeleting}
                disabled={Boolean(deleteSuccess)}
              >
                {deleteSuccess ? 'Akta Berhasil Dihapus' : 'Hapus Akta'}
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Detail Akta Modal */}
      {detailAkta && (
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

            {detailAkta.alasan_pembatalan && (
              <div className="p-3.5 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 rounded-xl space-y-1 text-rose-950 dark:text-rose-200">
                <span className="font-bold">Alasan Pembatalan Resmi:</span>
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
      )}
    </div>
  );
};