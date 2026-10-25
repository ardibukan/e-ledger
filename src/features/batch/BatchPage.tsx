import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { parseExcelOrCsv, downloadSampleExcelTemplate } from '../../utils/excelParser';
import { createBatchStaging, commitBatch } from '../../services/batchService';
import { getStoredCounterRepertorium } from '../../services/migrationService';
import { AktaInput, BatchLog, BatchStagingRow, BatchCommitResult, BentukDokumen } from '../../types';
import {
  formatDateIndoFull,
  formatDateTimeWIB,
  getTodayDateString,
  formatDateToId,
  parseDateIdToIso,
  sanitizeAndValidateDate,
  sanitizeTime
} from '../../utils/dateFormatter';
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
  Sparkles,
  Calendar
} from 'lucide-react';

function autoClassify(nama: string): string {
  const lower = (nama || '').toLowerCase();
  for (const cat of DEFAULT_DEED_CATEGORIES) {
    if (cat.keywords.some(k => lower.includes(k))) {
      return cat.name;
    }
  }
  return 'Lainnya / Umum';
}

/**
 * Inline Indonesian Date Input (dd-mm-yyyy) with strict calendar validation & sanitization
 */
const InlineDateIdInput: React.FC<{
  value: string; // ISO yyyy-mm-dd
  onChange: (iso: string) => void;
}> = ({ value, onChange }) => {
  const [text, setText] = useState<string>(() => formatDateToId(value));
  const nativeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(formatDateToId(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^\d-]/g, '');
    
    // Auto insert hyphen when user types digits sequentially
    if (raw.length === 2 && !raw.includes('-')) {
      raw = `${raw}-`;
    } else if (raw.length === 5 && raw.split('-').length === 2) {
      raw = `${raw}-`;
    }
    
    setText(raw);

    // If complete 10 chars (dd-mm-yyyy) or 8 continuous digits, sanitize & validate
    if (raw.length === 10 || /^\d{8}$/.test(raw.replace(/-/g, ''))) {
      const sanitized = sanitizeAndValidateDate(raw);
      if (sanitized.isValid) {
        onChange(sanitized.iso);
      }
    }
  };

  const handleBlur = () => {
    if (!text.trim()) {
      setText(formatDateToId(value));
      return;
    }
    // Strict sanitization: returns guaranteed valid day, month, and year
    const sanitized = sanitizeAndValidateDate(text);
    setText(sanitized.ddMmYyyy);
    onChange(sanitized.iso);
  };

  return (
    <div className="flex items-center rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 shadow-2xs focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/15">
      <input
        type="text"
        placeholder="dd-mm-yyyy"
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        maxLength={10}
        className="w-full font-mono text-xs text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none focus:ring-0"
        title="Format tanggal: dd-mm-yyyy (Otomatis divalidasi & disanitasi)"
      />
      <input
        ref={nativeRef}
        type="date"
        value={value}
        onChange={(e) => {
          if (e.target.value) {
            const sanitized = sanitizeAndValidateDate(e.target.value);
            onChange(sanitized.iso);
            setText(sanitized.ddMmYyyy);
          }
        }}
        className="sr-only"
        tabIndex={-1}
      />
      <button
        type="button"
        onClick={() => {
          try {
            if (nativeRef.current && typeof (nativeRef.current as any).showPicker === 'function') {
              (nativeRef.current as any).showPicker();
            } else {
              nativeRef.current?.focus();
            }
          } catch {
            nativeRef.current?.click();
          }
        }}
        className="text-slate-400 hover:text-sky-600 p-0.5 cursor-pointer shrink-0"
        title="Pilih kalender"
      >
        <Calendar className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

/**
 * Direct Inline Time Input field without popover
 * Fast, pure keyboard input with automatic colon formatting and sanitization (00:00 - 23:59)
 */
const InlineTimeInput: React.FC<{
  value: string; // "HH:mm"
  onChange: (val: string) => void;
}> = ({ value, onChange }) => {
  const [text, setText] = useState<string>(() => value || '09:00');

  useEffect(() => {
    setText(value || '09:00');
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^\d:.]/g, '');
    
    // Auto insert colon after 2 digits if typing pure numbers
    if (raw.length === 2 && !raw.includes(':') && !raw.includes('.') && !e.target.value.endsWith(':') && !e.target.value.endsWith('.')) {
      raw = `${raw}:`;
    }
    
    setText(raw);

    // If complete 5 chars (HH:mm or HH.mm), sanitize and update
    if (/^\d{2}[:.]\d{2}$/.test(raw)) {
      const sanitized = sanitizeTime(raw);
      onChange(sanitized.formatted);
    }
  };

  const handleBlur = () => {
    const sanitized = sanitizeTime(text);
    setText(sanitized.formatted);
    onChange(sanitized.formatted);
  };

  return (
    <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 shadow-2xs focus-within:border-sky-500 focus-within:ring-2 focus-within:ring-sky-500/15">
      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
      <input
        type="text"
        placeholder="09:00"
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        maxLength={5}
        className="w-full font-mono text-xs text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none focus:ring-0"
        title="Jam Akta (24 Jam WIB, format HH:mm)"
      />
      <span className="text-[10px] font-mono text-slate-400 font-semibold shrink-0 select-none">WIB</span>
    </div>
  );
};

export const BatchPage: React.FC<{ onNavigateToRepertorium?: () => void }> = ({ onNavigateToRepertorium }) => {
  const { currentUser, activeRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'upload' | 'inline'>('upload');

  // Staging state
  const [currentBatchLog, setCurrentBatchLog] = useState<BatchLog | null>(null);
  const [stagingRows, setStagingRows] = useState<BatchStagingRow[]>([]);
  const [isAllValid, setIsAllValid] = useState<boolean>(false);
  const [validCount, setValidCount] = useState<number>(0);
  const [invalidCount, setInvalidCount] = useState<number>(0);

  // Inline rows editor state (Without manual Kategori, Bentuk Dokumen, or Sifat Akta)
  const [inlineRows, setInlineRows] = useState<AktaInput[]>([
    {
      tanggal_akta: getTodayDateString(),
      jam_akta: '10:00',
      nama_akta: 'Akta Pendirian PT Citra Cirebon Gemilang',
      jenis_akta: 'Badan Usaha/Organisasi',
      para_pihak: '1. Tuan Rahmat Santoso\nNyonya Farida\nq.q. PT. CITRA GEMILANG',
      sifat_akta: 'Akta Pendirian PT Citra Cirebon Gemilang',
      bentuk_dokumen: 'Minuta'
    },
    {
      tanggal_akta: getTodayDateString(),
      jam_akta: '10:20',
      nama_akta: 'Akta Jual Beli Tanah Pekarangan No. 5',
      jenis_akta: 'Peralihan Hak/Pertanahan',
      para_pihak: '1. Budi Darmawan\n2. Hj. Masitoh',
      sifat_akta: 'Akta Jual Beli Tanah Pekarangan No. 5',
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

      // Ensure all rows have auto-classified category and minuta document type
      const normalizedRows = parsedRows.map(row => ({
        ...row,
        jenis_akta: row.jenis_akta || autoClassify(row.nama_akta),
        bentuk_dokumen: (row.bentuk_dokumen || 'Minuta') as BentukDokumen,
        sifat_akta: row.sifat_akta || row.nama_akta
      }));

      const staging = createBatchStaging(file.name, normalizedRows, currentUser.name, activeRole);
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

    // Auto classify category from title and default to Minuta
    const preparedRows: AktaInput[] = inlineRows.map(row => ({
      ...row,
      jenis_akta: autoClassify(row.nama_akta),
      bentuk_dokumen: 'Minuta',
      sifat_akta: (row.sifat_akta || row.nama_akta).trim()
    }));

    const staging = createBatchStaging('Entri_Langsung_Grid.xlsx', preparedRows, currentUser.name, activeRole);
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
            Mekanisme batch 3 tahap dengan jaminan <strong>Atomic Commit (All-or-Nothing)</strong> dengan nomor repertorium R- (BR-08).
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
              <p className="text-[11px] text-slate-500">Unggah berkas / isi tabel spreadsheet</p>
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
              <p className="text-[11px] text-slate-500">Urutkan kronologis &amp; periksa baris</p>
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
              <div className="flex-1">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="font-bold text-sm">
                    {commitResult.success ? 'Seluruh Akta Telah Masuk Ledger' : 'Pelanggaran Ditemukan'}
                  </h4>
                  {commitResult.success && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${
                        commitResult.persistedTo === 'SUPABASE'
                          ? 'bg-emerald-200/80 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200'
                          : 'bg-amber-200/80 text-amber-900 dark:bg-amber-900 dark:text-amber-200'
                      }`}
                    >
                      {commitResult.persistedTo === 'SUPABASE' ? 'Supabase Cloud' : 'Engine Lokal'}
                    </span>
                  )}
                </div>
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
                    R-{commitResult.first_repertorium_no} s/d R-{commitResult.last_repertorium_no}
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
            Entri Spreadsheet Langsung
          </button>
        </div>
      )}

      {/* Tab 1: Upload Excel/CSV */}
      {!currentBatchLog && activeTab === 'upload' && (
        <div className="p-8 rounded-2xl border-2 border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-center space-y-4 hover:border-sky-400 dark:hover:border-sky-600 transition-colors">
          <div className="w-12 h-12 rounded-2xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center mx-auto shadow-xs">
            <UploadCloud className="w-6 h-6" />
          </div>

          <div className="space-y-1 max-w-md mx-auto">
            <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100">
              Pilih Berkas Excel (.xlsx, .xls) atau CSV
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sistem akan memvalidasi urutan kronologis antar-baris serta memvalidasi terhadap akta terakhir yang telah committed.
            </p>
          </div>

          <div className="pt-2">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-sky-600 text-white font-medium text-xs hover:bg-sky-700 transition-colors cursor-pointer shadow-xs">
              <FileSpreadsheet className="w-4 h-4" />
              <span>Telusuri Berkas Excel</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                disabled={isProcessing}
                className="hidden"
              />
            </label>
          </div>

          <p className="text-[11px] text-slate-400 pt-2">
            Kategori akta akan otomatis terklasifikasi secara cerdas dari nama akta. Bentuk dokumen default Minuta.
          </p>
        </div>
      )}

      {/* Tab 2: Inline Spreadsheet Grid */}
      {!currentBatchLog && activeTab === 'inline' && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Grid Entri Cepat Massal ({inlineRows.length} Akta)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Kategori terklasifikasi otomatis dari judul. Format jam 24 WIB.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={addInlineRow} icon={<Plus className="w-3.5 h-3.5" />}>
                Tambah Baris
              </Button>
              <Button size="sm" variant="gradient" onClick={handleStageInlineRows} icon={<Sparkles className="w-3.5 h-3.5" />}>
                Proses ke Staging Validasi
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200/70 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="p-2.5 w-10 text-center">#</th>
                  <th className="p-2.5 w-44">Tanggal Akta (dd-mm-yyyy)</th>
                  <th className="p-2.5 w-36">Jam Akta (24 Jam WIB)</th>
                  <th className="p-2.5">Nama / Judul Akta</th>
                  <th className="p-2.5 min-w-[280px]">Para Pihak</th>
                  <th className="p-2.5 w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inlineRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-2.5 text-center font-mono text-slate-400 font-bold">{idx + 1}</td>
                    <td className="p-1.5">
                      <InlineDateIdInput
                        value={row.tanggal_akta}
                        onChange={(newVal) => updateInlineRow(idx, 'tanggal_akta', newVal)}
                      />
                    </td>
                    <td className="p-1.5">
                      <InlineTimeInput
                        value={row.jam_akta}
                        onChange={(newJam) => updateInlineRow(idx, 'jam_akta', newJam)}
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        placeholder="Contoh: Akta Jual Beli Tanah..."
                        value={row.nama_akta}
                        onChange={(e) => updateInlineRow(idx, 'nama_akta', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs"
                      />
                    </td>
                    <td className="p-1.5">
                      <textarea
                        rows={2}
                        placeholder="1. Pihak Penjual&#10;2. Pihak Pembeli..."
                        value={row.para_pihak}
                        onChange={(e) => updateInlineRow(idx, 'para_pihak', e.target.value)}
                        className="w-full p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-mono leading-tight"
                      />
                    </td>
                    <td className="p-1.5 text-center">
                      <button
                        onClick={() => removeInlineRow(idx)}
                        disabled={inlineRows.length <= 1}
                        className="p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        title="Hapus baris"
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
                  <th className="p-3 w-36">Tanggal &amp; Jam (24 Jam)</th>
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
                      {formatDateToId(row.data.tanggal_akta)} {row.data.jam_akta} WIB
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