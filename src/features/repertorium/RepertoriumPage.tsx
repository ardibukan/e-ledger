import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import { fetchAllDeeds, cancelAkta, correctAkta } from '../../services/aktaService';
import { Akta, BentukDokumen } from '../../types';
import { formatDateIndo } from '../../utils/dateFormatter';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import {
  Search,
  Filter,
  XCircle,
  Edit3,
  Eye,
  CheckCircle2,
  AlertTriangle,
  BookOpen,
  FileText,
  ShieldAlert,
  Sparkles,
  Calendar,
  X
} from 'lucide-react';

export const RepertoriumPage: React.FC = () => {
  const { activeRole, currentUser, permissions } = useAuth();
  const [deeds, setDeeds] = useState<Akta[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  // Filter State
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'BATAL'>('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  // Modals
  const [selectedAktaForCancel, setSelectedAktaForCancel] = useState<Akta | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [isCancelling, setIsCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [selectedAktaForEdit, setSelectedAktaForEdit] = useState<Akta | null>(null);
  const [editNamaAkta, setEditNamaAkta] = useState('');
  const [editJenisAkta, setEditJenisAkta] = useState('');
  const [editParaPihak, setEditParaPihak] = useState('');
  const [editSifatAkta, setEditSifatAkta] = useState('');
  const [editBentukDokumen, setEditBentukDokumen] = useState<BentukDokumen>('Minuta');
  const [isEditing, setIsEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [detailAkta, setDetailAkta] = useState<Akta | null>(null);

  const loadDeeds = async () => {
    setIsLoading(true);
    const result = await fetchAllDeeds({
      searchQuery,
      status: statusFilter,
      jenisAkta: categoryFilter,
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      userRole: activeRole
    });
    setDeeds(result);
    setIsLoading(false);
  };

  useEffect(() => {
    loadDeeds();
  }, [searchQuery, statusFilter, categoryFilter, startDate, endDate, activeRole]);

  // Handle Cancel Deed (Notaris only - FR-10)
  const handleExecuteCancel = async () => {
    if (!selectedAktaForCancel) return;
    if (!cancelReason.trim()) {
      setCancelError('Alasan pembatalan wajib diisi secara lengkap (FR-10).');
      return;
    }

    setIsCancelling(true);
    setCancelError(null);
    const res = await cancelAkta(selectedAktaForCancel.id, cancelReason, currentUser.name, activeRole);
    setIsCancelling(false);

    if (res.success) {
      setSelectedAktaForCancel(null);
      setCancelReason('');
      loadDeeds();
    } else {
      setCancelError(res.error || 'Gagal membatalkan akta.');
    }
  };

  // Handle Edit Non-numbering fields (FR-07, BR-15)
  const openEditModal = (akta: Akta) => {
    setSelectedAktaForEdit(akta);
    setEditNamaAkta(akta.nama_akta);
    setEditJenisAkta(akta.jenis_akta);
    setEditParaPihak(akta.para_pihak);
    setEditSifatAkta(akta.sifat_akta);
    setEditBentukDokumen(akta.bentuk_dokumen);
    setEditError(null);
  };

  const handleExecuteEdit = async () => {
    if (!selectedAktaForEdit) return;
    setIsEditing(true);
    setEditError(null);

    const res = await correctAkta(
      selectedAktaForEdit.id,
      {
        nama_akta: editNamaAkta,
        jenis_akta: editJenisAkta,
        para_pihak: editParaPihak,
        sifat_akta: editSifatAkta,
        bentuk_dokumen: editBentukDokumen
      },
      currentUser.name,
      activeRole
    );
    setIsEditing(false);

    if (res.success) {
      setSelectedAktaForEdit(null);
      loadDeeds();
    } else {
      setEditError(res.error || 'Gagal mengoreksi data akta.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight flex items-center gap-2">
            <span>Buku Daftar Akta (Repertorium Notaris)</span>
            <BookOpen className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Daftar register terpadu berurutan ketat tanpa celah (gapless). Menampilkan Nomor Akta bulanan dan Nomor Repertorium kumulatif.
          </p>
        </div>

        {activeRole === 'ADMIN' && (
          <div className="px-3.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-1.5 shadow-2xs">
            <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Kerahasiaan Jabatan (BR-16): Data Para Pihak disamarkan untuk Administrator.</span>
          </div>
        )}
      </div>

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
            <Select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              options={[
                { value: 'ALL', label: 'Semua Status (Aktif & Batal)' },
                { value: 'AKTIF', label: 'Hanya Akta Aktif' },
                { value: 'BATAL', label: 'Hanya Akta Batal' }
              ]}
            />
          </div>

          {/* Category Filter */}
          <div className="lg:col-span-3">
            <Select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              options={[
                { value: 'ALL', label: 'Semua Kategori Akta' },
                ...DEFAULT_DEED_CATEGORIES.map(c => ({ value: c.name, label: c.name }))
              ]}
            />
          </div>
        </div>

        {/* Date range filters */}
        <div className="flex flex-wrap items-center gap-3 pt-2.5 border-t border-slate-100 dark:border-slate-800/80 text-xs">
          <span className="text-slate-500 font-medium flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5" />
            Rentang Tanggal:
          </span>
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="p-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 font-mono"
            />
            <span className="text-slate-400">s/d</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="p-1.5 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 font-mono"
            />
          </div>
          {(searchQuery || statusFilter !== 'ALL' || categoryFilter !== 'ALL' || startDate || endDate) && (
            <button
              onClick={() => {
                setSearchQuery('');
                setStatusFilter('ALL');
                setCategoryFilter('ALL');
                setStartDate('');
                setEndDate('');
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
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-3 px-4 w-28 text-center">No. R- (Repertorium)</th>
                <th className="py-3 px-4 w-24 text-center">No. Akta</th>
                <th className="py-3 px-4 w-36">Tanggal & Jam</th>
                <th className="py-3 px-4">Nama / Judul Akta</th>
                <th className="py-3 px-4">Para Pihak</th>
                <th className="py-3 px-4 w-24">Bentuk</th>
                <th className="py-3 px-4 w-24 text-center">Status</th>
                <th className="py-3 px-4 w-28 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {deeds.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-14 text-center text-slate-400">
                    Tidak ada akta yang sesuai dengan kriteria pencarian.
                  </td>
                </tr>
              ) : (
                deeds.map((akta) => {
                  const isBatal = akta.status === 'BATAL';
                  return (
                    <tr
                      key={akta.id}
                      className={`hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors ${
                        isBatal ? 'bg-rose-50/20 dark:bg-rose-950/15 text-slate-500' : ''
                      }`}
                    >
                      {/* Nomor Repertorium Kumulatif dengan format R- */}
                      <td className="py-3 px-4 font-mono font-bold text-center text-emerald-600 dark:text-emerald-400 tabular-nums">
                        R-{akta.nomor_repertorium}
                      </td>

                      {/* Nomor Akta Bulanan */}
                      <td className="py-3 px-4 font-mono font-bold text-center text-slate-900 dark:text-slate-100 tabular-nums">
                        {akta.nomor_akta}
                      </td>

                      {/* Tanggal & Jam */}
                      <td className="py-3 px-4 font-mono tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-800 dark:text-slate-200">{formatDateIndo(akta.tanggal_akta)}</div>
                        <div className="text-[11px] text-slate-400">{akta.jam_akta} WIB</div>
                      </td>

                      {/* Nama Akta */}
                      <td className="py-3 px-4">
                        <div className={`font-semibold ${isBatal ? 'line-through text-slate-400' : 'text-slate-900 dark:text-slate-100'}`}>
                          {akta.nama_akta}
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5">{akta.jenis_akta}</div>
                      </td>

                      {/* Para Pihak */}
                      <td className="py-3 px-4 max-w-xs truncate text-slate-600 dark:text-slate-300">
                        {akta.para_pihak}
                      </td>

                      {/* Bentuk Dokumen */}
                      <td className="py-3 px-4 text-slate-600 dark:text-slate-300">
                        <span className="px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                          {akta.bentuk_dokumen}
                        </span>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4 text-center">
                        {isBatal ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-900">
                            BATAL
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-900">
                            AKTIF
                          </span>
                        )}
                      </td>

                      {/* Aksi */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            onClick={() => setDetailAkta(akta)}
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                            title="Lihat Detail Lengkap"
                          >
                            <Eye className="w-4 h-4" />
                          </button>

                          {/* Edit Non-numbering */}
                          {!isBatal && activeRole !== 'ADMIN' && (
                            <button
                              onClick={() => openEditModal(akta)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-sky-600 dark:hover:text-sky-400 hover:bg-sky-50 dark:hover:bg-sky-950/40 transition-colors cursor-pointer"
                              title="Koreksi Data Non-Penomoran (FR-07)"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}

                          {/* Cancel Akta (NOTARIS only) */}
                          {!isBatal && activeRole === 'NOTARIS' && (
                            <button
                              onClick={() => {
                                setSelectedAktaForCancel(akta);
                                setCancelReason('');
                                setCancelError(null);
                              }}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors cursor-pointer"
                              title="Batalkan Akta Resmi (Wajib Alasan)"
                            >
                              <XCircle className="w-4 h-4" />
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
      </div>

      {/* Modal Pembatalan Akta Resmi (FR-10, Khusus Notaris) */}
      {selectedAktaForCancel && (
        <Modal
          isOpen={Boolean(selectedAktaForCancel)}
          onClose={() => setSelectedAktaForCancel(null)}
          title="Pembatalan Resmi Akta Notaris"
          description={`Anda akan menandai status Akta No. ${selectedAktaForCancel.nomor_akta} / R-${selectedAktaForCancel.nomor_repertorium} sebagai BATAL.`}
          maxWidth="md"
        >
          <div className="space-y-4">
            <div className="p-4 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-950 dark:text-amber-200">
              <p className="font-bold mb-1">Ketentuan Hukum UUJN & Aturan Bisnis BR-11:</p>
              <p className="leading-relaxed">
                Nomor Akta dan Nomor Repertorium tetap melekat pada buku ledger agar urutan tidak terputus (gapless).
                Hard delete dilarang mutlak. Alasan pembatalan wajib dicatat pada audit trail.
              </p>
            </div>

            {cancelError && <AlertBanner type="error" message={cancelError} />}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Alasan Pembatalan Resmi <span className="text-rose-500">*</span>
              </label>
              <textarea
                rows={3}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
                placeholder="Contoh: Para penghadap membatalkan kesepakatan sebelum pembacaan minuta akta selesai..."
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-rose-500/20 focus:border-rose-500 focus:outline-none"
                required
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button size="sm" variant="outline" onClick={() => setSelectedAktaForCancel(null)}>
                Batal
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={handleExecuteCancel}
                isLoading={isCancelling}
              >
                Tetapkan Status BATAL
              </Button>
            </div>
          </div>
        </Modal>
      )}

      {/* Modal Koreksi Data Non-Penomoran (FR-07, BR-15) */}
      {selectedAktaForEdit && (
        <Modal
          isOpen={Boolean(selectedAktaForEdit)}
          onClose={() => setSelectedAktaForEdit(null)}
          title={`Koreksi Data Non-Penomoran: Akta No. ${selectedAktaForEdit.nomor_akta}`}
          description="Sesuai BR-15: Nomor Akta, Nomor Repertorium, Tanggal, dan Jam Akta TIDAK DAPAT diubah setelah commit."
          maxWidth="lg"
        >
          <div className="space-y-4">
            {editError && <AlertBanner type="error" message={editError} />}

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
              required
            />

            <div className="grid grid-cols-2 gap-3">
              <Select
                label="Kategori / Jenis Akta"
                value={editJenisAkta}
                onChange={(e) => setEditJenisAkta(e.target.value)}
                options={DEFAULT_DEED_CATEGORIES.map(c => ({ value: c.name, label: c.name }))}
              />
              <Select
                label="Bentuk Dokumen"
                value={editBentukDokumen}
                onChange={(e) => setEditBentukDokumen(e.target.value as BentukDokumen)}
                options={[
                  { value: 'Minuta', label: 'Minuta' },
                  { value: 'Grosse', label: 'Grosse' },
                  { value: 'Salinan', label: 'Salinan' }
                ]}
              />
            </div>

            <Input
              label="Sifat Akta"
              value={editSifatAkta}
              onChange={(e) => setEditSifatAkta(e.target.value)}
            />

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                Para Pihak
              </label>
              <textarea
                rows={3}
                value={editParaPihak}
                onChange={(e) => setEditParaPihak(e.target.value)}
                className="w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs focus:ring-3 focus:ring-sky-500/20 focus:border-sky-500 focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <Button size="sm" variant="outline" onClick={() => setSelectedAktaForEdit(null)}>
                Batal
              </Button>
              <Button size="sm" variant="gradient" onClick={handleExecuteEdit} isLoading={isEditing}>
                Simpan Koreksi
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
              <p className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/60 leading-relaxed text-slate-800 dark:text-slate-200">{detailAkta.para_pihak}</p>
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