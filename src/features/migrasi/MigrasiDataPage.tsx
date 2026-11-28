import React, { useState, useEffect, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import {
  getStoredCounterRepertorium,
  saveStoredCounterRepertorium,
  getStoredMonthlyCounters,
  saveStoredMonthlyCounters,
  fetchTrueCounterRepertorium,
  fetchTrueMonthlyCounters,
  resetLocalMirrorToZero,
  parsePhysicalDeedFile,
  commitPhysicalDeedMigration,
  generatePhysicalDeedTemplateBlob,
  PhysicalDeedMigrationRow,
  MigrationParseResult
} from '../../services/migrationService';
import { fetchDeedCount } from '../../services/aktaService';
import { getSupabaseClient } from '../../core/supabase/client';
import { formatDateTimeWIB, formatDateToId } from '../../utils/dateFormatter';
import {
  INITIAL_MIGRATION_BASELINE,
  MOCK_SEPTEMBER_2026_DEEDS
} from '../../core/config/constants';
import {
  Database,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  FileSpreadsheet,
  UploadCloud,
  Download,
  FileCheck2,
  Check,
  Trash2
} from 'lucide-react';
import { Modal } from '../../components/ui/Modal';

import {
  DASHBOARD_GROUP_LABELS,
  ensureDictionarySynced,
  getActiveDictionarySync,
} from '../../services/dictionaryService';
import { classifyNotaryDeed } from '../../utils/classifier';

type PendingAction = 'reset' | 'baseline' | 'mock';

export const MigrasiDataPage: React.FC = () => {
  const { currentUser, activeRole } = useAuth();
  const { status: supabaseStatus, openConfigModal } = useSupabaseConfig();
  const [repCounter, setRepCounter] = useState(getStoredCounterRepertorium());
  const [monthlyCounters, setMonthlyCounters] = useState(getStoredMonthlyCounters());
  const [deedsCount, setDeedsCount] = useState(0);

  // File upload & parsing state
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isParsing, setIsParsing] = useState(false);
  const [parseResult, setParseResult] = useState<MigrationParseResult | null>(null);
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [tableFilter, setTableFilter] = useState<'ALL' | 'VALID' | 'INVALID'>('ALL');
  const [isCommitting, setIsCommitting] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error' | 'warning'; message: string } | null>(null);

  const [editingRowNo, setEditingRowNo] = useState<number | null>(null);

  const [resetDebug, setResetDebug] = useState<{
    action: string;
    stage: string;
    status: 'running' | 'success' | 'error' | 'cancelled';
    detail: string;
  } | null>(null);

  useEffect(() => {
    ensureDictionarySynced();
  }, []);

  // Handler untuk mengubah sub-kategori baris tertentu di tabel pratinjau
  const handleRowCategoryChange = (rowNo: number, newCategoryName: string) => {
    if (!parseResult) return;

    const dict = getActiveDictionarySync();
    const matchedCat = dict.find((c) => c.name === newCategoryName);

    const updatedRows = parseResult.rows.map((row) => {
      if (row.rowNo !== rowNo) return row;
      const isResolvedWarning = row.validationStatus === 'WARNING';
      return {
        ...row,
        jenis_akta: newCategoryName,
        classificationStatus: 'AUTO' as const,
        outOfScopeReason: undefined,
        dashboardGroup: matchedCat ? matchedCat.dashboardGroup : ('OTHER' as const),
        matchedCategoryId: matchedCat?.id ?? null,
        matchMethod: 'NONE' as const,
        confidence: 100,
        isManualOverride: true,
        alasanKoreksi: 'Penyesuaian kategori manual pada pratinjau migrasi',
        validationStatus: isResolvedWarning ? ('VALID' as const) : row.validationStatus,
        validationMessage: isResolvedWarning ? undefined : row.validationMessage,
      };
    });

    setParseResult({
      ...parseResult,
      rows: updatedRows,
      validCount: updatedRows.filter((r) => r.validationStatus === 'VALID').length,
      invalidCount: updatedRows.filter((r) => r.validationStatus === 'INVALID').length,
    });
    setEditingRowNo(null);
  };

  // Mengembalikan baris ke hasil klasifikasi otomatis awal
  const handleResetRowCategoryToAuto = (rowNo: number) => {
    if (!parseResult) return;

    const dict = getActiveDictionarySync();

    const updatedRows = parseResult.rows.map((row) => {
      if (row.rowNo !== rowNo) return row;

      const classResult = classifyNotaryDeed(row.nama_akta, dict);
      const resolvedCategory = classResult.category;
      const resolvedJenisAkta = resolvedCategory
        ? resolvedCategory.name
        : classResult.status === 'OUT_OF_SCOPE'
          ? classResult.outOfScopeReason === 'PPAT'
            ? 'Di Luar Kewenangan (Akta PPAT)'
            : 'Layanan Non-Akta'
          : 'Lainnya / Umum';

      // Kembalikan status WARNING jika baris ini memang OUT_OF_SCOPE dan tidak punya error INVALID lain
      const isOutOfScope = classResult.status === 'OUT_OF_SCOPE';
      const outOfScopeMsg =
        classResult.outOfScopeReason === 'PPAT'
          ? 'Terdeteksi Akta PPAT (di luar Repertorium Notaris)'
          : 'Terdeteksi Layanan Non-Akta (Pasal 58 UUJN)';

      return {
        ...row,
        jenis_akta: resolvedJenisAkta,
        classificationStatus: classResult.status,
        outOfScopeReason: classResult.outOfScopeReason,
        alternatives: classResult.alternatives,
        dashboardGroup: resolvedCategory ? resolvedCategory.dashboardGroup : ('OTHER' as const),
        matchedCategoryId: resolvedCategory?.id ?? null,
        matchMethod: classResult.matchMethod,
        confidence: classResult.confidence,
        isManualOverride: false,
        alasanKoreksi: null,
        validationStatus:
          row.validationStatus === 'INVALID'
            ? ('INVALID' as const)
            : isOutOfScope
              ? ('WARNING' as const)
              : ('VALID' as const),
        validationMessage:
          row.validationStatus === 'INVALID'
            ? row.validationMessage
            : isOutOfScope
              ? outOfScopeMsg
              : undefined,
      };
    });

    setParseResult({
      ...parseResult,
      rows: updatedRows,
      validCount: updatedRows.filter((r) => r.validationStatus === 'VALID').length,
      invalidCount: updatedRows.filter((r) => r.validationStatus === 'INVALID').length,
    });
    setEditingRowNo(null);
  };

  const [pendingAction, setPendingAction] =
    useState<PendingAction | null>(null);

  const [resetConfirmation, setResetConfirmation] = useState('');
  const RESET_CONFIRMATION_PHRASE = 'Konfirmasi Reset';

  const requestActionConfirmation = (action: PendingAction) => {
    const role = String(activeRole ?? '').trim().toUpperCase();

    const actionLabels: Record<PendingAction, string> = {
      reset: 'Reset Total Database ke 0',
      baseline: 'Set Counter Titik Awal ke Akhir Agustus 2026 (R-95073, Akta 537)',
      mock: 'Muat 3 Mock Data Uji (September 2026)'
    };

    // Mock data hanya boleh dimuat oleh ADMIN.
    if (action === 'mock' && role !== 'ADMIN') {
      const message =
        'Akses ditolak. Muat 3 Mock Data Uji hanya diizinkan untuk ADMIN. ' +
        `Peran aktif saat ini: ${JSON.stringify(role)}.`;

      setFeedback({ type: 'error', message });
      setResetDebug({
        action: actionLabels[action],
        stage: 'Validasi otorisasi',
        status: 'error',
        detail: message
      });
      return;
    }

    // Dua operasi lainnya mengizinkan ADMIN dan NOTARIS.
    if (
      (action === 'reset' || action === 'baseline') &&
      role !== 'ADMIN' &&
      role !== 'NOTARIS'
    ) {
      const message =
        `Akses ditolak. Peran aktif saat ini: ${JSON.stringify(role)}.`;

      setFeedback({ type: 'error', message });
      setResetDebug({
        action: actionLabels[action],
        stage: 'Validasi otorisasi',
        status: 'error',
        detail: message
      });
      return;
    }

    // Tutup diagnostik lama, lalu tampilkan modal konfirmasi baru.
    setResetDebug(null);

    if (action === 'reset') {
      setResetConfirmation('');
    }

    setPendingAction(action);
  };

  const setActionDiagnostic = (
    action: string,
    stage: string,
    status: 'running' | 'success' | 'error' | 'cancelled',
    detail: string
  ) => {
    setResetDebug({ action, stage, status, detail });
  };

  const getErrorDetail = (err: unknown): string => {
    if (err instanceof Error) {
      return err.message;
    }

    if (err && typeof err === 'object') {
      const e = err as Record<string, unknown>;

      return [
        e.message,
        e.code ? `Kode: ${String(e.code)}` : null,
        e.details ? `Detail: ${String(e.details)}` : null,
        e.hint ? `Petunjuk: ${String(e.hint)}` : null
      ]
        .filter(Boolean)
        .join(' | ');
    }

    return String(err);
  };

  const refreshCounters = async () => {
    const counter = await fetchTrueCounterRepertorium();
    setRepCounter(counter);
    const monthly = await fetchTrueMonthlyCounters();
    setMonthlyCounters(monthly);
    const deedCount = await fetchDeedCount();
    setDeedsCount(deedCount);
  };

  useEffect(() => {
    refreshCounters();
  }, []);

  const handleDownloadTemplate = () => {
    const blob = generatePhysicalDeedTemplateBlob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'Template_Migrasi_Akta_Fisik.xlsx';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadedFileName(file.name);
    setEditingRowNo(null);
    setIsParsing(true);
    setFeedback(null);

    try {
      const result = await parsePhysicalDeedFile(file);
      setParseResult(result);
      if (result.invalidCount > 0) {
        setFeedback({
          type: 'warning',
          message: `File terbaca: ${result.total} baris (${result.validCount} valid, ${result.invalidCount} anomali/cacat). Silakan periksa tabel pratinjau sebelum melakukan komit.`
        });
      } else {
        setFeedback({
          type: 'success',
          message: `Berhasil memuat ${result.total} baris akta fisik (R-${result.minRep} s/d R-${result.maxRep}). Siap untuk dimigrasikan ke basis data.`
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: `Gagal membaca file: ${err?.message || 'Format file tidak didukung atau isi tabel tidak sesuai.'}`
      });
      setParseResult(null);
    } finally {
      setIsParsing(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCommitMigration = async () => {
    if (!parseResult || parseResult.rows.length === 0) return;

    if (activeRole !== 'ADMIN' && activeRole !== 'NOTARIS') {
      setFeedback({
        type: 'error',
        message: 'Akses ditolak: Hanya Administrator atau Notaris yang memiliki hak otorisasi untuk migrasi akta fisik (FR-13).'
      });
      return;
    }

    if (supabaseStatus !== 'connected') {
      setFeedback({
        type: 'error',
        message: 'Koneksi Supabase belum terhubung. Sebagai SOT, data migrasi akta fisik wajib tercatat langsung pada basis data PostgreSQL Supabase.'
      });
      return;
    }

    setIsCommitting(true);
    setFeedback(null);

    try {
      const res = await commitPhysicalDeedMigration(parseResult.rows, currentUser.name, activeRole);
      if (res.success) {
        setFeedback({
          type: 'success',
          message: res.message
        });
        refreshCounters();
        setParseResult(null);
        setUploadedFileName('');
      } else {
        setFeedback({
          type: 'error',
          message: res.message
        });
      }
    } catch (err: any) {
      setFeedback({
        type: 'error',
        message: err?.message || 'Terjadi kesalahan saat memproses migrasi.'
      });
    } finally {
      setIsCommitting(false);
    }
  };

  const handleResetToZero = async () => {
    const action = 'Reset Total Database ke 0';
    let stage = 'Validasi otorisasi';

    const fail = (message: string) => {
      console.error(`[${action}] ${stage}: ${message}`);

      setFeedback({
        type: 'error',
        message: `${action} gagal pada tahap "${stage}": ${message}`
      });

      setActionDiagnostic(action, stage, 'error', message);
    };

    if (activeRole !== 'ADMIN' && activeRole !== 'NOTARIS') {
      fail('Akses ditolak. Hanya ADMIN atau NOTARIS yang dapat melakukan reset.');
      return;
    }

    console.info('[UI] Tombol Reset Total Database ke 0 diklik', {
      activeRole,
      supabaseStatus
    });

    const client = getSupabaseClient();

    if (!client || supabaseStatus !== 'connected') {
      fail('Supabase tidak terhubung. Database tidak diubah.');
      return;
    }

    setIsSeeding(true);
    setFeedback(null);

    setActionDiagnostic(
      action,
      stage,
      'running',
      'Memulai reset. Menunggu respons PostgreSQL.'
    );

    try {
      stage = 'Menjalankan RPC reset_database_to_zero';

      setActionDiagnostic(
        action,
        stage,
        'running',
        'Mengirim permintaan reset ke Supabase.'
      );

      const { data, error } = await client.rpc('reset_database_to_zero');

      if (error) {
        throw new Error(getErrorDetail(error));
      }

      if (!data || data.success !== true) {
        throw new Error(
          `RPC tidak mengembalikan success=true. Respons: ${JSON.stringify(data)}`
        );
      }

      stage = 'Memverifikasi jumlah baris hasil reset';

      setActionDiagnostic(
        action,
        stage,
        'running',
        'Memeriksa hasil hitung yang dikembalikan oleh PostgreSQL.'
      );

      const expectedTables = [
        'akta',
        'repertorium',
        'batch_logs',
        'batch_staging',
        'counter_akta_bulanan'
      ];

      if (!data.counts || typeof data.counts !== 'object') {
        throw new Error(
          'Respons tidak memuat counts. Pastikan RPC reset_database_to_zero ' +
          'sudah diperbarui di Supabase.'
        );
      }

      const remaining = expectedTables.filter(
        (table) =>
          data.counts[table] === undefined ||
          Number(data.counts[table]) !== 0
      );

      if (remaining.length > 0) {
        throw new Error(
          'Tabel belum terverifikasi kosong atau masih berisi data: ' +
          remaining
            .map((table) => `${table}=${String(data.counts[table] ?? 'tidak diketahui')}`)
            .join(', ')
        );
      }

      if (
        !data.counter ||
        Number(data.counter.last_number) !== 0 ||
        data.counter.last_waktu_akta !== null
      ) {
        throw new Error(
          `Counter repertorium tidak sesuai: ${JSON.stringify(data.counter)}`
        );
      }

      stage = 'Memperbarui mirror lokal';

      resetLocalMirrorToZero();
      await refreshCounters();

      const message =
        'Reset berhasil. PostgreSQL mengonfirmasi tabel akta, repertorium, ' +
        'batch_logs, batch_staging, dan counter_akta_bulanan kosong. ' +
        'Counter repertorium = 0.';

      setFeedback({ type: 'success', message });
      setActionDiagnostic(action, 'Selesai', 'success', message);

      console.info(`[${action}] SELESAI`, data);
    } catch (err: unknown) {
      fail(getErrorDetail(err));
    } finally {
      setIsSeeding(false);
    }
  };

  const handleSetBaselineAgustus = async () => {
    const action = 'Set Counter Titik Awal ke Akhir Agustus 2026 (R-95073, Akta 537)';
    let stage = 'Validasi otorisasi';

    const fail = (message: string) => {
      console.error(`[${action}] ${stage}: ${message}`);

      setFeedback({
        type: 'error',
        message: `${action} gagal pada tahap "${stage}": ${message}`
      });

      setActionDiagnostic(action, stage, 'error', message);
    };

    if (activeRole !== 'ADMIN' && activeRole !== 'NOTARIS') {
      fail('Akses ditolak. Hanya ADMIN atau NOTARIS yang berwenang.');
      return;
    }

    const client = getSupabaseClient();

    if (!client || supabaseStatus !== 'connected') {
      fail('Supabase tidak terhubung. Baseline tidak diubah.');
      return;
    }

    console.info('[UI] Tombol Set Counter ke Akhir Agustus 2026 (R-95073) diklik', {
      activeRole,
      supabaseStatus
    });

    setIsSeeding(true);
    setFeedback(null);

    setActionDiagnostic(
      action,
      stage,
      'running',
      'Memulai penyetelan baseline akhir Agustus 2026.'
    );

    try {
      stage = 'Menjalankan RPC set_repertorium_baseline';

      setActionDiagnostic(
        action,
        stage,
        'running',
        'Meminta PostgreSQL menyetel counter tanpa menjalankan reset.'
      );

      const { data, error } = await client.rpc('set_repertorium_baseline', {
        p_last_number: INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus,
        p_last_waktu_akta: INITIAL_MIGRATION_BASELINE.lastDeedTimestamp,
        p_monthly_period: '2026-08-01',
        p_monthly_last_number:
          INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus
      });

      if (error) {
        throw new Error(getErrorDetail(error));
      }

      if (!data || data.success !== true) {
        throw new Error(
          `RPC tidak mengembalikan success=true. Respons: ${JSON.stringify(data)}`
        );
      }

      stage = 'Memverifikasi hasil baseline';

      if (
        Number(data.counter?.last_number) !==
        INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus ||
        Number(data.monthly_counter?.last_number) !==
        INITIAL_MIGRATION_BASELINE.lastNumberAktaAgustus ||
        data.monthly_counter?.periode !== '2026-08-01'
      ) {
        throw new Error(
          `Nilai baseline yang dikembalikan tidak sesuai: ${JSON.stringify(data)}`
        );
      }

      // Perbarui cache lokal hanya setelah PostgreSQL mengonfirmasi sukses.
      saveStoredCounterRepertorium({
        id: 1,
        last_number: Number(data.counter.last_number),
        last_waktu_akta: data.counter.last_waktu_akta,
        updated_at: new Date().toISOString()
      });

      saveStoredMonthlyCounters({
        ...getStoredMonthlyCounters(),
        [data.monthly_counter.periode]: Number(data.monthly_counter.last_number)
      });

      stage = 'Memperbarui tampilan';

      await refreshCounters();

      const message =
        'Baseline fisik berhasil disetel: Repertorium R-95073, ' +
        'waktu akta terakhir 31 Agustus 2026 pukul 16:30, ' +
        'dan counter akta Agustus nomor 537. Sistem siap menerima migrasi berkas fisik September 2026 (mulai dari R-95074).';

      setFeedback({ type: 'success', message });
      setActionDiagnostic(action, 'Selesai', 'success', message);

      console.info(`[${action}] SELESAI`, data);
    } catch (err: unknown) {
      fail(getErrorDetail(err));
    } finally {
      setIsSeeding(false);
    }
  };

  const handleReseed = async () => {
    const action = 'Muat 3 Mock Data Uji';
    let stage = 'Validasi otorisasi';

    const fail = (message: string) => {
      console.error(`[${action}] ${stage}: ${message}`);

      setFeedback({
        type: 'error',
        message: `${action} gagal pada tahap "${stage}": ${message}`
      });

      setActionDiagnostic(action, stage, 'error', message);
    };

    const normalizedRole = String(activeRole ?? '')
      .trim()
      .toUpperCase();

    console.info('[Muat 3 Mock Data Uji] Pemeriksaan otorisasi:', {
      activeRoleAsli: activeRole,
      normalizedRole,
      currentUser: currentUser?.name ?? null
    });

    if (normalizedRole !== 'ADMIN') {
      fail(
        'Akses ditolak. Hanya ADMIN yang dapat memuat data mock pengujian. ' +
        `Nilai activeRole dari AuthContext: ${JSON.stringify(activeRole)}. ` +
        `Nilai setelah normalisasi: ${JSON.stringify(normalizedRole)}.`
      );
      return;
    }

    const client = getSupabaseClient();

    if (!client || supabaseStatus !== 'connected') {
      fail('Supabase tidak terhubung. Data mock tidak dimuat.');
      return;
    }

    if (MOCK_SEPTEMBER_2026_DEEDS.length !== 3) {
      fail(
        `Konfigurasi mock berisi ${MOCK_SEPTEMBER_2026_DEEDS.length} data, bukan 3.`
      );
      return;
    }

    setIsSeeding(true);
    setFeedback(null);

    setActionDiagnostic(
      action,
      stage,
      'running',
      'Mempersiapkan tiga data mock.'
    );

    try {
      stage = 'Memvalidasi data mock';

      const mockRows: PhysicalDeedMigrationRow[] =
        MOCK_SEPTEMBER_2026_DEEDS.map((deed, index) => ({
          rowNo: index + 1,
          nomor_repertorium: Number(deed.nomor_repertorium),
          nomor_akta: Number(deed.nomor_akta),
          tanggal_akta: String(deed.tanggal_akta).slice(0, 10),
          jam_akta: String(deed.jam_akta ?? '10:00').slice(0, 5),
          nama_akta: String(deed.nama_akta ?? 'Mock Data Uji'),
          jenis_akta: String(deed.jenis_akta ?? 'Lainnya / Umum'),
          para_pihak: String(deed.para_pihak ?? ''),
          sifat_akta: String(deed.sifat_akta ?? 'Pengujian'),
          status: deed.status === 'BATAL' ? 'BATAL' : 'AKTIF',
          validationStatus: 'VALID'
        }));

      const repNumbers = mockRows.map((row) => row.nomor_repertorium);
      const uniqueRepNumbers = [...new Set(repNumbers)];

      if (
        uniqueRepNumbers.length !== 3 ||
        mockRows.some(
          (row) =>
            !Number.isInteger(row.nomor_repertorium) ||
            row.nomor_repertorium <= 0 ||
            !Number.isInteger(row.nomor_akta) ||
            row.nomor_akta <= 0 ||
            !row.tanggal_akta ||
            !row.jam_akta ||
            !row.para_pihak.trim()
        )
      ) {
        throw new Error(
          'Data mock tidak memenuhi validasi dasar atau nomor repertoriumnya duplikat.'
        );
      }

      // Tolak pengisian ulang jika nomor mock sudah ada.
      stage = 'Memeriksa duplikasi pada Supabase';

      setActionDiagnostic(
        action,
        stage,
        'running',
        `Memeriksa nomor repertorium: ${uniqueRepNumbers.join(', ')}.`
      );

      const { data: existingRows, error: existingError } = await client
        .from('akta')
        .select('nomor_repertorium')
        .in('nomor_repertorium', uniqueRepNumbers);

      if (existingError) {
        throw new Error(
          `Gagal memeriksa duplikasi: ${getErrorDetail(existingError)}`
        );
      }

      if (existingRows && existingRows.length > 0) {
        throw new Error(
          'Sebagian nomor repertorium mock sudah ada di database: ' +
          existingRows.map((row) => row.nomor_repertorium).join(', ') +
          '. Periksa data yang ada sebelum mencoba kembali.'
        );
      }

      // Gunakan jalur RPC Supabase, bukan seed yang hanya menulis localStorage.
      stage = 'Mengirim data mock ke migrasi_batch_akta';

      setActionDiagnostic(
        action,
        stage,
        'running',
        'Mengirim tiga baris melalui commitPhysicalDeedMigration.'
      );

      const result = await commitPhysicalDeedMigration(
        mockRows,
        currentUser.name,
        activeRole
      );

      if (!result.success) {
        throw new Error(result.message);
      }

      // Verifikasi bahwa ketiga repertorium dapat dibaca kembali dari database.
      stage = 'Memverifikasi data hasil insert';

      const { data: insertedRows, error: verifyError } = await client
        .from('akta')
        .select('nomor_repertorium')
        .in('nomor_repertorium', uniqueRepNumbers);

      if (verifyError) {
        throw new Error(
          `Migrasi mengembalikan sukses, tetapi verifikasi data gagal: ` +
          getErrorDetail(verifyError)
        );
      }

      const insertedNumbers = new Set(
        (insertedRows ?? []).map((row) => Number(row.nomor_repertorium))
      );

      const missingNumbers = uniqueRepNumbers.filter(
        (number) => !insertedNumbers.has(number)
      );

      if (missingNumbers.length > 0) {
        throw new Error(
          'Data belum dapat diverifikasi di Supabase. Nomor yang tidak ditemukan: ' +
          missingNumbers.join(', ') +
          '. Jangan langsung mengulangi pengisian sebelum memeriksa keadaan database.'
        );
      }

      // Verifikasi counter repertorium di server.
      stage = 'Memverifikasi counter repertorium';

      const maxRep = Math.max(...repNumbers);

      const { data: counter, error: counterError } = await client
        .from('counter_repertorium')
        .select('last_number, last_waktu_akta')
        .eq('id', 1)
        .maybeSingle();

      if (counterError) {
        throw new Error(
          `Gagal membaca counter repertorium: ${getErrorDetail(counterError)}`
        );
      }

      if (!counter || Number(counter.last_number) < maxRep) {
        throw new Error(
          `Data mock sudah ditemukan, tetapi counter belum sesuai. ` +
          `Counter database: ${counter?.last_number ?? 'tidak ditemukan'}, ` +
          `maksimum nomor mock: ${maxRep}. Periksa fungsi migrasi SQL sebelum mencoba lagi.`
        );
      }

      // Verifikasi counter bulanan terhadap data mock.
      stage = 'Memverifikasi counter bulanan';

      const monthlyMax = new Map<string, number>();

      for (const row of mockRows) {
        const period = `${row.tanggal_akta.substring(0, 7)}-01`;
        monthlyMax.set(
          period,
          Math.max(monthlyMax.get(period) ?? 0, row.nomor_akta)
        );
      }

      for (const [period, expectedMax] of monthlyMax) {
        const { data: monthlyRow, error: monthlyError } = await client
          .from('counter_akta_bulanan')
          .select('last_number')
          .eq('periode', period)
          .maybeSingle();

        if (monthlyError) {
          throw new Error(
            `Gagal membaca counter periode ${period}: ${getErrorDetail(monthlyError)}`
          );
        }

        if (
          !monthlyRow ||
          Number(monthlyRow.last_number) < expectedMax
        ) {
          throw new Error(
            `Data mock ditemukan, tetapi counter bulanan ${period} belum sesuai. ` +
            `Nilai yang diharapkan minimal ${expectedMax}.`
          );
        }
      }

      stage = 'Memperbarui tampilan';

      await refreshCounters();

      const message =
        `Berhasil memuat dan memverifikasi ${uniqueRepNumbers.length} data mock ` +
        'di Supabase, termasuk counter repertorium dan counter bulanan.';

      setFeedback({ type: 'success', message });
      setActionDiagnostic(action, 'Selesai', 'success', message);

      console.info(`[${action}] SELESAI`, {
        total: uniqueRepNumbers.length,
        repNumbers: uniqueRepNumbers,
        counter
      });
    } catch (err: unknown) {
      fail(getErrorDetail(err));
    } finally {
      setIsSeeding(false);
    }
  };

  const cancelPendingAction = () => {
    if (!pendingAction) return;

    const labels: Record<PendingAction, string> = {
      reset: 'Reset Total Database ke 0',
      baseline: 'Set Counter Titik Awal ke Akhir Agustus 2026 (R-95073, Akta 537)',
      mock: 'Muat 3 Mock Data Uji (September 2026)'
    };

    const action = labels[pendingAction];
    const message =
      'Dibatalkan oleh pengguna. Operasi database tidak dijalankan.';

    setFeedback({ type: 'warning', message });
    setResetDebug({
      action,
      stage: 'Konfirmasi pengguna',
      status: 'cancelled',
      detail: message
    });

    setResetConfirmation('');

    setPendingAction(null);
  };

  const confirmPendingAction = async () => {
    const action = pendingAction;

    if (!action) return;

    if (
      action === 'reset' &&
      resetConfirmation !== RESET_CONFIRMATION_PHRASE
    ) {
      return;
    }

    // Tutup modal sebelum memulai proses.
    setPendingAction(null);
    setResetConfirmation('');

    if (action === 'reset') {
      await handleResetToZero();
    } else if (action === 'baseline') {
      await handleSetBaselineAgustus();
    } else {
      await handleReseed();
    }
  };

  const warningCount = parseResult?.rows.filter((r) => r.validationStatus === 'WARNING').length ?? 0;
  const anomalyTotal = (parseResult?.invalidCount ?? 0) + warningCount;

  const displayedRows = parseResult?.rows.filter((r) => {
    if (tableFilter === 'VALID') return r.validationStatus === 'VALID';
    if (tableFilter === 'INVALID') return r.validationStatus === 'INVALID' || r.validationStatus === 'WARNING';
    return true;
  }) || [];

  return (
    <div className="space-y-6 max-w-6xl">

      {/* Modal untuk konfirmasi aksi pending */}
      <Modal
        isOpen={!!pendingAction}
        onClose={cancelPendingAction}
        title={
          pendingAction === 'reset'
            ? 'Konfirmasi Reset Total Database ke 0'
            : pendingAction === 'baseline'
              ? 'Konfirmasi Set Counter ke Akhir Agustus 2026 (R-95073)'
              : 'Konfirmasi Muat 3 Mock Data Uji (September 2026)'
        }
        maxWidth="md"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
            {pendingAction === 'reset'
              ? 'PERINGATAN: operasi ini akan mereset data pada database pengujian. Semua data yang ditargetkan dapat terhapus. Pastikan database operasional tidak sedang digunakan.'
              : pendingAction === 'baseline'
                ? 'Operasi ini akan menyetel counter repertorium ke R-95073, counter akta bulan Agustus 2026 ke nomor 537, dan waktu akta terakhir ke 31 Agustus 2026 pukul 16:30 WIB.'
                : 'Operasi ini akan mencoba memasukkan tiga data uji September 2026 (R-95074 s/d R-95076) ke Supabase.'}
          </p>

          {pendingAction === 'reset' && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold text-rose-600 dark:text-rose-400">
                Ketik "Konfirmasi Reset" untuk melanjutkan
              </label>

              <input
                type="text"
                value={resetConfirmation}
                onChange={(e) => setResetConfirmation(e.target.value)}
                placeholder="Konfirmasi Reset"
                autoComplete="off"
                spellCheck={false}
                className="w-full px-3 py-2.5 rounded-lg border border-rose-300 dark:border-rose-800 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 outline-none focus:ring-2 focus:ring-rose-500/30 focus:border-rose-500"
              />

              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Frasa harus sama persis, termasuk huruf kecil dan spasi.
              </p>
            </div>
          )}

          <div className="flex justify-end gap-2.5 pt-2">
            <Button variant="outline" size="sm" onClick={cancelPendingAction}>
              Batal
            </Button>
            <Button
              variant={pendingAction === 'reset' ? 'danger' : 'primary'}
              size="sm"
              isLoading={isSeeding}
              disabled={
                isSeeding ||
                (pendingAction === 'reset' &&
                  resetConfirmation !== RESET_CONFIRMATION_PHRASE)
              }
              onClick={() => void confirmPendingAction()}
            >
              {pendingAction === 'reset'
                ? 'Ya, Reset Database'
                : pendingAction === 'baseline'
                  ? 'Ya, set baseline'
                  : 'Ya, muat data uji'}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Modal untuk menampilkan debug info dari resetDebug */}
      <Modal
        isOpen={!!resetDebug}
        onClose={() => setResetDebug(null)}
        title={`Diagnostik: ${resetDebug?.action}`}
        maxWidth="xl"
      >
        {resetDebug && (
          <div className="space-y-4">
            <div className="text-xs space-y-1 text-slate-700 dark:text-slate-300">
              <p><strong>Aksi:</strong> {resetDebug.action}</p>
              <p><strong>Status:</strong> {resetDebug.status}</p>
              <p><strong>Tahap:</strong> {resetDebug.stage}</p>
            </div>

            <pre className="p-3.5 bg-slate-100 dark:bg-slate-950 text-slate-800 dark:text-slate-200 rounded-xl text-xs font-mono overflow-x-auto whitespace-pre-wrap break-all border border-slate-200 dark:border-slate-800">
              {resetDebug.detail}
            </pre>

            <div className="flex justify-end pt-2">
              <Button variant="secondary" size="sm" onClick={() => setResetDebug(null)}>
                Tutup
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Title & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2 tracking-tight">
            <span>Migrasi Akta Fisik dan Counter Baseline</span>
            <Database className="w-5 h-5 text-sky-600 dark:text-sky-400" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Dukungan unggah batch Excel/CSV untuk migrasi data buku besar fisik, pratinjau validasi, dan penyelarasan titik awal counter.
          </p>
        </div>

        {/* Action button to download official template */}
        <div className="flex items-center gap-2">
          <Button
            variant="green"
            size="sm"
            onClick={handleDownloadTemplate}
            className="text-xs gap-1.5"
            icon={<Download className="w-3.5 h-3.5 text-white" />}
          >
            <span>Unduh Template Excel (.xlsx)</span>
          </Button>
        </div>
      </div>

      {feedback && <AlertBanner type={feedback.type} message={feedback.message} />}

      {/* SOT Status Indicator */}
      {supabaseStatus !== 'connected' && (
        <div className="p-3.5 rounded-xl bg-amber-50/80 dark:bg-amber-950/30 border border-amber-200/90 dark:border-amber-800 text-xs text-amber-900 dark:text-amber-200 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              <strong>Perhatian SOT:</strong> Basis data Supabase saat ini belum terhubung. Fitur komit migrasi akta fisik memerlukan koneksi Supabase yang aktif untuk menjamin integritas transaksi atomik.
            </span>
          </div>
          <button
            onClick={openConfigModal}
            className="px-3 py-1 bg-amber-600 hover:bg-amber-700 text-white font-medium rounded-lg text-xs shrink-0 cursor-pointer"
          >
            Hubungkan Supabase
          </button>
        </div>
      )}

      {/* SECTION 1: UPLOAD BATCH AKTA FISIK */}
      <div className="p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-sky-600" />
            <h3 className="text-normal font-medium text-slate-900 dark:text-slate-100">
              1. Unggah Berkas Batch Migrasi Akta Fisik (Excel / CSV)
            </h3>
          </div>
          <span className="text-xs text-slate-500">Mendukung .xlsx, .xls, .csv</span>
        </div>

        {/* Drag and drop upload zone */}
        <div
          onClick={() => fileInputRef.current?.click()}
          className="border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-sky-500 dark:hover:border-sky-500 rounded-xl p-8 text-center cursor-pointer transition-colors bg-slate-50/50 dark:bg-slate-950/30 group"
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileUpload}
            accept=".xlsx,.xls,.csv"
            className="hidden"
          />
          <div className="w-12 h-12 rounded-full bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 mx-auto flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
            <UploadCloud className="w-6 h-6" />
          </div>
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
            {isParsing ? 'Membaca dan memvalidasi berkas...' : 'Klik untuk memilih atau seret berkas ke sini'}
          </p>
          <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">
            {uploadedFileName
              ? `Berkas terpilih: ${uploadedFileName} — waktu otomatis dinormalisasi (13.00 & 22:00)`
              : 'Format didukung: Excel (.xlsx, .xls) atau CSV. Format waktu fleksibel: titik (13.00) maupun titik dua (22:00).'}
          </p>
        </div>

        {/* PREVIEW TABLE IF FILE PARSED */}
        {parseResult && (
          <div className="space-y-4 pt-2">
            {/* Summary cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs text-center">
              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 ">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Total Baris</span>
                <p className="text-lg font-bold font-mono text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  {parseResult.total}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Baris Valid</span>
                <p className="text-lg font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  {parseResult.validCount}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Anomali / Cacat</span>
                <p className={`text-lg font-bold font-mono mt-0.5 tabular-nums ${anomalyTotal > 0 ? 'text-amber-600' : 'text-slate-400'}`}>
                  {anomalyTotal}
                </p>
              </div>

              <div className="p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50">
                <span className="text-[10px] text-slate-500 uppercase font-bold">Rentang Repertorium</span>
                <p className="text-sm font-bold font-mono text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
                  R-{parseResult.minRep} s/d R-{parseResult.maxRep}
                </p>
              </div>
            </div>

            {/* Filter tabs & commit button */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-2">
              <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg text-xs">
                <button
                  type="button"
                  onClick={() => setTableFilter('ALL')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${tableFilter === 'ALL'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                >
                  Semua ({parseResult.total})
                </button>
                <button
                  type="button"
                  onClick={() => setTableFilter('VALID')}
                  className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${tableFilter === 'VALID'
                    ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-2xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                    }`}
                >
                  Valid ({parseResult.validCount})
                </button>
                {anomalyTotal > 0 && (
                  <button
                    type="button"
                    onClick={() => setTableFilter('INVALID')}
                    className={`px-2.5 py-1 rounded-md font-medium transition-colors cursor-pointer ${tableFilter === 'INVALID'
                      ? 'bg-white dark:bg-slate-900 text-amber-600 dark:text-amber-400 shadow-2xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400'
                      }`}
                  >
                    Anomali ({anomalyTotal})
                  </button>
                )}
              </div>

              <div className="flex items-center gap-2">
                <Button
                  variant="gradient"
                  size="sm"
                  onClick={handleCommitMigration}
                  isLoading={isCommitting}
                  icon={<FileCheck2 className="w-4 h-4" />}
                  disabled={parseResult.validCount === 0}
                  className="text-xs gap-1.5"
                >
                  <span>Commit dan Terapkan Migrasi ({parseResult.validCount} Akta)</span>
                </Button>
              </div>
            </div>

            {/* Pratinjau Tabel Interaktif */}
            <div className="border border-slate-200 dark:border-slate-800 rounded-xl overflow-x-auto max-h-80 overflow-y-auto">
              <table className="w-full min-w-[860px] text-left text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950/80 sticky top-0 border-b border-slate-200 dark:border-slate-800 text-center text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  <tr>
                    <th className="p-2.5 text-center w-12">#</th>
                    <th className="p-2.5 w-24">No. Rep</th>
                    <th className="p-2.5 w-28">Tanggal Akta</th>
                    <th className="p-2.5 w-20">Waktu</th>
                    <th className="p-2.5 min-w-44">Nama Akta</th>
                    <th className="p-2.5 min-w-52">Kategori Otomatis</th>
                    <th className="p-2.5 min-w-48">Para Pihak</th>
                    <th className="p-2.5 w-20">Status</th>
                    <th className="p-2.5 min-w-48">Validasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 font-mono">
                  {displayedRows.map((r) => {
                    const isRowValid = r.validationStatus === 'VALID';
                    return (
                      <tr
                        key={r.rowNo}
                        className={`hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors ${!isRowValid ? 'bg-amber-50/40 dark:bg-amber-950/20' : ''
                          }`}
                      >
                        <td className="p-2 text-center text-slate-400 tabular-nums">{r.rowNo}</td>
                        <td className="py-3.5 px-4 tabular-nums text-center">
                          <div className="font-mono font-bold text-slate-900 dark:text-slate-100 text-sm text-center">
                            {r.nomor_akta}
                          </div>
                          <div className="text-[11px] font-mono text-emerald-600 dark:text-emerald-400 mt-0.5 flex items-center justify-center gap-1 font-medium">
                            <span className="font-semibold">R-{r.nomor_repertorium}</span>
                          </div>
                        </td>
                        <td className="p-2 text-slate-700 dark:text-slate-300 font-sans">
                          {formatDateToId(r.tanggal_akta)}
                        </td>
                        <td className="p-2.5 text-slate-600 dark:text-slate-400 tabular-nums">
                          {r.jam_akta}
                        </td>
                        <td className="p-2.5 font-sans font-medium text-slate-900 dark:text-slate-100 min-w-44 max-w-xs text-center">
                          {r.nama_akta}
                        </td>
                        <td className="p-2.5 font-sans text-center min-w-52 max-w-xs">
                          {r.classificationStatus === 'AUTO' && editingRowNo !== r.rowNo ? (
                            <div className="flex flex-col items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => setEditingRowNo(r.rowNo)}
                                title="Klik untuk mengoreksi kategori"
                                className={`text-[11px] font-semibold px-2 py-0.5 rounded border cursor-pointer transition-colors ${r.isManualOverride
                                  ? 'text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/60 border-indigo-200/70 dark:border-indigo-800/60 hover:bg-indigo-100/70'
                                  : 'text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 border-sky-200/60 dark:border-sky-800/60 hover:bg-sky-100/70'
                                  }`}
                              >
                                {r.jenis_akta}
                              </button>

                              {r.dashboardGroup && r.dashboardGroup !== 'OTHER' && (
                                <span className="text-[10px] text-slate-400">
                                  {DASHBOARD_GROUP_LABELS[r.dashboardGroup]}
                                </span>
                              )}

                              {r.isManualOverride && (
                                <div className="flex items-center justify-center gap-1 text-[10px]">
                                  <span className="text-indigo-500 dark:text-indigo-400 font-medium">
                                    Manual
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleResetRowCategoryToAuto(r.rowNo)}
                                    className="text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                                  >
                                    (Reset Auto)
                                  </button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <select
                                value={r.jenis_akta}
                                autoFocus={editingRowNo === r.rowNo}
                                onChange={(e) => handleRowCategoryChange(r.rowNo, e.target.value)}
                                className={`w-full px-2 py-1 rounded-lg border text-[11px] font-medium cursor-pointer focus:outline-none ${r.validationStatus === 'WARNING'
                                  ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/40 text-rose-900 dark:text-rose-200'
                                  : r.classificationStatus === 'REVIEW' || r.classificationStatus === 'UNKNOWN'
                                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-200'
                                    : 'border-sky-300 dark:border-sky-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
                                  }`}
                              >
                                {r.classificationStatus === 'OUT_OF_SCOPE' && (
                                  <option value={r.jenis_akta} disabled>
                                    {r.jenis_akta} (Pilih Kategori Sah)
                                  </option>
                                )}
                                <option value="Lainnya / Umum">Lainnya / Umum (Manual)</option>
                                {getActiveDictionarySync()
                                  .filter((c) => c.isActive)
                                  .map((cat) => (
                                    <option key={cat.id} value={cat.name}>
                                      {cat.name}
                                    </option>
                                  ))}
                              </select>
                              <div className="flex items-center justify-center gap-2">
                                <p className="text-[10px] text-amber-600 dark:text-amber-400 text-center">
                                  {editingRowNo === r.rowNo && r.classificationStatus === 'AUTO'
                                    ? 'Pilih kategori pengganti'
                                    : r.classificationStatus === 'REVIEW'
                                      ? 'Perlu tinjauan'
                                      : r.classificationStatus === 'OUT_OF_SCOPE'
                                        ? 'Di luar kewenangan'
                                        : 'Tidak dikenali'}
                                </p>
                                {r.isManualOverride && (
                                  <button
                                    type="button"
                                    onClick={() => handleResetRowCategoryToAuto(r.rowNo)}
                                    className="text-[10px] text-sky-600 dark:text-sky-400 hover:underline font-medium cursor-pointer"
                                  >
                                    Reset Auto
                                  </button>
                                )}
                                {editingRowNo === r.rowNo && r.classificationStatus === 'AUTO' && (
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
                          )}
                        </td>
                        <td className="p-2.5 font-sans text-slate-700 dark:text-slate-200 min-w-56 max-w-md whitespace-pre-line text-xs font-normal leading-relaxed">
                          {r.para_pihak}
                        </td>
                        <td className="p-2.5 font-sans text-center">
                          <span
                            className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${r.status === 'AKTIF'
                              ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                              : 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                              }`}
                          >
                            {r.status}
                          </span>
                        </td>
                        <td className="p-2.5 font-sans">
                          {isRowValid ? (
                            <span className="text-[11px] text-emerald-600 dark:text-emerald-400 flex items-center gap-1 font-medium justify-center">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" /> Valid
                            </span>
                          ) : (
                            <span
                              className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 font-medium"
                              title={r.validationMessage}
                            >
                              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                              <span>{r.validationMessage}</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* SECTION 2: STATUS TITIK AWAL & COUNTER DATABASE */}
      <div className="px-6 py-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-normal font-medium text-slate-900 dark:text-slate-100">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            <span>Status Counter SOT dan Titik Awal Ledger Database</span>
          </div>
          <span className="text-[11px] font-mono font-semibold px-2.5 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200/70 dark:border-sky-800/60">
            Database: {supabaseStatus === 'connected' ? 'Terhubung' : 'Tidak Terhubung'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 text-xs">
          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Repertorium Terakhir:</span>
            <p className="text-2xl font-extrabold font-display text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
              {repCounter.last_number > 0 ? `R-${repCounter.last_number}` : '0 (Kosong)'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {repCounter.last_number > 0 ? 'Sesuai tabel counter_repertorium' : 'Tabel counter_repertorium bernilai 0'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Counter Akta Bulanan:</span>
            <p className="text-2xl font-extrabold font-display text-sky-600 dark:text-sky-400 mt-1 tabular-nums">
              {Object.keys(monthlyCounters).length > 0
                ? `No. ${Math.max(...Object.values(monthlyCounters))}`
                : 'No. 0'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1 truncate" title={Object.entries(monthlyCounters).map(([p, n]) => `${p.substring(0, 7)}: No. ${n}`).join(', ')}>
              {Object.entries(monthlyCounters).length > 0
                ? Object.entries(monthlyCounters)
                  .map(([p, n]) => `${p.substring(0, 7)}: No. ${n}`)
                  .join(', ')
                : 'Belum ada counter bulanan'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Total Akta di Database:</span>
            <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
              {deedsCount > 0 ? `${deedsCount} Akta` : '0 (Kosong)'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">
              {deedsCount > 0 ? 'Tersimpan pada tabel akta & repertorium' : 'Belum ada akta fisik / baru yang dicatat'}
            </p>
          </div>

          <div className="p-4 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50">
            <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Waktu Akta Terakhir Commit:</span>
            <p className="text-sm font-bold font-mono text-slate-800 dark:text-slate-200 mt-1.5 tabular-nums whitespace-pre-line leading-relaxed">
              {repCounter.last_waktu_akta
                ? formatDateTimeWIB(repCounter.last_waktu_akta).replace(', ', '\n')
                : 'Belum ada data (Kosong)'}
            </p>
            <p className="text-[11px] text-slate-400 mt-1">Batas acuan kronologi awal (BR-06)</p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-gradient-to-r from-sky-50/80 to-indigo-50/50 dark:from-sky-950/30 dark:to-indigo-950/20 border border-sky-100 dark:border-sky-900/40 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
          <p>
            <strong>Mekanisme Penomoran Otomatis:</strong> Akta baru berikutnya yang dicatat akan secara otomatis melanjutkan{' '}
            <strong>Nomor Repertorium R-{repCounter.last_number + 1}</strong> (BR-02) dan merujuk waktu akta terakhir di atas agar tidak melanggar syarat interval minimal 15 menit (BR-06).
          </p>
        </div>
      </div>

      {/* SECTION 3: MANAJEMEN RESET BERSIH & PENYELARASAN TITIK AWAL */}
      <div className="px-4 py-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
        <div className="grid grid-cols-1 md:grid-cols-10 gap-6 md:gap-8 items-center px-4 md:px-10">

          {/* KOLOM KIRI: INFORMASI */}
          <div className="md:col-span-6">
            <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 mb-2.5">
              Aksi Kontrol Titik Awal dan Reset Basis Data
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed max-w-md">
              Disediakan opsi untuk mereset sistem bersih dari 0, atau menyelaraskan counter fisik akhir Agustus 2026 (R-95073, Akta 537) sebagai persiapan migrasi berkas fisik September 2026.
            </p>
          </div>

          {/* KOLOM KANAN: ACTION BUTTONS */}
          <div className="md:col-span-4 w-full flex flex-col gap-2.5">

            <Button
              type="button"
              variant="outline-danger"
              size="sm"
              onClick={() => requestActionConfirmation('reset')}
              icon={<Trash2 className="w-3.5 h-3.5" />}
              isLoading={isSeeding}
              className="w-full justify-center"
            >
              Reset Database ke 0
            </Button>

            <Button
              type="button"
              variant="outline-success"
              size="sm"
              onClick={() => requestActionConfirmation('baseline')}
              icon={<Check className="w-3.5 h-3.5" />}
              isLoading={isSeeding}
              className="w-full justify-center"
            >
              Set Counter Awal
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => requestActionConfirmation('mock')}
              icon={<RefreshCw className="w-3.5 h-3.5" />}
              isLoading={isSeeding}
              className="w-full justify-center"
            >
              Muat 3 Mock Data Uji
            </Button>

          </div>
        </div>
      </div>

    </div>
  );
};