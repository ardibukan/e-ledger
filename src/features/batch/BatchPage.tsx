import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { parseExcelOrCsv, downloadSampleExcelTemplate } from '../../utils/excelParser';
import { createBatchStaging, commitBatch } from '../../services/batchService';
import { getStoredCounterRepertorium } from '../../services/migrationService';
import { AktaInput, BatchLog, BatchStagingRow, BatchCommitResult } from '../../types';
import { formatDateIndo, formatDateTimeWIB, getTodayDateString } from '../../utils/dateFormatter';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Download,
  Plus,
  Trash2,
  Layers,
  ArrowRight,
  ShieldCheck,
  Clock,
  Check,
  Sparkles
} from 'lucide-react';

export const BatchPage: React.FC<{ onNavigateToRepertorium?: () => void }> = ({ onNavigateToRepertorium }) => {
  const { currentUser, activeRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'upload' | 'inline'>('upload');

  // Staging state
  const [currentBatchLog, setCurrentBatchLog] = useState<BatchLog | null>(null);
  const [stagingRows, setStagingRows] = useState<BatchStagingRow[]>([]);
  const [isAllValid, setIsAllValid] = useState<boolean>(false);
  const [validCount, setValidCount] = useState<number>(0);
  const [invalidCount, setInvalidCount] = useState<number>(0);

  // Inline rows editor state
  const [inlineRows, setInlineRows] = useState<AktaInput[]>([
    {
      tanggal_akta: getTodayDateString(),
      jam_akta: '10:00',
      nama_akta: 'Akta Pendirian PT Citra Cirebon Gemilang',
      jenis_akta: 'Badan Usaha/Organisasi',
      para_pihak: 'Tuan Rahmat Santoso dan Nyonya Farida',
      sifat_akta: 'Pendirian PT',
      bentuk_dokumen: 'Minuta'
    },
    {
      tanggal_akta: getTodayDateString(),
      jam_akta: '10:20',
      nama_akta: 'Akta Jual Beli Tanah Pekarangan No. 5',
      jenis_akta: 'Peralihan Hak/Pertanahan',
      para_pihak: 'Budi Darmawan (Penjual) dan Hj. Masitoh (Pembeli)',
      sifat_akta: 'Jual Beli',
      bentuk_dokumen: 'Minuta'
    }
  ]);

  // Loading & Result States
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [commitResult, setCommitResult] = useState<BatchCommitResult | null>(null);
  const [lastCommittedTime, setLastCommittedTime] = useState<string | null>(null);

  const refreshLastTime = () => {
    const counter = getStoredCounterRepertorium();
    setLastCommittedTime(counter.last_waktu_akta);
  };

  useEffect(() => {
    refreshLastTime();
  }, []);

  // Upload handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsProcessing(true);
    setCommitResult(null);

    try {
      const parsedRows = await parseExcelOrCsv(file);
      if (parsedRows.length === 0) {
        alert('File tidak memuat baris data akta yang valid.');
        setIsProcessing(false);
        return;
      }

      const staging = createBatchStaging(file.name, parsedRows, currentUser.name, activeRole);
      setCurrentBatchLog(staging.batchLog);
      setStagingRows(staging.stagingRows);
      setIsAllValid(staging.validationReport.isAllValid);
      setValidCount(staging.validationReport.validCount);
      setInvalidCount(staging.validationReport.invalidCount);
    } catch (err: any) {
      alert(err?.message || 'Gagal membaca berkas Excel/CSV.');
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  // Inline rows submission to staging
  const handleStageInlineRows = () => {
    setIsProcessing(true);
    setCommitResult(null);

    const staging = createBatchStaging('Entri_Langsung_Grid.xlsx', inlineRows, currentUser.name, activeRole);
    setCurrentBatchLog(staging.batchLog);
    setStagingRows(staging.stagingRows);
    setIsAllValid(staging.validationReport.isAllValid);
    setValidCount(staging.validationReport.validCount);
    setInvalidCount(staging.validationReport.invalidCount);
    setIsProcessing(false);
  };

  // Commit batch atomic
  const handleCommit = async () => {
    if (!currentBatchLog || !stagingRows.length) return;
    setIsProcessing(true);

    const result = await commitBatch(currentBatchLog, stagingRows, currentUser.name, activeRole);
    setIsProcessing(false);
    setCommitResult(result);

    if (result.success) {
      setCurrentBatchLog(null);
      setStagingRows([]);
      refreshLastTime();
    }
  };

  const addInlineRow = () => {
    if (inlineRows.length >= 20) {
      alert('Batas maksimal batch adalah 20 akta (BR-15).');
      return;
    }
    const lastRow = inlineRows[inlineRows.length - 1];
    let nextJam = '11:00';
    if (lastRow?.jam_akta) {
      const [h, m] = lastRow.jam_akta.split(':').map(Number);
      const totalMins = h * 60 + m + 20;
      const nextH = Math.floor(totalMins / 60) % 24;
      const nextM = totalMins % 60;
      nextJam = `${String(nextH).padStart(2, '0')}:${String(nextM).padStart(2, '0')}`;
    }

    setInlineRows([
      ...inlineRows,
      {
        tanggal_akta: lastRow?.tanggal_akta || getTodayDateString(),
        jam_akta: nextJam,
        nama_akta: '',
        jenis_akta: DEFAULT_DEED_CATEGORIES[0].name,
        para_pihak: '',
        sifat_akta: '',
        bentuk_dokumen: 'Minuta'
      }
    ]);
  };

  const removeInlineRow = (index: number) => {
    if (inlineRows.length <= 1) return;
    setInlineRows(inlineRows.filter((_, i) => i !== index));
  };

  const updateInlineRow = (index: number, field: keyof AktaInput, value: any) => {
    const updated = [...inlineRows];
    updated[index] = { ...updated[index], [field]: value };
    if (field === 'nama_akta' && !updated[index].sifat_akta) {
      updated[index].sifat_akta = value;
    }
    setInlineRows(updated);
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Title & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
            Input Akta Massal / Staging (FR-06)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mekanisme batch 3 tahap dengan jaminan <strong>Atomic Commit (All-or-Nothing)</strong> tanpa kegagalan parsial (BR-08).
          </p>
        </div>

        <Button
          size="sm"
          variant="outline"
          onClick={downloadSampleExcelTemplate}
          icon={<Download className="w-3.5 h-3.5" />}
        >
          Unduh Template Excel
        </Button>
      </div>

      {/* Process Stepper Header */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className={`p-3.5 rounded-2xl border transition-all ${
          !currentBatchLog
            ? 'bg-sky-50/80 dark:bg-sky-950/40 border-sky-300 dark:border-sky-800 text-sky-950 dark:text-sky-200'
            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500'
        }`}>
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-sky-600 text-white flex items-center justify-center font-bold text-xs">
              1
            </span>
            <div>
              <p className="font-bold text-xs">Tahap 1: Staging</p>
              <p className="text-[11px] text-slate-500">Unggah berkas / isi tabel</p>
            </div>
          </div>
        </div>

        <div className={`p-3.5 rounded-2xl border transition-all ${
          currentBatchLog && !isAllValid
            ? 'bg-amber-50/80 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-950 dark:text-amber-200'
            : currentBatchLog && isAllValid
            ? 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-300 dark:border-emerald-800 text-emerald-950 dark:text-emerald-200'
            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500'
        }`}>
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center font-bold text-xs">
              2
            </span>
            <div>
              <p className="font-bold text-xs">Tahap 2: Validasi Pratinjau</p>
              <p className="text-[11px] text-slate-500">Urutkan kronologis & periksa baris</p>
            </div>
          </div>
        </div>

        <div className={`p-3.5 rounded-2xl border transition-all ${
          currentBatchLog && isAllValid
            ? 'bg-indigo-50/80 dark:bg-indigo-950/40 border-indigo-300 dark:border-indigo-800 text-indigo-950 dark:text-indigo-200 shadow-xs'
            : 'bg-white dark:bg-slate-900 border-slate-200/80 dark:border-slate-800 text-slate-500'
        }`}>
          <div className="flex items-center gap-2.5">
            <span className="w-6 h-6 rounded-full bg-slate-900 dark:bg-slate-700 text-white flex items-center justify-center font-bold text-xs">
              3
            </span>
            <div>
              <p className="font-bold text-xs">Tahap 3: Atomic Commit</p>
              <p className="text-[11px] text-slate-500">Alokasi berurutan dalam 1 transaksi</p>
            </div>
          </div>
        </div>
      </div>

      {/* Rujukan Akta Terakhir Committed */}
      <div className="p-3.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/60 flex items-center justify-between text-xs">
        <div className="flex items-center gap-2.5">
          <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="text-slate-700 dark:text-slate-300">
            Waktu Akta Terakhir Committed:{' '}
            <strong className="font-mono tabular-nums text-slate-900 dark:text-slate-100">
              {lastCommittedTime ? formatDateTimeWIB(lastCommittedTime) : '2026-09-30 16:30 WIB'}
            </strong>
          </span>
        </div>
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Batas kuota: 20 akta per batch (BR-15)
        </span>
      </div>

      {/* Commit Result Modal */}
      {commitResult && (
        <Modal
          isOpen={Boolean(commitResult)}
          onClose={() => setCommitResult(null)}
          title={commitResult.success ? 'Commit Batch Berhasil!' : 'Batch Ditolak (All-or-Nothing)'}
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className={`p-4 rounded-xl border flex items-start gap-3.5 ${
              commitResult.success
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100'
            }`}>
              {commitResult.success ? (
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              ) : (
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0">
                  <XCircle className="w-5 h-5" />
                </div>
              )}
              <div>
                <h4 className="font-bold text-sm">
                  {commitResult.success ? 'Seluruh Akta Telah Masuk Ledger' : 'Pelanggaran Ditemukan'}
                </h4>
                <p className="text-xs mt-1 leading-relaxed">
                  {commitResult.message}
                </p>
              </div>
            </div>

            {commitResult.success && (
              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                  <span className="text-[10px] uppercase font-bold text-slate-500">Rentang No. Akta</span>
                  <p className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                    No. {commitResult.first_akta_no} s/d {commitResult.last_akta_no}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900">
                  <span className="text-[10px] uppercase font-bold text-slate-500">Rentang No. Repertorium</span>
                  <p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    Rep. {commitResult.first_repertorium_no} s/d {commitResult.last_repertorium_no}
                  </p>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2">
              <Button size="sm" variant="outline" onClick={() => setCommitResult(null)}>
                Tutup
              </Button>
              {commitResult.success && onNavigateToRepertorium && (
                <Button size="sm" variant="gradient" onClick={onNavigateToRepertorium}>
                  Buka Buku Repertorium
                </Button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {/* Tabs / Switcher */}
      {!currentBatchLog && (
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit text-xs font-medium border border-slate-200/70 dark:border-slate-700/60">
          <button
            onClick={() => setActiveTab('upload')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Unggah Berkas Excel/CSV
          </button>
          <button
            onClick={() => setActiveTab('inline')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeTab === 'inline'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
            }`}
          >
            Entri Spreadsheet Inline
          </button>
        </div>
      )}

      {/* Mode 1: Drag & Drop File Upload */}
      {activeTab === 'upload' && !currentBatchLog && (
        <div className="p-8 sm:p-12 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700/80 bg-white dark:bg-slate-900 text-center space-y-4 hover:border-sky-400 dark:hover:border-sky-500 transition-colors shadow-xs">
          <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-sky-50 to-indigo-50 dark:from-sky-950 dark:to-indigo-950 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto shadow-xs border border-sky-100 dark:border-sky-900/60">
            <UploadCloud className="w-7 h-7" />
          </div>
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 font-display">
              Tarik & Letakkan Berkas Batch Akta ke Sini
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-md mx-auto leading-relaxed">
              Mendukung berkas <strong>.xlsx</strong>, <strong>.xls</strong>, dan <strong>.csv</strong>. Sistem akan membaca kolom Tanggal Akta, Jam Akta, Nama Akta, Jenis Akta, dan Para Pihak.
            </p>
          </div>

          <div className="flex items-center justify-center gap-2 pt-2">
            <label className="inline-flex">
              <input
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                className="hidden"
                disabled={isProcessing}
              />
              <span className="px-5 py-2.5 bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white text-xs font-semibold rounded-xl cursor-pointer shadow-sm hover:shadow transition-all">
                {isProcessing ? 'Memproses Berkas...' : 'Pilih Berkas dari Komputer'}
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Mode 2: Inline Handsontable-like Grid */}
      {activeTab === 'inline' && !currentBatchLog && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden space-y-4 p-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 font-display">
                Entri Multi-Baris Langsung di Layar
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Isi baris akta secara simultan. Baris akan diurutkan secara kronologis otomatis.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={addInlineRow} icon={<Plus className="w-3.5 h-3.5" />}>
                Tambah Baris ({inlineRows.length}/20)
              </Button>
              <Button size="sm" variant="gradient" onClick={handleStageInlineRows} isLoading={isProcessing}>
                Kirim ke Pratinjau Validasi
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50 dark:bg-slate-950/60 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="p-2.5 w-10 text-center">#</th>
                  <th className="p-2.5 w-36">Tanggal</th>
                  <th className="p-2.5 w-28">Jam (WIB)</th>
                  <th className="p-2.5">Nama / Judul Akta</th>
                  <th className="p-2.5 w-44">Kategori</th>
                  <th className="p-2.5">Para Pihak</th>
                  <th className="p-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inlineRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-2.5 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                    <td className="p-1.5">
                      <input
                        type="date"
                        value={row.tanggal_akta}
                        onChange={(e) => updateInlineRow(idx, 'tanggal_akta', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="time"
                        value={row.jam_akta}
                        onChange={(e) => updateInlineRow(idx, 'jam_akta', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono"
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        placeholder="Judul akta..."
                        value={row.nama_akta}
                        onChange={(e) => updateInlineRow(idx, 'nama_akta', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        value={row.jenis_akta}
                        onChange={(e) => updateInlineRow(idx, 'jenis_akta', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      >
                        {DEFAULT_DEED_CATEGORIES.map(c => (
                          <option key={c.name} value={c.name}>{c.name}</option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        placeholder="Para penghadap..."
                        value={row.para_pihak}
                        onChange={(e) => updateInlineRow(idx, 'para_pihak', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <button
                        onClick={() => removeInlineRow(idx)}
                        disabled={inlineRows.length <= 1}
                        className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Stage 2 & 3: Staging & Validation Preview */}
      {currentBatchLog && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold text-xs text-sky-700 dark:text-sky-300">
                  {currentBatchLog.batch_code}
                </span>
                <span className="text-slate-400">·</span>
                <span className="text-xs text-slate-700 dark:text-slate-300">
                  Berkas: <strong>{currentBatchLog.filename}</strong> ({stagingRows.length} akta)
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Hasil Pratinjau: <strong className="text-emerald-600 dark:text-emerald-400">{validCount} Baris Lolos</strong>,{' '}
                <strong className={invalidCount > 0 ? 'text-rose-600 dark:text-rose-400' : 'text-slate-500'}>
                  {invalidCount} Baris Gagal
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                onClick={() => {
                  setCurrentBatchLog(null);
                  setStagingRows([]);
                }}
              >
                Muat Ulang / Batalkan
              </Button>
              <Button
                size="sm"
                variant="gradient"
                onClick={handleCommit}
                isLoading={isProcessing}
                disabled={!isAllValid}
                icon={<CheckCircle2 className="w-4 h-4" />}
              >
                Commit Batch ({stagingRows.length} Akta)
              </Button>
            </div>
          </div>

          {!isAllValid && (
            <AlertBanner
              type="error"
              title="Aturan All-or-Nothing Aktif (BR-08)"
              message="Terdapat baris yang melanggar aturan kronologis atau kelengkapan data. Tombol commit dinonaktifkan secara ketat untuk mencegah kegagalan parsial (partial commit)."
            />
          )}

          <div className="overflow-x-auto border border-slate-200/80 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="p-3 w-12 text-center">Baris</th>
                  <th className="p-3 w-28">Status</th>
                  <th className="p-3 w-36">Tanggal & Jam</th>
                  <th className="p-3">Nama Akta</th>
                  <th className="p-3">Para Pihak</th>
                  <th className="p-3">Keterangan Validasi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {stagingRows.map((row) => (
                  <tr
                    key={row.id}
                    className={
                      row.validation_status === 'VALID'
                        ? 'hover:bg-slate-50/50 dark:hover:bg-slate-800/20'
                        : 'bg-rose-50/40 dark:bg-rose-950/20'
                    }
                  >
                    <td className="p-3 text-center font-mono font-bold text-slate-400">
                      #{row.row_no}
                    </td>
                    <td className="p-3">
                      {row.validation_status === 'VALID' ? (
                        <span className="font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Lolos
                        </span>
                      ) : (
                        <span className="font-semibold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                          <XCircle className="w-3.5 h-3.5" /> Ditolak
                        </span>
                      )}
                    </td>
                    <td className="p-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {row.data.tanggal_akta} {row.data.jam_akta} WIB
                    </td>
                    <td className="p-3 font-medium text-slate-900 dark:text-slate-100">
                      {row.data.nama_akta}
                    </td>
                    <td className="p-3 text-slate-600 dark:text-slate-300 max-w-xs truncate">
                      {row.data.para_pihak}
                    </td>
                    <td className="p-3 font-mono text-[11px] text-rose-600 dark:text-rose-400">
                      {row.validation_message || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
