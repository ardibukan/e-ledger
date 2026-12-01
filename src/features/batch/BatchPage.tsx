import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import {
  parseExcelOrCsv,
  downloadSampleExcelTemplate,
  parseFidusiaExcel,
  downloadFidusiaExcelTemplate,
  exportBatchDeedsToExcel
} from '../../utils/excelParser';
import { createBatchStaging, commitBatch, fetchBatchCommittedDeeds } from '../../services/batchService';
import { fetchAuthoritativeCounterRepertorium } from '../../services/migrationService';
import { AktaInput, BatchLog, BatchStagingRow, BatchCommitResult, BentukDokumen, BatchClassificationMeta } from '../../types';
import {
  formatDateTimeWIB,
  getTodayDateString,
  formatDateToId,
  sanitizeAndValidateDate,
  sanitizeTime,
  formatDateIndoFull
} from '../../utils/dateFormatter';
// import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import {
  UploadCloud,
  FileSpreadsheet,
  CheckCircle2,
  XCircle,
  Download,
  Plus,
  Trash2,
  Clock,
  Sparkles,
  Calendar,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  Check,
  AlertCircle,
  ChevronDown,
} from 'lucide-react';
import { DASHBOARD_GROUP_LABELS, DICTIONARY_VERSION, ensureDictionarySynced, getActiveDictionarySync } from '../../services/dictionaryService';
import { classifyNotaryDeed } from '../../utils/classifier';


/**
 * Format string para pihak menjadi baris menurun setiap nama pihak / entitas
 */
function renderPartiesVertical(partiesText: string) {
  if (!partiesText || !partiesText.trim()) {
    return <span className="text-slate-400 italic text-xs">—</span>;
  }

  // Pecah berdasarkan newline (\n), titik koma (;), atau nomor awalan (misal: "1. ... 2. ...")
  let rawLines: string[] = [];
  if (partiesText.includes('\n')) {
    rawLines = partiesText.split('\n');
  } else if (partiesText.includes(';')) {
    rawLines = partiesText.split(';');
  } else {
    const matched = partiesText.split(/(?=\b\d+[\.\)])/g);
    rawLines = matched.length > 1 ? matched : [partiesText];
  }

  const cleaned = rawLines
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (cleaned.length === 0) {
    return <span className="text-slate-400 italic text-xs">—</span>;
  }

  return (
    <div className="flex flex-col gap-1.5 py-1 text-xs">
      {cleaned.map((line, idx) => {
        const isNumbered = /^\d+[\.\)]/.test(line);
        const isQq = /^(q\.?q\.?|qq)/i.test(line);
        const isApproval = /^(persetujuan|menyetujui)/i.test(line);
        return (
          <div
            key={idx}
            className={`flex items-start gap-1.5 leading-snug break-words ${isQq
              ? 'text-sky-700 dark:text-sky-300 font-semibold pl-3 text-[11px]'
              : isApproval
                ? 'text-amber-700 dark:text-amber-300 font-medium pl-3 text-[11px]'
                : isNumbered
                  ? 'text-slate-900 dark:text-slate-100 font-semibold'
                  : 'text-slate-700 dark:text-slate-300 pl-2'
              }`}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-slate-300 dark:bg-slate-600 mt-1.5 shrink-0" />
            <span className="break-words">{line}</span>
          </div>
        );
      })}
    </div>
  );
}

// function autoClassify(nama: string): string {
//   const lower = (nama || '').toLowerCase();
//   for (const cat of DEFAULT_DEED_CATEGORIES) {
//     if (cat.keywords.some(k => lower.includes(k))) {
//       return cat.name;
//     }
//   }
//   return 'Lainnya / Umum';
// }

/**
 * Inline Indonesian Date Input (dd-mm-yyyy) with strict calendar validation & sanitization
 */
const InlineDateIdInput: React.FC<{
  value: string;
  onChange: (iso: string) => void;
}> = ({ value, onChange }) => {
  const [text, setText] = useState<string>(() => formatDateToId(value));
  const nativeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setText(formatDateToId(value));
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^\d-]/g, '');
    if (raw.length === 2 && !raw.includes('-')) {
      raw = `${raw}-`;
    } else if (raw.length === 5 && raw.split('-').length === 2) {
      raw = `${raw}-`;
    }
    setText(raw);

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
    const sanitized = sanitizeAndValidateDate(text);
    setText(sanitized.ddMmYyyy);
    onChange(sanitized.iso);
  };

  return (
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 sm:px-2 shadow-2xs focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500/15 w-full min-w-[105px] sm:min-w-[125px]">
      <input
        type="text"
        placeholder="dd-mm-yyyy"
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        maxLength={10}
        className="w-full font-mono text-[11px] sm:text-xs text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none focus:ring-0 p-0 text-center sm:text-left"
        title="Format tanggal: dd-mm-yyyy"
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
        className="text-slate-400 hover:text-sky-600 p-0.5 cursor-pointer shrink-0 hidden sm:block"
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
  value: string;
  onChange: (val: string) => void;
}> = ({ value, onChange }) => {
  const [text, setText] = useState<string>(() => value || '09:00');

  useEffect(() => {
    setText(value || '09:00');
  }, [value]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value.replace(/[^\d:.]/g, '');
    if (raw.length === 2 && !raw.includes(':') && !raw.includes('.') && !e.target.value.endsWith(':') && !e.target.value.endsWith('.')) {
      raw = `${raw}:`;
    }
    setText(raw);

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
    <div className="flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-1.5 py-1 sm:px-2 shadow-2xs focus-within:border-sky-500 focus-within:ring-1 focus-within:ring-sky-500/15 w-full min-w-[70px] sm:min-w-[90px]">
      <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
      <input
        type="text"
        placeholder="09:00"
        value={text}
        onChange={handleChange}
        onBlur={handleBlur}
        maxLength={5}
        className="w-full font-mono text-[11px] sm:text-xs text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none focus:ring-0 p-0 text-center"
        title="Jam Akta (24 Jam WIB)"
      />
      <span className="text-[9px] sm:text-[10px] font-mono text-slate-400 font-semibold shrink-0 select-none">
        WIB
      </span>
    </div>
  );
};

export const BatchPage: React.FC<{ onNavigateToRepertorium?: () => void }> = ({ onNavigateToRepertorium }) => {
  const { currentUser, activeRole } = useAuth();
  const [activeTab, setActiveTab] = useState<'upload' | 'inline'>('upload');
  const [batchFormat, setBatchFormat] = useState<'standard' | 'fidusia'>('fidusia');

  const [expandedErrorRows, setExpandedErrorRows] = useState<Set<string>>(new Set());
  const [editingRowNo, setEditingRowNo] = useState<number | null>(null);

  const toggleErrorRow = (rowId: string) => {
    setExpandedErrorRows(prev => {
      const next = new Set(prev);
      next.has(rowId) ? next.delete(rowId) : next.add(rowId);
      return next;
    });
  };

  // Staging state
  const [currentBatchLog, setCurrentBatchLog] = useState<BatchLog | null>(null);
  const [stagingRows, setStagingRows] = useState<BatchStagingRow[]>([]);
  const [isAllValid, setIsAllValid] = useState<boolean>(false);
  const [validCount, setValidCount] = useState<number>(0);
  const [invalidCount, setInvalidCount] = useState<number>(0);

  // Pagination Tahap 2 (Validasi Pratinjau)
  const [previewPage, setPreviewPage] = useState<number>(1);
  const [previewPageSize, setPreviewPageSize] = useState<number>(10);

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
      jam_akta: '10:10',
      nama_akta: 'Jaminan Fidusia',
      jenis_akta: 'Peralihan Hak/Pertanahan',
      para_pihak: '1. Budi Darmawan\n2. Hj. Masitoh',
      sifat_akta: 'Jaminan Fidusia',
      bentuk_dokumen: 'Minuta'
    }
  ]);

  // Loading & Result States
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [commitResult, setCommitResult] = useState<BatchCommitResult | null>(null);
  const [lastCommittedTime, setLastCommittedTime] = useState<string | null>(null);
  const [isCounterLoading, setIsCounterLoading] = useState<boolean>(true);
  const [isCounterReady, setIsCounterReady] = useState<boolean>(false);
  const [counterError, setCounterError] = useState<string | null>(null);
  const [lastCommittedFilename, setLastCommittedFilename] = useState<string>('');

  const refreshLastTime = async () => {
    setIsCounterLoading(true);
    setIsCounterReady(false);
    setCounterError(null);
    try {
      const counter = await fetchAuthoritativeCounterRepertorium();
      setLastCommittedTime(counter.last_waktu_akta);
      setIsCounterReady(true);
    } catch (error) {
      console.error('Gagal memuat counter repertorium otoritatif:', error);
      setLastCommittedTime(null);
      setCounterError(error instanceof Error ? error.message : 'Counter Supabase tidak dapat dimuat.');
    } finally {
      setIsCounterLoading(false);
    }
  };

  useEffect(() => {
    let isActive = true;
    fetchAuthoritativeCounterRepertorium()
      .then((counter) => {
        if (!isActive) return;
        setLastCommittedTime(counter.last_waktu_akta);
        setIsCounterReady(true);
      })
      .catch((error) => {
        if (!isActive) return;
        console.error('Gagal memuat counter repertorium otoritatif:', error);
        setLastCommittedTime(null);
        setCounterError(error instanceof Error ? error.message : 'Counter Supabase tidak dapat dimuat.');
      })
      .finally(() => {
        if (isActive) setIsCounterLoading(false);
      });
    ensureDictionarySynced();

    return () => {
      isActive = false;
    };
  }, []);

  // Upload handler
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!isCounterReady || isCounterLoading) {
      alert(counterError || 'Tunggu sampai counter repertorium Supabase berhasil dimuat.');
      e.target.value = '';
      return;
    }

    setIsProcessing(true);
    setCommitResult(null);
    setEditingRowNo(null);

    try {
      let parsedRows: AktaInput[] = [];
      if (batchFormat === 'fidusia') {
        parsedRows = await parseFidusiaExcel(file);
      } else {
        parsedRows = await parseExcelOrCsv(file);
      }

      if (parsedRows.length === 0) {
        alert('File tidak memuat baris data akta yang valid.');
        setIsProcessing(false);
        return;
      }

      // Ensure all rows have auto-classified category and minuta document type
      const isFidusia = batchFormat === 'fidusia';
      const normalizedRows = parsedRows.map((row) => {
        const cls = row.classification
          ? { jenis_akta: row.jenis_akta, classification: row.classification }
          : buildRowClassification(row.nama_akta, isFidusia);
        return {
          ...row,
          jenis_akta: cls.jenis_akta,
          classification: cls.classification,
          bentuk_dokumen: (row.bentuk_dokumen || 'Minuta') as BentukDokumen,
          sifat_akta: row.sifat_akta || row.nama_akta,
        };
      });
      const staging = createBatchStaging(
        file.name,
        normalizedRows,
        currentUser.name,
        activeRole,
        undefined,
        {
          isFidusia,
          minIntervalMinutes: isFidusia ? 2 : 5
        }
      );
      setCurrentBatchLog(staging.batchLog);
      setStagingRows(staging.stagingRows);
      setIsAllValid(staging.validationReport.isAllValid);
      setValidCount(staging.validationReport.validCount);
      setInvalidCount(staging.validationReport.invalidCount);
      setPreviewPage(1);
    } catch (err: any) {
      alert(err?.message || 'Gagal membaca berkas Excel/CSV.');
    } finally {
      setIsProcessing(false);
      e.target.value = '';
    }
  };

  // Inline rows submission to staging
  const handleStageInlineRows = () => {
    if (!isCounterReady || isCounterLoading) {
      alert(counterError || 'Tunggu sampai counter repertorium Supabase berhasil dimuat.');
      return;
    }

    setIsProcessing(true);
    setCommitResult(null);
    setEditingRowNo(null);

    // Auto classify category from title and default to Minuta
    const isFidusia = batchFormat === 'fidusia';
    const preparedRows: AktaInput[] = inlineRows.map((row) => {
      const cls = buildRowClassification(row.nama_akta, isFidusia);
      return {
        ...row,
        jenis_akta: cls.jenis_akta,
        classification: cls.classification,
        bentuk_dokumen: 'Minuta',
        sifat_akta: (row.sifat_akta || row.nama_akta).trim(),
      };
    });

    const staging = createBatchStaging(
      'Entri_Langsung_Grid.xlsx',
      preparedRows,
      currentUser.name,
      activeRole,
      undefined,
      {
        isFidusia,
        minIntervalMinutes: isFidusia ? 2 : 5
      }
    );

    setCurrentBatchLog(staging.batchLog);
    setStagingRows(staging.stagingRows);
    setIsAllValid(staging.validationReport.isAllValid);
    setValidCount(staging.validationReport.validCount);
    setInvalidCount(staging.validationReport.invalidCount);
    setPreviewPage(1);
    setIsProcessing(false);
  };

  // Commit batch atomic
  const handleCommit = async () => {
    if (!currentBatchLog || !stagingRows.length) return;
    if (!isCounterReady || isCounterLoading) {
      alert(counterError || 'Commit memerlukan counter repertorium Supabase yang sudah terverifikasi.');
      return;
    }

    const outOfScopeRows = stagingRows.filter(
      (r) => r.data.classification?.status === 'OUT_OF_SCOPE'
    );
    if (outOfScopeRows.length > 0) {
      alert(
        `Commit ditolak: Terdapat ${outOfScopeRows.length} baris di luar kewenangan Notaris (Akta PPAT / Layanan Non-Akta). Silakan pilih kategori akta yang sah pada kolom Kategori sebelum commit.`
      );
      return;
    }

    setIsProcessing(true);

    const logToCommit = currentBatchLog;
    const result = await commitBatch(currentBatchLog, stagingRows, currentUser.name, activeRole);
    setIsProcessing(false);

    if (result.success) {
      // Pastikan data akta lengkap dari database
      if (!result.deeds || result.deeds.length === 0) {
        const fetchedDeeds = await fetchBatchCommittedDeeds(result.batch_id);
        result.deeds = fetchedDeeds;
      }
      setLastCommittedFilename(logToCommit.filename || 'Batch_Akta');
      setCurrentBatchLog(null);
      setStagingRows([]);
      setPreviewPage(1);
      await refreshLastTime();
    }

    setCommitResult(result);
  };

  const addInlineRow = () => {
    if (inlineRows.length >= 50) {
      alert('Batas maksimal batch adalah 50 akta (BR-15).');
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
        jenis_akta: '',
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

  const buildRowClassification = (
    namaAkta: string,
    isFidusiaMode: boolean
  ): { jenis_akta: string; classification: BatchClassificationMeta } => {
    const dict = getActiveDictionarySync();
    const res = classifyNotaryDeed(
      isFidusiaMode ? 'Akta Jaminan Fidusia' : namaAkta,
      dict
    );

    const resolvedJenis = res.category
      ? res.category.name
      : res.status === 'OUT_OF_SCOPE'
        ? res.outOfScopeReason === 'PPAT'
          ? 'Di Luar Kewenangan (Akta PPAT)'
          : 'Layanan Non-Akta'
        : 'Lainnya / Umum';

    return {
      jenis_akta: resolvedJenis,
      classification: {
        category_id: res.category?.id ?? null,
        dashboard_group: res.category?.dashboardGroup ?? 'OTHER',
        jenis_akta_snapshot: resolvedJenis,
        status: isFidusiaMode && res.category ? 'AUTO' : res.status,
        match_method: res.matchMethod,
        confidence: isFidusiaMode && res.category ? 100 : res.confidence,
        is_manual_override: false,
        alasan_koreksi: null,
        dictionary_version: DICTIONARY_VERSION
      },
    };
  };

  const handleStagingCategoryChange = (rowId: string, newCategoryName: string) => {
    const dict = getActiveDictionarySync();
    const matchedCat = dict.find((c) => c.name === newCategoryName);

    setStagingRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        return {
          ...row,
          data: {
            ...row.data,
            jenis_akta: newCategoryName,
            classification: {
              category_id: matchedCat?.id ?? null,
              dashboard_group: matchedCat ? matchedCat.dashboardGroup : 'OTHER',
              jenis_akta_snapshot: newCategoryName,
              status: 'MANUAL_OVERRIDE',
              match_method: 'MANUAL',
              confidence: 100,
              dictionary_version: DICTIONARY_VERSION,
              is_manual_override: true,
              alasan_koreksi: 'Penyesuaian kategori manual pada pratinjau batch',
            },
          },
        };
      })
    );
    setEditingRowNo(null);
  };

  // Mengembalikan kategori baris pratinjau ke hasil klasifikasi otomatis awal
  const handleResetStagingCategoryToAuto = (rowId: string) => {
    const isFidusiaMode = batchFormat === 'fidusia';

    setStagingRows((prev) =>
      prev.map((row) => {
        if (row.id !== rowId) return row;
        const autoCls = buildRowClassification(row.data.nama_akta, isFidusiaMode);
        return {
          ...row,
          data: {
            ...row.data,
            jenis_akta: autoCls.jenis_akta,
            classification: autoCls.classification,
          },
        };
      })
    );
    setEditingRowNo(null);
  };

  return (
    // <div className="space-y-6 max-w-6xl">
    <div className={`space-y-6 max-w-6xl p-6 rounded-3xl transition-colors duration-300 ${batchFormat === 'fidusia'
      ? 'bg-emerald-50/40 dark:bg-emerald-950/10 border border-emerald-100/80 dark:border-emerald-900/30'
      : 'bg-sky-50/40 dark:bg-sky-950/10 border border-sky-100/80 dark:border-sky-900/30'
      }`}>

      {/* Format Selector: Akta Standar vs Khusus Jaminan Fidusia */}
      {!currentBatchLog && (
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 rounded-2xl">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="inline-flex w-fit items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl text-xs font-semibold">
              <button
                type="button"
                onClick={() => setBatchFormat('fidusia')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer flex items-center gap-1.5 ${batchFormat === 'fidusia'
                  ? 'bg-emerald-600 text-white shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
              >
                <span>Jaminan Fidusia</span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-mono ${batchFormat === 'fidusia' ? 'bg-emerald-500 text-white' : 'bg-emerald-100 text-emerald-800'}`}>
                  2 Menit
                </span>
              </button>
              <button
                type="button"
                onClick={() => setBatchFormat('standard')}
                className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${batchFormat === 'standard'
                  ? 'bg-white dark:bg-slate-900 text-sky-700 dark:text-sky-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
                  }`}
              >
                Akta Umum
              </button>
            </div>
          </div>

          {batchFormat === 'fidusia' ? (
            <span className="text-[11px] text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-lg border border-emerald-200/70 dark:border-emerald-800/60 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
              Format khusus fidusia &middot; Struktur para pihak terbatas
            </span>
          ) : (
            <span className="text-[11px] text-slate-500 flex items-center gap-1 bg-sky-50 dark:bg-sky-950/40 px-2.5 py-1 rounded-lg border border-sky-200/70 dark:border-sky-800/60">
              <Clock className="w-3 h-3 text-sky-500" />
              Interval akta umum: minimal 5 menit (BR-05)
            </span>
          )}
        </div>
      )}

      {/* Title & Action Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          {/* Subtitle adaptif sesuai tab/format batch yang aktif */}
          <h2 className="text-2xl font-medium mb-3 transition-colors flex items-center gap-1.5">
            {batchFormat === 'fidusia' ? (
              <span className="text-emerald-600 dark:text-emerald-400">
                Jaminan Fidusia (Interval 2 Menit)
              </span>
            ) : (
              <span className="text-sky-600 dark:text-sky-400">
                Akta Umum (Interval Minimal 5 Menit)
              </span>
            )}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Mekanisme batch 3 tahap dengan jaminan <strong>Atomic Commit (All-or-Nothing)</strong> dengan nomor repertorium R- (BR-08).
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {batchFormat === 'fidusia' ? (
            <Button
              size="sm"
              variant="green"
              onClick={downloadFidusiaExcelTemplate}
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Unduh Template Fidusia
            </Button>
          ) : (
            <Button
              size="sm"
              variant="green"
              onClick={downloadSampleExcelTemplate}
              icon={<Download className="w-3.5 h-3.5" />}
            >
              Unduh Template Akta Umum
            </Button>
          )}
        </div>
      </div>

      {/* Process Stepper Header */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <div className={`p-3.5 rounded-2xl border transition-all ${!currentBatchLog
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

        <div className={`p-3.5 rounded-2xl border transition-all ${currentBatchLog && !isAllValid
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
              <p className="text-[11px] text-slate-500">Urutkan kronologis dan periksa baris</p>
            </div>
          </div>
        </div>

        <div className={`p-3.5 rounded-2xl border transition-all ${currentBatchLog && isAllValid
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
              {isCounterLoading
                ? 'Memuat counter Supabase...'
                : counterError
                  ? 'Counter Supabase tidak dapat diverifikasi'
                  : lastCommittedTime
                    ? formatDateTimeWIB(lastCommittedTime)
                    : 'Belum ada data pada counter'}
            </strong>
          </span>
        </div>
        {counterError && (
          <button
            type="button"
            className="text-[11px] font-semibold text-sky-600 hover:text-sky-700 dark:text-sky-400"
            onClick={() => void refreshLastTime()}
          >
            Coba lagi
          </button>
        )}
        <span className="text-[11px] text-slate-500 hidden sm:inline">
          Batas kuota: {batchFormat === 'fidusia' ? '100 akta (Khusus Fidusia)' : '100 akta per batch (BR-15)'} &middot; Jeda: {batchFormat === 'fidusia' ? '2m' : '5m'}
        </span>
      </div>

      {/* Commit Result Modal */}
      {commitResult && (
        <Modal
          isOpen={Boolean(commitResult)}
          onClose={() => setCommitResult(null)}
          title={commitResult.success ? 'Commit Batch Berhasil — Akta Tercatat di Database' : 'Batch Ditolak (All-or-Nothing)'}
          maxWidth={commitResult.success ? '4xl' : 'lg'}
        >
          <div className="space-y-4">
            {/* Action Bar Atas (Akses Cepat tanpa Scroll) */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {commitResult.success && (
                  <button
                    type="button"
                    onClick={() =>
                      exportBatchDeedsToExcel(
                        commitResult.batch_code,
                        lastCommittedFilename || 'Batch',
                        commitResult.deeds || []
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/30 hover:bg-emerald-100 dark:hover:bg-emerald-900/40 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Unduh Excel (.xlsx)
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button size="sm" variant="outline" onClick={() => setCommitResult(null)} className="h-8 text-xs">
                  Tutup
                </Button>
                {commitResult.success && onNavigateToRepertorium && (
                  <Button size="sm" variant="gradient" onClick={onNavigateToRepertorium} className="h-8 text-xs">
                    Buka Daftar Akta
                  </Button>
                )}
              </div>
            </div>

            {/* Banner Status Commit */}
            <div
              className={`p-4 rounded-xl border flex items-start gap-3.5 ${commitResult.success
                ? 'bg-emerald-50 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-800 text-emerald-950 dark:text-emerald-100'
                : 'bg-rose-50 dark:bg-rose-950/40 border-rose-200 dark:border-rose-800 text-rose-950 dark:text-rose-100'
                }`}
            >
              {commitResult.success ? (
                <div className="w-8 h-8 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-5 h-5" />
                </div>
              ) : (
                <div className="w-8 h-8 rounded-lg bg-rose-600 text-white flex items-center justify-center shrink-0 cursor-pointer">
                  <XCircle className="w-5 h-5" />
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="font-bold text-sm">
                    {commitResult.success ? 'Seluruh Akta Telah Masuk Ledger Database' : 'Pelanggaran Ditemukan'}
                  </h4>
                  {commitResult.success && (
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md uppercase tracking-wider ${commitResult.persistedTo === 'SUPABASE'
                        ? 'bg-emerald-200/80 text-emerald-900 dark:bg-emerald-900 dark:text-emerald-200'
                        : 'bg-amber-200/80 text-amber-900 dark:bg-amber-900 dark:text-amber-200'
                        }`}
                    >
                      {commitResult.persistedTo === 'SUPABASE' ? 'E-Ledger Database' : 'Engine Lokal'}
                    </span>
                  )}
                </div>
                <p className="text-xs mt-1 leading-relaxed">{commitResult.message}</p>
              </div>
            </div>

            {commitResult.success && (
              <>
                {/* Metrik Ringkasan Hasil Commit */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-center">
                    <span className="text-[10px] uppercase font-bold text-slate-500">Rentang No. Akta</span>
                    <p className="text-base sm:text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                      No. {commitResult.first_akta_no} s/d {commitResult.last_akta_no}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-center">
                    <span className="text-[10px] uppercase font-bold text-slate-500">Rentang No. Repertorium</span>
                    <p className="text-base sm:text-lg font-bold font-mono text-amber-600 dark:text-amber-400 mt-0.5">
                      R-{commitResult.first_repertorium_no} s/d R-{commitResult.last_repertorium_no}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 text-center">
                    <span className="text-[10px] uppercase font-bold text-slate-500">Total Akta Dicatat</span>
                    <p className="text-base sm:text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                      {commitResult.deeds?.length || commitResult.committed_count} Akta
                    </p>
                  </div>
                </div>

                {/* Header Tabel Preview */}
                <div className="pt-1">
                  <h5 className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                    Daftar Akta Tercatat Sesuai Database ({commitResult.deeds?.length || commitResult.committed_count} Akta)
                  </h5>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Nomor akta dan nomor repertorium resmi dialokasikan berurutan secara atomik.
                  </p>
                </div>

                {/* Tabel Preview Akta */}
                <div className="border border-slate-200/80 dark:border-slate-800 rounded-xl overflow-hidden shadow-2xs max-h-80 overflow-y-auto overflow-x-auto bg-white dark:bg-slate-900">
                  <table className="w-full text-xs text-left min-w-[850px] border-collapse">
                    <thead className="bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold sticky top-0 z-10 text-center">
                      <tr>
                        <th className="p-3 w-12">No</th>
                        <th className="p-3 w-24">No. Akta</th>
                        <th className="p-3 w-24">Tanggal</th>
                        <th className="p-3 min-w-[180px]">Nama Akta</th>
                        <th className="p-3 min-w-[240px]">Para Pihak</th>
                        <th className="p-3 w-20">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                      {commitResult.deeds && commitResult.deeds.length > 0 ? (
                        commitResult.deeds.map((deed, idx) => (
                          <tr key={deed.id || idx} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors">
                            {/* No Index */}
                            <td className="p-3 text-center font-mono font-bold text-slate-400 align-center">
                              #{idx + 1}
                            </td>

                            {/* Kolom Gabungan: No Akta & Repertorium */}
                            <td className="p-3 align-center whitespace-nowrap text-center">
                              <div className="flex flex-col items-center justify-center gap-0.5">
                                <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm">
                                  {deed.nomor_akta}
                                </span>
                                <span className="font-mono font-semibold text-amber-600 dark:text-amber-400 text-[11px]">
                                  R-{deed.nomor_repertorium}
                                </span>
                              </div>
                            </td>

                            {/* Tanggal & Waktu */}
                            <td className="p-3 font-mono text-[11px] text-slate-700 dark:text-slate-300 align-center whitespace-nowrap text-center">
                              <div className="font-semibold text-slate-800 dark:text-slate-200">
                                {formatDateIndoFull(deed.tanggal_akta)}
                              </div>
                              <div className="text-slate-500 mt-0.5">{deed.jam_akta || '09:00'} WIB</div>
                            </td>

                            {/* Nama Akta */}
                            <td className="p-3 font-medium text-slate-900 dark:text-slate-100 align-center text-center">
                              {deed.nama_akta}
                            </td>

                            {/* Para Pihak */}
                            <td className="p-3 text-slate-700 dark:text-slate-300 align-top text-left">
                              {renderPartiesVertical(deed.para_pihak)}
                            </td>

                            {/* Status */}
                            <td className="p-3 text-center align-center whitespace-nowrap">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                                <CheckCircle2 className="w-3 h-3" /> AKTIF
                              </span>
                            </td>
                          </tr>
                        ))
                      ) : (
                        <tr>
                          <td colSpan={6} className="p-6 text-center text-slate-400 italic">
                            Memuat daftar akta tersimpan...
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </Modal>
      )}

      {/* Tabs / Switcher */}
      {!currentBatchLog && (
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl w-fit text-xs font-medium border border-slate-200/70 dark:border-slate-700/60">
          <button
            onClick={() => setActiveTab('upload')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'upload'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
              }`}
          >
            Unggah Berkas Excel/CSV
          </button>
          <button
            onClick={() => setActiveTab('inline')}
            className={`px-3.5 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'inline'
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
        <div className={`p-8 rounded-2xl border-2 border-dashed bg-white dark:bg-slate-900 text-center space-y-4 transition-colors ${batchFormat === 'fidusia'
          ? 'border-emerald-300 dark:border-emerald-800 hover:border-emerald-500'
          : 'border-slate-200 dark:border-slate-800 hover:border-sky-400 dark:hover:border-sky-600'
          }`}>
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto shadow-xs ${batchFormat === 'fidusia'
            ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400'
            : 'bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400'
            }`}>
            <UploadCloud className="w-6 h-6" />
          </div>

          <div className="space-y-1.5 max-w-lg mx-auto">
            <h4 className="font-bold text-sm text-slate-900 dark:text-slate-100 flex items-center justify-center gap-2">
              <span>
                {batchFormat === 'fidusia'
                  ? 'Unggah Berkas Excel Khusus Jaminan Fidusia (.xlsx)'
                  : 'Pilih Berkas Excel (.xlsx, .xls) atau CSV'}
              </span>
              {batchFormat === 'fidusia' && (
                <span className="text-[10px] bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 px-2 py-0.5 rounded-full font-bold">
                  2 Menit / Akta
                </span>
              )}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {batchFormat === 'fidusia'
                ? 'Sistem membaca 12 kolom fidusia (Pihak 1 & Persetujuan, Pihak 2 & Persetujuan, qq Finance), menyaring teks KAPITAL, menggabungkan gelar, dan membentuk 2 pihak terstruktur otomatis.'
                : 'Sistem memvalidasi urutan kronologis antar-baris (minimal 5 menit) serta memvalidasi terhadap akta terakhir yang telah committed.'}
            </p>
          </div>

          <div className="pt-2">
            <label className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-white font-medium text-xs transition-colors cursor-pointer shadow-xs ${batchFormat === 'fidusia'
              ? 'bg-emerald-600 hover:bg-emerald-700'
              : 'bg-sky-600 hover:bg-sky-700'
              }`}>
              <FileSpreadsheet className="w-4 h-4" />
              <span>{batchFormat === 'fidusia' ? 'Telusuri Berkas Excel Fidusia' : 'Telusuri Berkas Excel'}</span>
              <input
                type="file"
                accept=".xlsx,.xls,.csv"
                onChange={handleFileUpload}
                disabled={isProcessing || isCounterLoading || !isCounterReady}
                className="hidden"
              />
            </label>
          </div>

          <p className="text-[11px] text-slate-400 pt-2">
            {batchFormat === 'fidusia'
              ? 'Format komparisi khusus: 1. Debitur (Pemberi Fidusia) & 2. Kreditur Kuasa q.q. Lembaga Pembiayaan'
              : 'Kategori akta akan otomatis terklasifikasi secara cerdas dari nama akta. Bentuk dokumen default Minuta.'}
          </p>
        </div>
      )}

      {/* Tab 2: Inline Spreadsheet Grid */}
      {!currentBatchLog && activeTab === 'inline' && (
        <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100 dark:border-slate-800">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Grid Entri Cepat Massal ({inlineRows.length} Akta)
              </span>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Kategori terklasifikasi otomatis dari judul. Format jam 24 WIB.
              </p>
            </div>
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <Button size="sm" variant="outline" onClick={addInlineRow} icon={<Plus className="w-3.5 h-3.5" />}>
                Tambah Baris
              </Button>
              <Button
                size="sm"
                variant="gradient"
                onClick={handleStageInlineRows}
                disabled={isProcessing || isCounterLoading || !isCounterReady}
                icon={<Sparkles className="w-3.5 h-3.5" />}
              >
                Proses ke Staging Validasi
              </Button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200/70 dark:border-slate-800 rounded-xl">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                <tr>
                  <th className="p-2 w-8 sm:w-10 text-center">#</th>
                  <th className="p-2 w-28 sm:w-36">Tanggal Akta</th>
                  <th className="p-2 w-20 sm:w-28">Jam WIB</th>
                  {/* Kolom Nama Akta & Para Pihak Diperkasus di HP */}
                  <th className="p-2 min-w-[140px] sm:min-w-[200px]">Nama / Judul Akta</th>
                  <th className="p-2 min-w-[160px] sm:min-w-[240px]">Para Pihak</th>
                  <th className="p-2 w-8 sm:w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {inlineRows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                    <td className="p-1.5 sm:p-2.5 text-center font-mono text-slate-400 font-bold text-xs">{idx + 1}</td>
                    <td className="p-1 sm:p-1.5">
                      <InlineDateIdInput
                        value={row.tanggal_akta}
                        onChange={(newVal) => updateInlineRow(idx, 'tanggal_akta', newVal)}
                      />
                    </td>
                    <td className="p-1 sm:p-1.5">
                      <InlineTimeInput
                        value={row.jam_akta}
                        onChange={(newJam) => updateInlineRow(idx, 'jam_akta', newJam)}
                      />
                    </td>

                    {/* Kolom Nama / Judul Akta */}
                    <td className="p-1 sm:p-1.5">
                      <input
                        type="text"
                        placeholder="Nama Akta..."
                        value={row.nama_akta}
                        onChange={(e) => updateInlineRow(idx, 'nama_akta', e.target.value)}
                        className="w-full px-1.5 py-1 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] sm:text-xs leading-tight focus:ring-1 focus:ring-sky-500"
                      />
                    </td>

                    {/* Kolom Para Pihak */}
                    <td className="p-1 sm:p-1.5">
                      <textarea
                        rows={3}
                        placeholder="1. Pihak I&#10;2. Pihak II..."
                        value={row.para_pihak}
                        onChange={(e) => updateInlineRow(idx, 'para_pihak', e.target.value)}
                        className="w-full px-1.5 py-1 sm:p-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-[11px] sm:text-xs font-mono leading-tight focus:rows-3 transition-all resize-y"
                      />
                    </td>

                    <td className="p-1 sm:p-1.5 text-center">
                      <button
                        onClick={() => removeInlineRow(idx)}
                        disabled={inlineRows.length <= 1}
                        className="p-1 sm:p-1.5 text-slate-400 hover:text-rose-600 disabled:opacity-30 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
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
        () => {
          const totalPreviewRows = stagingRows.length;
          const totalPreviewPages = Math.max(1, Math.ceil(totalPreviewRows / previewPageSize));
          const currentPreviewPage = Math.min(Math.max(1, previewPage), totalPreviewPages);
          const previewStartIndex = (currentPreviewPage - 1) * previewPageSize;
          const previewEndIndex = Math.min(previewStartIndex + previewPageSize, totalPreviewRows);
          const paginatedStagingRows = stagingRows.slice(previewStartIndex, previewEndIndex);
          const outOfScopeCount = stagingRows.filter(
            (r) => r.data.classification?.status === 'OUT_OF_SCOPE'
          ).length;
          const reviewCategoryCount = stagingRows.filter(
            (r) =>
              r.data.classification?.status === 'REVIEW' ||
              r.data.classification?.status === 'UNKNOWN'
          ).length;
          const canCommitBatch = isAllValid && outOfScopeCount === 0;
          const activeCategories = getActiveDictionarySync().filter((c) => c.isActive);

          return (
            <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden space-y-4 p-5 sm:p-6">
              {/* Header info & action buttons */}
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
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

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      setCurrentBatchLog(null);
                      setEditingRowNo(null);
                      setStagingRows([]);
                      setPreviewPage(1);
                    }}
                  >
                    Muat Ulang / Batalkan
                  </Button>
                  <Button
                    size="sm"
                    variant="gradient"
                    onClick={handleCommit}
                    isLoading={isProcessing}
                    disabled={!canCommitBatch || isCounterLoading || !isCounterReady}
                    icon={<CheckCircle2 className="w-4 h-4" />}
                  >
                    Commit Batch ({stagingRows.length} Akta)
                  </Button>
                </div>
              </div>

              {outOfScopeCount > 0 && (
                <AlertBanner
                  type="error"
                  title="Terdapat Dokumen Di Luar Kewenangan Notaris"
                  message={`${outOfScopeCount} baris terdeteksi sebagai Akta PPAT atau Layanan Non-Akta (Pasal 58 UUJN). Sesuaikan kategori pada tabel pratinjau sebelum melakukan commit.`}
                />
              )}

              {outOfScopeCount === 0 && reviewCategoryCount > 0 && (
                <AlertBanner
                  type="warning"
                  title="Konfirmasi Klasifikasi Kategori"
                  message={`${reviewCategoryCount} baris berstatus "Perlu Tinjauan" atau "Tidak Dikenali". Pastikan kategori sudah sesuai atau klik badge kategori untuk mengubahnya sebelum commit.`}
                />
              )}

              {!isAllValid && (
                <AlertBanner
                  type="error"
                  title="Aturan All-or-Nothing Aktif (BR-08)"
                  message="Terdapat baris yang melanggar aturan kronologis atau kelengkapan data. Tombol commit dinonaktifkan untuk mencegah kegagalan parsial (partial commit)."
                />
              )}

              <div className="-mx-4 sm:mx-0 overflow-x-auto border-y sm:border border-slate-200/80 dark:border-slate-800 sm:rounded-xl shadow-2xs bg-white dark:bg-slate-900">
                <table className="w-full min-w-[940px] text-xs text-center border-collapse">
                  <thead className="bg-slate-50/90 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold sticky top-0 z-10">
                    <tr>
                      <th className="p-3.5 w-14 min-w-[56px]">Baris</th>
                      <th className="p-3.5 w-28 min-w-[110px]">Status</th>
                      <th className="p-3.5 w-44 min-w-[160px]">Tanggal dan Jam</th>
                      <th className="p-3.5 min-w-[200px]">Nama Akta</th>
                      <th className="p-3.5 min-w-[200px]">Kategori</th>
                      <th className="p-3.5 min-w-[240px]">Para Pihak</th>
                      <th className="p-3.5 min-w-[190px] max-w-[280px]">Keterangan Validasi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {paginatedStagingRows.map((row) => (
                      <tr
                        key={row.id}
                        className={
                          row.validation_status === 'VALID'
                            ? 'hover:bg-slate-50/60 dark:hover:bg-slate-800/30 transition-colors'
                            : 'bg-rose-50/40 dark:bg-rose-950/20 hover:bg-rose-50/60 transition-colors'
                        }
                      >
                        <td className="p-3.5 text-center font-mono font-bold text-slate-400 align-middle">
                          #{row.row_no}
                        </td>
                        <td className="p-3.5 align-middle whitespace-nowrap">
                          {row.validation_status === 'VALID' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Lolos
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold bg-rose-100 text-rose-800 dark:bg-rose-950/70 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
                              <XCircle className="w-3.5 h-3.5" /> Ditolak
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                          <div className="flex flex-col gap-0.5 text-center">
                            {/* <span>{formatDateToId(row.data.tanggal_akta)}</span> */}
                            <span>{formatDateIndoFull(row.data.tanggal_akta)}</span>
                            <span className="text-xs text-slate-500 dark:text-slate-400">
                              {row.data.jam_akta} WIB
                            </span>
                          </div>
                        </td>
                        <td className="p-3.5 font-medium text-slate-900 dark:text-slate-100">
                          {row.data.nama_akta}
                        </td>
                        <td className="p-3.5 align-middle text-center">
                          {(() => {
                            const cls = row.data.classification;
                            const status = cls?.status ?? 'AUTO';
                            const isManual = Boolean(cls?.is_manual_override);
                            const isResolvedBadge =
                              (status === 'AUTO' || status === 'MANUAL_OVERRIDE') &&
                              editingRowNo !== row.row_no;

                            if (isResolvedBadge) {
                              return (
                                <div className="flex flex-col items-center gap-0.5">
                                  <button
                                    type="button"
                                    onClick={() => setEditingRowNo(row.row_no)}
                                    title="Klik untuk mengoreksi kategori"
                                    className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer transition-colors ${isManual
                                      ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60 hover:bg-indigo-100/70'
                                      : 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200/60 dark:border-sky-800/60 hover:bg-sky-100/70'
                                      }`}
                                  >
                                    {row.data.jenis_akta}
                                  </button>

                                  {cls?.dashboard_group && cls.dashboard_group !== 'OTHER' && (
                                    <span className="text-[10px] text-slate-400">
                                      {DASHBOARD_GROUP_LABELS[cls.dashboard_group]}
                                    </span>
                                  )}

                                  {isManual && (
                                    <div className="flex items-center justify-center gap-1 text-[10px]">
                                      <span className="text-indigo-500 dark:text-indigo-400 font-medium">
                                        Manual
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleResetStagingCategoryToAuto(row.id)}
                                        className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                                      >
                                        (Reset Auto)
                                      </button>
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            return (
                              <div className="space-y-1">
                                <select
                                  value={row.data.jenis_akta}
                                  autoFocus={editingRowNo === row.row_no}
                                  onChange={(e) => handleStagingCategoryChange(row.id, e.target.value)}
                                  className={`w-full px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer focus:outline-none ${status === 'OUT_OF_SCOPE'
                                    ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                                    : status === 'REVIEW' || status === 'UNKNOWN'
                                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                                      : 'border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                                    }`}
                                >
                                  {status === 'OUT_OF_SCOPE' && (
                                    <option value={row.data.jenis_akta} disabled>
                                      {row.data.jenis_akta} (Pilih Kategori Sah)
                                    </option>
                                  )}
                                  <option value="Lainnya / Umum">Lainnya / Umum (Manual)</option>
                                  {activeCategories.map((cat) => (
                                    <option key={cat.id} value={cat.name}>
                                      {cat.name}
                                    </option>
                                  ))}
                                </select>

                                <div className="flex items-center justify-center gap-2">
                                  <p className="text-[10px] text-amber-600 dark:text-amber-400 text-center">
                                    {editingRowNo === row.row_no && (status === 'AUTO' || status === 'MANUAL_OVERRIDE')
                                      ? 'Pilih kategori pengganti'
                                      : status === 'REVIEW'
                                        ? 'Perlu tinjauan'
                                        : status === 'OUT_OF_SCOPE'
                                          ? 'Di luar kewenangan'
                                          : 'Tidak dikenali'}
                                  </p>
                                  {isManual && (
                                    <button
                                      type="button"
                                      onClick={() => handleResetStagingCategoryToAuto(row.id)}
                                      className="text-[10px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                                    >
                                      Reset Auto
                                    </button>
                                  )}
                                  {editingRowNo === row.row_no && (status === 'AUTO' || status === 'MANUAL_OVERRIDE') && (
                                    <button
                                      type="button"
                                      onClick={() => setEditingRowNo(null)}
                                      className="text-[10px] text-slate-500 hover:text-slate-700 dark:text-slate-400 underline cursor-pointer"
                                    >
                                      Batal
                                    </button>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="p-3.5 text-slate-700 dark:text-slate-300 align-top text-left">
                          {renderPartiesVertical(row.data.para_pihak)}
                        </td>
                        <td className="p-3.5 align-middle">
                          {row.validation_status === 'VALID' ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-400 dark:border-emerald-800/60 text-[11px] font-semibold whitespace-nowrap">
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              Tervalidasi
                            </span>
                          ) : (
                            <div className="min-w-[130px] max-w-[260px]">
                              <button
                                type="button"
                                onClick={() => toggleErrorRow(String(row.id))}
                                aria-expanded={expandedErrorRows.has(String(row.id))}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-400 dark:border-rose-800/60 text-[11px] font-semibold hover:bg-rose-100 dark:hover:bg-rose-900/50 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                                Tidak Valid
                                <ChevronDown
                                  className={`w-3 h-3 transition-transform duration-200 ${expandedErrorRows.has(String(row.id)) ? 'rotate-180' : ''
                                    }`}
                                />
                              </button>

                              <div
                                className={`grid transition-all duration-300 ease-in-out ${expandedErrorRows.has(String(row.id))
                                  ? 'grid-rows-[1fr] opacity-100 mt-2'
                                  : 'grid-rows-[0fr] opacity-0'
                                  }`}
                              >
                                <div className="overflow-hidden">
                                  <div className="rounded-lg border border-rose-200 dark:border-rose-800/60 bg-rose-50 dark:bg-rose-950/40 p-2.5">
                                    <p className="text-[11px] leading-relaxed text-rose-700 dark:text-rose-300 break-words">
                                      {row.validation_message || 'Terjadi pelanggaran interval atau kronologi akta.'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {/* Kontrol Pagination Tahap 2 */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 text-xs">
                <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
                  <span>
                    Menampilkan <strong className="text-slate-900 dark:text-slate-100">{previewStartIndex + 1}</strong> –{' '}
                    <strong className="text-slate-900 dark:text-slate-100">{previewEndIndex}</strong> dari{' '}
                    <strong className="text-slate-900 dark:text-slate-100">{totalPreviewRows}</strong> akta
                  </span>

                  <div className="flex items-center gap-1.5 pl-2 border-l border-slate-200 dark:border-slate-800">
                    <span className="text-[11px] text-slate-500">Tampilkan:</span>
                    <select
                      value={previewPageSize}
                      onChange={(e) => {
                        setPreviewPageSize(Number(e.target.value));
                        setPreviewPage(1);
                      }}
                      className="h-7 px-2 text-xs rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-800 dark:text-slate-200 focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
                    >
                      <option value={5}>5 baris</option>
                      <option value={10}>10 baris</option>
                      <option value={20}>20 baris</option>
                      <option value={50}>50 baris</option>
                    </select>
                  </div>
                </div>

                <div className="flex items-center gap-1 self-center sm:self-auto">
                  <button
                    type="button"
                    onClick={() => setPreviewPage(1)}
                    disabled={currentPreviewPage <= 1}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Halaman Pertama"
                  >
                    <ChevronsLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPage((prev) => Math.max(1, prev - 1))}
                    disabled={currentPreviewPage <= 1}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium cursor-pointer"
                    title="Halaman Sebelumnya"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Sebelumnya</span>
                  </button>

                  <div className="px-3 py-1 text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Hal {currentPreviewPage} / {totalPreviewPages}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPreviewPage((prev) => Math.min(totalPreviewPages, prev + 1))}
                    disabled={currentPreviewPage >= totalPreviewPages}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors text-xs font-medium cursor-pointer"
                    title="Halaman Berikutnya"
                  >
                    <span className="hidden sm:inline">Berikutnya</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPreviewPage(totalPreviewPages)}
                    disabled={currentPreviewPage >= totalPreviewPages}
                    className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    title="Halaman Terakhir"
                  >
                    <ChevronsRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
    </div>
  );
};