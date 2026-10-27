import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { DateMaskInput } from '../../components/ui/DateMaskInput';
import { TimePicker24 } from '../../components/ui/TimePicker24';
import { PartyBuilder, PartyItem, formatPartiesToLegalString } from '../pencatatan/PartyBuilder';
import { useAuth } from '../../context/AuthContext';
import {
  recordAktaKhusus,
  fetchAllAnomalyDeeds,
  deleteAktaKhusus
} from '../../services/aktaKhususService';
import { formatDateIndo, getTodayDateString } from '../../utils/dateFormatter';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import { AktaKhusus, BentukDokumen } from '../../types';
import {
  ShieldAlert,
  FileText,
  CheckCircle2,
  AlertTriangle,
  Lock,
  Trash2,
  RefreshCw,
  Search,
  BookOpen,
  Info,
  Scale
} from 'lucide-react';

export const FormAktaKhusus: React.FC = () => {
  const { activeRole, currentUser } = useAuth();

  // Form Fields State (Nomor Repertorium & Nomor Akta strictly strings)
  const [nomorRepertorium, setNomorRepertorium] = useState<string>('');
  const [nomorAkta, setNomorAkta] = useState<string>('');
  const [tanggal, setTanggal] = useState<string>(getTodayDateString());
  const [jam, setJam] = useState<string>('09:00');
  const [namaAkta, setNamaAkta] = useState<string>('');
  const [jenisAkta, setJenisAkta] = useState<string>(DEFAULT_DEED_CATEGORIES[0].name);
  const [sifatAkta, setSifatAkta] = useState<string>('Peralihan Hak');
  const [bentukDokumen, setBentukDokumen] = useState<BentukDokumen>('Minuta');
  const [alasanKhusus, setalasanKhusus] = useState<string>('');

  // Parties Builder
  const [parties, setParties] = useState<PartyItem[]>([
    { id: 'khusus-p1', primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
    { id: 'khusus-p2', primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
  ]);
  const [paraPihak, setParaPihak] = useState<string>('');

  // Operational State
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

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
    setSifatAkta('Peralihan Hak');
    setalasanKhusus('');
    setParties([
      { id: `khusus-${Date.now()}-1`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
      { id: `khusus-${Date.now()}-2`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
    ]);
    setParaPihak('');
    setFormError(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSuccessMessage(null);

    if (activeRole !== 'NOTARIS') {
      setFormError('Akses Ditolak: Hanya Notaris yang memiliki wewenang hukum mencatat akta penomoran khusus.');
      return;
    }

    if (!nomorRepertorium.trim()) {
      setFormError('Nomor Repertorium (teks) wajib diisi. Contoh: 1234a, 15 bis.');
      return;
    }
    if (!nomorAkta.trim()) {
      setFormError('Nomor Akta (teks) wajib diisi. Contoh: 102a, 102 bis.');
      return;
    }
    if (!namaAkta.trim()) {
      setFormError('Nama / Judul Akta wajib diisi.');
      return;
    }
    if (!paraPihak.trim()) {
      setFormError('Para Pihak wajib diisi.');
      return;
    }
    if (!alasanKhusus.trim()) {
      setFormError('Alasan penomoran khusus / sisipan wajib dicantumkan untuk pertanggungjawaban yuridis.');
      return;
    }

    setIsSubmitting(true);
    try {
      const result = await recordAktaKhusus(
        {
          nomor_repertorium: nomorRepertorium.trim(),
          nomor_akta: nomorAkta.trim(),
          tanggal_akta: tanggal,
          jam_akta: jam,
          nama_akta: namaAkta.trim(),
          jenis_akta: jenisAkta,
          para_pihak: paraPihak.trim(),
          sifat_akta: sifatAkta.trim() || namaAkta.trim(),
          bentuk_dokumen: bentukDokumen,
          alasan_khusus: alasanKhusus.trim()
        },
        currentUser.name,
        activeRole
      );

      if (!result.success || !result.akta) {
        setFormError(result.error || 'Gagal menyimpan akta khusus.');
      } else {
        setSuccessMessage(
          `Akta khusus Nomor Akta: "${result.akta.nomor_akta}" & Repertorium: "${result.akta.nomor_repertorium}" berhasil disimpan di tabel terpisah 'akta_khusus' tanpa memengaruhi counter e-ledger.`
        );
        handleResetForm();
        loadAnomalyDeeds();
      }
    } catch (err: any) {
      setFormError(err?.message || 'Terjadi kesalahan sistem saat menyimpan.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async (id: string, repNo: string, aktaNo: string) => {
    if (!confirm(`Hapus akta khusus No. ${aktaNo} / Repertorium ${repNo}? Tindakan ini akan dicatat dalam Audit Trail.`)) {
      return;
    }

    setDeletingId(id);
    try {
      const res = await deleteAktaKhusus(id, currentUser.name, activeRole);
      if (res.success) {
        setAnomalyDeeds(prev => prev.filter(d => d.id !== id));
      } else {
        alert(res.error || 'Gagal menghapus akta khusus.');
      }
    } catch (err: any) {
      alert(err?.message || 'Gagal menghapus.');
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
              Staf input atau Admin tidak diizinkan menerbitkan nomor akta non-integer atau sisipan demi menjaga integritas data yuridis.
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
      {/* Header */}
      <div>
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-700 dark:text-purple-300">
            <Scale className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight flex items-center gap-2">
              Pencatatan Akta Khusus
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-purple-100 dark:bg-purple-900/60 text-purple-800 dark:text-purple-200 border border-purple-300 dark:border-purple-700">
                Wewenang Notaris
              </span>
            </h1>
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
            Prinsip Isolasi & Keterpaduan Laporan:
          </p>
          <ul className="list-disc list-inside space-y-0.5 text-slate-600 dark:text-slate-400">
            <li>
              Data tersimpan di tabel khusus <strong><code>akta_khusus</code></strong> (Supabase & mirror lokal), menjaga tabel utama <code>akta</code> tetap bersih dengan integritas angka murni.
            </li>
            <li>
              <strong>Counter Tidak Berubah:</strong> Sistem tidak akan menaikkan <code>counter_repertorium</code> atau <code>counter_akta_bulanan</code>, menjaga rumus $C_{"{akhir}"} = C_0 + k$ tetap konsisten.
            </li>
            <li>
              <strong>Otomatis di Laporan:</strong> Pada modul Laporan Bulanan, akta ini otomatis digabungkan dengan urutan natural (misal: 102 &rarr; 102a &rarr; 103) dan tampil setara seperti akta biasa tanpa lencana.
            </li>
          </ul>
        </div>
      </div>

      {formError && (
        <AlertBanner
          type="error"
          title="Validasi Gagal"
          message={formError}
          onClose={() => setFormError(null)}
        />
      )}

      {successMessage && (
        <AlertBanner
          type="success"
          title="Berhasil Disimpan"
          message={successMessage}
          onClose={() => setSuccessMessage(null)}
        />
      )}

      {/* Form Card */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 font-display">
              Formulir Akta Khusus / Sisipan (String Format)
            </h2>
          </div>
          <span className="text-[11px] text-slate-500">
            Semua field bertanda <span className="text-rose-500 font-bold">*</span> wajib diisi
          </span>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Section 1: Non-Integer Numbers */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5 p-4 rounded-xl bg-purple-50/50 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-900/40">
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Nomor Repertorium (String/Teks) <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                placeholder="Contoh: 1234a atau 95073 bis"
                value={nomorRepertorium}
                onChange={e => setNomorRepertorium(e.target.value)}
                required
                className="font-mono text-sm bg-white dark:bg-slate-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Bisa memuat huruf akhiran, tanda strip, atau istilah latin (misal: <code>1234a</code>).
              </p>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Nomor Akta Bulanan (String/Teks) <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                placeholder="Contoh: 102a atau 102 bis"
                value={nomorAkta}
                onChange={e => setNomorAkta(e.target.value)}
                required
                className="font-mono text-sm bg-white dark:bg-slate-900"
              />
              <p className="text-[11px] text-slate-500 mt-1">
                Nomor akta dalam bulan bersangkutan (contoh: <code>102a</code>).
              </p>
            </div>
          </div>

          {/* Section 2: Date & Time */}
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

          {/* Section 3: Deed Title, Category, Doc Form */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Nama / Judul Akta <span className="text-rose-500">*</span>
              </label>
              <Input
                type="text"
                placeholder="Contoh: Perjanjian Pengikatan Jual Beli (Tambahan Khusus)"
                value={namaAkta}
                onChange={e => {
                  setNamaAkta(e.target.value);
                  if (!sifatAkta || sifatAkta === 'Peralihan Hak') {
                    setSifatAkta(e.target.value);
                  }
                }}
                required
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Bentuk Dokumen
              </label>
              <select
                value={bentukDokumen}
                onChange={e => setBentukDokumen(e.target.value as BentukDokumen)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              >
                <option value="Minuta">Minuta</option>
                <option value="Originali">Originali</option>
                <option value="Grosse">Grosse</option>
                <option value="Salinan">Salinan</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Klasifikasi / Jenis Akta
              </label>
              <select
                value={jenisAkta}
                onChange={e => setJenisAkta(e.target.value)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200 focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              >
                {DEFAULT_DEED_CATEGORIES.map(cat => (
                  <option key={cat.id} value={cat.name}>
                    {cat.name}
                  </option>
                ))}
                <option value="Lainnya / Umum">Lainnya / Umum</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-800 dark:text-slate-200 mb-1">
                Sifat Akta
              </label>
              <Input
                type="text"
                placeholder="Sifat Akta (misal: Peralihan Hak)"
                value={sifatAkta}
                onChange={e => setSifatAkta(e.target.value)}
              />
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
              Penjelasan ini disimpan ke audit trail dan metadata akta untuk kepatuhan pemeriksaan MPD (Majelis Pengawas Daerah).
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
              disabled={isSubmitting}
              className="bg-purple-600 hover:bg-purple-700 text-white font-semibold flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-4 h-4 animate-spin" />
                  <span>Menyimpan ke Tabel Terpisah...</span>
                </>
              ) : (
                <>
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Simpan Akta Khusus (akta_khusus)</span>
                </>
              )}
            </Button>
          </div>
        </form>
      </div>

      {/* List of Recorded Anomaly Deeds */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Scale className="w-4 h-4 text-purple-600 dark:text-purple-400" />
            <h2 className="text-sm font-bold text-slate-800 dark:text-slate-200 font-display">
              Daftar Akta Khusus Terdaftar ({anomalyDeeds.length})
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
            <table className="w-full text-xs text-left">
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
                    <td className="px-4 py-3 font-medium text-slate-900 dark:text-slate-100 max-w-[200px] truncate" title={d.nama_akta}>
                      {d.nama_akta}
                    </td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-[240px] truncate" title={d.para_pihak}>
                      {d.para_pihak}
                    </td>
                    <td className="px-4 py-3 text-slate-500 dark:text-slate-400 italic max-w-[200px] truncate" title={d.alasan_khusus}>
                      {d.alasan_khusus}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => handleDelete(d.id, d.nomor_repertorium, d.nomor_akta)}
                        disabled={deletingId === d.id}
                        className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 dark:hover:bg-rose-950/50 rounded-lg transition-colors"
                        title="Hapus Akta Khusus Ini"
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
    </div>
  );
};