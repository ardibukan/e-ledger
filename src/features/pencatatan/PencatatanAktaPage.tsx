import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { DateMaskInput } from '../../components/ui/DateMaskInput';
import { TimePicker24 } from '../../components/ui/TimePicker24';
import { PartyBuilder, PartyItem, formatPartiesToLegalString } from './PartyBuilder';
import { useAuth } from '../../context/AuthContext';
import { recordSingleAkta, fetchAllDeeds } from '../../services/aktaService';
import { fetchAuditLogs } from '../../services/auditService';
import {
  fetchTrueCounterRepertorium,
  fetchTrueMonthlyCounters,
  getStoredMonthlyCounters
} from '../../services/migrationService';
import { validateChronology, combineDateTime } from '../../utils/validationRules';
import {
  formatDateIndoFull,
  formatDateTimeWIB,
  getTodayDateString,
  getPeriodeMonth,
  parseDateIdToIso,
} from '../../utils/dateFormatter';
import { classifyNotaryDeed, ClassificationResult } from '../../utils/classifier';
import {
  DASHBOARD_GROUP_LABELS,
  DICTIONARY_VERSION,
  ensureDictionarySynced,
  getActiveDictionarySync,
  saveCustomDictionaryRule,
} from '../../services/dictionaryService';
import { DashboardGroup } from '../../types/deedCat';
import { Akta, AktaClassificationMeta, BentukDokumen, ROLE_PERMISSIONS } from '../../types';

import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Tag,
  X
} from 'lucide-react';
import { formatDeedTitleCase } from '../../utils/textFormatter';

export const PencatatanAktaPage: React.FC<{ onNavigateToRepertorium?: () => void }> = ({ onNavigateToRepertorium }) => {
  const { activeRole, currentUser } = useAuth();

  // Reference last committed deed
  const [lastDeed, setLastDeed] = useState<Akta | null>(null);
  const [lastCommittedTimestamp, setLastCommittedTimestamp] = useState<string | null>(null);
  const [lastActorName, setLastActorName] = useState<string | null>(null);
  const [nextExpectedAktaNo, setNextExpectedAktaNo] = useState<number>(1);
  const [nextExpectedRepNo, setNextExpectedRepNo] = useState<number>(1);
  const [isInitialLoading, setIsInitialLoading] = useState<boolean>(true);

  // Form State: Date strictly defaults to today's date
  const minDate = lastDeed?.tanggal_akta ?? undefined;
  const maxDate = (() => {
    const date = new Date(`${getTodayDateString()}T00:00:00`);
    date.setDate(date.getDate() + 7);

    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');

    return `${year}-${month}-${day}`;
  })();

  const [tanggal, setTanggal] = useState<string>(getTodayDateString());
  const [jam, setJam] = useState<string>('');
  const [namaAkta, setNamaAkta] = useState<string>('');

  // Auto-categorized in background based on Nama/Judul Akta
  // const [jenisAkta, setJenisAkta] = useState<string>(DEFAULT_DEED_CATEGORIES[0].name);
  // const [bentukDokumen] = useState<BentukDokumen>('Minuta');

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
  const canManageDictionary = activeRole ? ROLE_PERMISSIONS[activeRole].canManageDictionary : false;
  const [bentukDokumen] = useState<BentukDokumen>('Minuta');

  // Iterative Parties with multiple members/persetujuan and QQ at the end
  const [parties, setParties] = useState<PartyItem[]>([
    { id: 'party-1', primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
    { id: 'party-2', primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
  ]);
  const [paraPihak, setParaPihak] = useState<string>('');

  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [dictionaryError, setDictionaryError] = useState<string | null>(null);
  const [successAkta, setSuccessAkta] = useState<Akta | null>(null);

  const refreshLastCommitted = async () => {
    // SOT: Ambil counter langsung dari Supabase
    setIsInitialLoading(true);

    try {
      const counter = await fetchTrueCounterRepertorium();
      setLastCommittedTimestamp(counter.last_waktu_akta);

      // Ambil akta terakhir langsung dari database
      const deeds = await fetchAllDeeds();
      const sorted = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
      const last = sorted[0] || null;
      setLastDeed(last);

      // Fetch audit log untuk mendapatkan actor_name dari pencatatan akta terakhir
      try {
        const auditLogs = await fetchAuditLogs(activeRole);
        if (auditLogs && auditLogs.length > 0) {
          setLastActorName(auditLogs[0].actor_name);
        }
      } catch (error) {
        console.warn('Gagal memuat audit log actor name:', error);
      }

      // Calculate expected next numbers
      setNextExpectedRepNo(counter.last_number + 1);
      const monthly = await fetchTrueMonthlyCounters();
      const curMonthKey = getPeriodeMonth(tanggal || getTodayDateString());
      setNextExpectedAktaNo((monthly[curMonthKey] || 0) + 1);

      // Default time is 24-hour format: if last committed deed exists on today's date, calculate +15 mins
      const selectedDate = tanggal || getTodayDateString();

      if (counter.last_waktu_akta) {
        const lastDateTime = new Date(counter.last_waktu_akta);

        if (!isNaN(lastDateTime.getTime())) {

          const lastDate = [
            lastDateTime.getFullYear(),
            String(lastDateTime.getMonth() + 1).padStart(2, '0'),
            String(lastDateTime.getDate()).padStart(2, '0'),
          ].join('-');

          if (lastDate === selectedDate) {
            // Tanggal sama: sarankan 5 menit setelah akta terakhir (BR-05).
            const nextDateTime = new Date(
              lastDateTime.getTime() + 5 * 60 * 1000
            );

            const hh = String(nextDateTime.getHours()).padStart(2, '0');
            const mm = String(nextDateTime.getMinutes()).padStart(2, '0');

            setJam(`${hh}:${mm}`);
          } else {
            // Tanggal berbeda: gunakan jam awal operasional sebagai default.
            setJam('08:00');
          }
        } else {
          setJam('08:00');
        }
      } else {
        // Belum ada akta sebelumnya.
        setJam('08:00');
      }
    } catch (err) {
      console.error('Error refreshing last committed:', err);
    } finally {
      setIsInitialLoading(false);
    }
  };

  useEffect(() => {
    refreshLastCommitted();
  }, []);

  // Sync parties state with compiled paraPihak string
  const handlePartiesChange = (newParties: PartyItem[]) => {
    setParties(newParties);
    const compiled = formatPartiesToLegalString(newParties);
    setParaPihak(compiled);
  };

  // Update expected month akta number when date changes
  useEffect(() => {
    if (tanggal) {
      const monthly = getStoredMonthlyCounters();
      const curMonthKey = getPeriodeMonth(tanggal);
      setNextExpectedAktaNo((monthly[curMonthKey] || 0) + 1);
    }
  }, [tanggal]);

  // Live Inline Chronological Validation (FR-02 & BR-05 / BR-06)
  useEffect(() => {
    if (tanggal && jam) {
      const isFidusia = /fidusia/i.test(namaAkta || '') || /fidusia/i.test(jenisAkta || '');
      const minInterval = isFidusia ? 2 : 5;
      const check = validateChronology(tanggal, jam, lastCommittedTimestamp, minInterval, namaAkta);

      if (!check.valid) {
        setValidationError(check.message);
      } else {
        setValidationError(null);
      }
    }
  }, [tanggal, jam, lastCommittedTimestamp, namaAkta, jenisAkta]);


  // Quick 15-minute adder buttons in 24-hour format (BR-04)
  const addMinutes = (mins: number) => {
    if (!tanggal || !jam) return;

    const combinedStr = combineDateTime(tanggal, jam);
    const baseDate = new Date(combinedStr);

    // Validasi apakah pembacaan tanggal/waktu valid
    if (isNaN(baseDate.getTime())) {
      console.warn('Waktu atau tanggal tidak valid untuk penambahan menit:', combinedStr);
      return;
    }

    const newDate = new Date(baseDate.getTime() + mins * 60 * 1000);
    const hh = String(newDate.getHours()).padStart(2, '0');
    const min = String(newDate.getMinutes()).padStart(2, '0');
    setJam(`${hh}:${min}`);
  };

  // Keyword-based smart deed category auto-tagging from Nama Akta
  // const handleNamaAktaChange = (val: string) => {
  //   setNamaAkta(val);
  //   const lower = val.toLowerCase();
  //   let matchedCategory = 'Lainnya / Umum';
  //   for (const cat of DEFAULT_DEED_CATEGORIES) {
  //     if (cat.keywords.some(k => lower.includes(k))) {
  //       matchedCategory = cat.name;
  //       break;
  //     }
  //   }
  //   setJenisAkta(matchedCategory);
  // };

  // 1. Sinkronkan kamus kustom saat mount (idempoten, aman dipanggil di tiap modul)
  useEffect(() => {
    ensureDictionarySynced();
  }, []);

  // 2. Klasifikasi otomatis dengan debounce 250ms (gunakan kamus gabungan aktif)
  useEffect(() => {
    setDictionaryError(null);
    const trimmed = namaAkta.trim();
    if (!trimmed) {
      setClassification(null);
      setSelectedGroup('OTHER');
      setSelectedCategoryId(null);
      setJenisAkta('Lainnya / Umum');
      setIsManualOverride(false);
      setIsCreatingNewSub(false);
      setNewSubCategoryName('');
      setSaveAsAlias(false);
      return;
    }

    const timer = setTimeout(() => {
      const result = classifyNotaryDeed(trimmed, getActiveDictionarySync());
      setClassification(result);
      setIsManualOverride(false);
      setIsCreatingNewSub(false);
      setSaveAsAlias(false);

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

  // Calculate live delta from last committed time
  let timeDeltaLabel = '';
  if (tanggal && jam && lastCommittedTimestamp) {
    const curTimeMs = new Date(combineDateTime(tanggal, jam)).getTime();
    const lastTimeMs = new Date(lastCommittedTimestamp).getTime();
    const diffMins = Math.round((curTimeMs - lastTimeMs) / 60000);
    if (diffMins > 0) {
      timeDeltaLabel = `+${diffMins} menit setelah akta terakhir`;
    } else {
      timeDeltaLabel = `${diffMins} menit (Lebih awal / mundur - DITOLAK)`;
    }
  }

  // ESC key listener to close success popup modal
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && successAkta) {
        setSuccessAkta(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [successAkta]);

  const formatFullWaktuPembuatan = (tanggalStr: string, jamStr: string) => {
    try {
      const iso = parseDateIdToIso(tanggalStr);
      const parts = iso.split('-').map(Number);
      if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
        const dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
        const hari = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'][dateObj.getDay()];
        const cleanJam = (jamStr || '00:00').replace(/\./g, ':');
        return `${hari ? `${hari}, ` : ''}${formatDateIndoFull(tanggalStr)} • Pukul ${cleanJam} WIB`;
      }
      return `${formatDateIndoFull(tanggalStr)} • Pukul ${jamStr} WIB`;
    } catch {
      return `${formatDateIndoFull(tanggalStr)} • Pukul ${jamStr} WIB`;
    }
  };


  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) return;

    const sanitizedNamaAkta = formatDeedTitleCase(namaAkta);
    const compiledParties = paraPihak.trim() || formatPartiesToLegalString(parties);
    if (!sanitizedNamaAkta.trim() || !compiledParties) {
      setValidationError('Nama akta dan minimal satu pihak wajib diisi.');
      return;
    }

    setIsLoading(true);
    setValidationError(null);
    setDictionaryError(null);

    // Evaluasi sinkron sebagai pengaman jika form disubmit sebelum debounce selesai
    // Ganti bagian resolusi kategori & penyimpanan di dalam handleSubmit:
    // Evaluate classification synchronously so fast submits cannot bypass validation
    const latestResult = classifyNotaryDeed(namaAkta.trim(), getActiveDictionarySync());

    // Block saving if detected as PPAT / Non-Akta and the user did not manually override
    if (latestResult.status === 'OUT_OF_SCOPE' && !isManualOverride) {
      setIsLoading(false);
      setDictionaryError(
        latestResult.outOfScopeReason === 'PPAT'
          ? 'Akta PPAT tidak dapat dicatat ke dalam Buku Repertorium Notaris. Klik "Tetap Pilih Kategori Notaris Secara Manual" jika objeknya bukan hak atas tanah.'
          : 'Layanan Non-Akta (Legalisasi/Waarmerking/Covernote) dicatat di buku register khusus, bukan Repertorium Notaris.'
      );
      return;
    }

    let resolvedJenisAkta = jenisAkta;
    let resolvedGroup = selectedGroup;
    let resolvedTargetId = selectedCategoryId;
    let createdCustomCategoryId: string | null = null;

    if (isCreatingNewSub && newSubCategoryName.trim()) {
      resolvedJenisAkta = newSubCategoryName.trim();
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

    if (isCreatingNewSub && !newSubCategoryName.trim()) {
      setIsLoading(false);
      setDictionaryError('Nama sub-kategori baru wajib diisi.');
      return;
    }

    // Sifat Akta diambil otomatis dari Nama / Judul Akta untuk rekap
    // Simpan aturan ke kamus_kategori_akta secara non-blocking hanya jika berwenang & diminta pengguna
    if (canManageDictionary && resolvedGroup !== 'OTHER' && (isCreatingNewSub || saveAsAlias)) {
      const dictRes = await saveCustomDictionaryRule({
        tipe_aturan: isCreatingNewSub ? 'SUB_KATEGORI_BARU' : 'ALIAS',
        dashboard_group: resolvedGroup,
        target_category_id: isCreatingNewSub ? null : resolvedTargetId,
        nama_sub_kategori: resolvedJenisAkta,
        frasa_kunci: [namaAkta.trim()],
        actor_name: currentUser.name,
        alasan_perubahan:
          alasanKamus.trim() ||
          (isCreatingNewSub
            ? `Penambahan sub-kategori baru untuk judul "${namaAkta.trim()}"`
            : `Penambahan alias untuk kategori ${resolvedJenisAkta}`),
        contoh_judul_akta: namaAkta.trim(),
      });

      if (!dictRes.success) {
        setIsLoading(false);
        setDictionaryError(dictRes.error || 'Aturan kamus ditolak.');
        console.error('Gagal menyimpan aturan kamus:', dictRes.error);
        return;
      }

      if (isCreatingNewSub) {
        const createdCat = getActiveDictionarySync().find(
          (c) => c.id.startsWith('CUSTOM-') && c.name === resolvedJenisAkta
        );
        createdCustomCategoryId = createdCat?.id ?? null;
      }
    }

    // Bangun snapshot klasifikasi permanen agar category_id & status override tidak hilang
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
      alasan_koreksi: isManualOverride ? (alasanKamus.trim() || 'Pilihan kategori manual saat pencatatan') : null,
    };

    const res = await recordSingleAkta(
      {
        tanggal_akta: tanggal,
        jam_akta: jam,
        nama_akta: namaAkta.trim(),
        // jenis_akta: jenisAkta,
        jenis_akta: resolvedJenisAkta,
        para_pihak: compiledParties,
        sifat_akta: namaAkta.trim(),
        bentuk_dokumen: bentukDokumen,
        classification: classificationMeta
      },
      currentUser.name,
      activeRole
    );

    setIsLoading(false);

    if (res.success && res.akta) {
      setSuccessAkta(res.akta);
      setNamaAkta('');
      setSelectedGroup('OTHER');
      setSelectedCategoryId(null);

      setJenisAkta('Lainnya / Umum');
      setClassification(null);

      setIsManualOverride(false);
      setIsCreatingNewSub(false);
      setNewSubCategoryName('');
      setSaveAsAlias(false);

      setParties([
        { id: `party-${Date.now()}-1`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
        { id: `party-${Date.now()}-2`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
      ]);
      setParaPihak('');
      refreshLastCommitted();
    } else {
      setValidationError(res.error || 'Terjadi kesalahan saat memproses penomoran transaksional.');
    }
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Page Title */}
      <div>
        <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100">
          Pencatatan Akta Satuan
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Formulir presisi keyboard-first dengan alokasi nomor akta dan nomor repertorium atomik R- (FR-01, FR-02).
        </p>
      </div>

      {/* Popup Modal Alokasi Berhasil */}
      {successAkta && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6 bg-slate-900/60 dark:bg-black/75 backdrop-blur-xs animate-in fade-in duration-200"
          onClick={() => setSuccessAkta(null)}
        >
          <div
            className="relative w-full max-w-xl bg-white dark:bg-slate-900 rounded-2xl shadow-2xl border border-slate-200/90 dark:border-slate-800 p-6 sm:p-7 space-y-5 animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="success-popup-title"
          >
            {/* Tombol Tutup X */}
            <button
              type="button"
              onClick={() => setSuccessAkta(null)}
              className="absolute top-4 right-4 p-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              aria-label="Tutup"
            >
              <X className="w-5 h-5" />
            </button>

            {/* Header Modal */}
            <div className="flex items-start gap-3.5 pr-8">
              <div className="w-11 h-11 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800/80 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0 shadow-xs">
                <CheckCircle2 className="w-6 h-6 stroke-[2.2]" />
              </div>
              <div>
                <h3
                  id="success-popup-title"
                  className="text-lg sm:text-xl font-bold font-display text-slate-900 dark:text-slate-100 tracking-tight"
                >
                  Akta Berhasil Dicatat!
                </h3>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Akta berhasil dicatat di dalam sistem.
                </p>
              </div>
            </div>

            {/* Grid 2 Kolom:
                - Kolom Kiri: No. Akta (Besar) & No. Repertorium hanya value (Kecil di bawah No. Akta)
                - Kolom Kanan: Nama / Judul Akta & Waktu Pembuatan: Tanggal dan Waktu (jelas tanpa trim)
                - Status record dihilangkan */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5 sm:gap-4">
              {/* Kolom Kiri */}
              <div className="sm:col-span-5 p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 flex flex-col justify-between">
                <div className="flex flex-col items-center">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    No. Akta
                  </span>
                  <div className="text-4xl sm:text-5xl font-extrabold font-mono text-slate-900 dark:text-white tabular-nums tracking-tight mt-1">
                    {successAkta.nomor_akta}
                  </div>
                </div>

                <div className="mt-4 pt-3 border-t flex flex-col gap-1 items-center border-slate-200/80 dark:border-slate-800/80">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 block font-medium">
                    No. Repertorium
                  </span>
                  <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm sm:text-base tabular-nums">
                    {successAkta.nomor_repertorium}
                  </span>
                </div>
              </div>

              {/* Kolom Kanan */}
              <div className="sm:col-span-7 p-4 sm:p-5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/80 dark:border-slate-800/80 flex flex-col justify-between space-y-4">
                <div>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Nama / Judul Akta
                  </span>
                  <h4 className="text-base sm:text-lg font-bold text-slate-900 dark:text-slate-100 mt-1 leading-snug break-words">
                    {successAkta.nama_akta}
                  </h4>
                  {successAkta.jenis_akta && (
                    <span className="inline-block mt-2 text-[11px] font-medium text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                      {successAkta.jenis_akta}
                    </span>
                  )}
                </div>

                <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800/80">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    Waktu Pembuatan
                  </span>
                  <p className="text-xs sm:text-sm font-semibold text-slate-800 dark:text-slate-200 mt-1 leading-relaxed break-words whitespace-normal">
                    {formatFullWaktuPembuatan(successAkta.tanggal_akta, successAkta.jam_akta)}
                  </p>
                </div>
              </div>
            </div>

            {/* Footer Aksi */}
            <div className="flex flex-col-reverse sm:flex-row items-center justify-end gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80">
              <Button
                type="button"
                variant="outline"
                size="md"
                onClick={() => setSuccessAkta(null)}
                className="w-full sm:w-auto"
              >
                Catat Akta Baru
              </Button>
              {onNavigateToRepertorium && (
                <Button
                  type="button"
                  variant="primary"
                  size="md"
                  onClick={() => {
                    setSuccessAkta(null);
                    onNavigateToRepertorium();
                  }}
                  icon={<ArrowRight className="w-4 h-4" />}
                  className="w-full sm:w-auto"
                >
                  Buka di Buku Notaris
                </Button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Main Split Layout: Form (Left) & Live Guard / Preview (Right) */}
      <div className="flex flex-col-reverse lg:grid lg:grid-cols-12 gap-6 items-start">
        {/* Form Container (7 Columns) */}
        <div className="lg:col-span-7 space-y-4 w-full min-w-0">
          <form
            onSubmit={handleSubmit}
            className="p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5 w-full min-w-0 overflow-hidden"
          >
            {/* Header Form */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Data Waktu dan Isi Akta Notaris
              </span>
              <span className="hidden sm:block text-[11px] text-slate-400 font-mono">
                Tab / Enter untuk navigasi
              </span>
            </div>

            {/* Row 1: Tanggal Akta (Default Hari Ini) & Jam Akta (TimePicker24 Popover) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <DateMaskInput
                label="Tanggal Akta"
                value={tanggal}
                onChange={(newVal) => setTanggal(newVal)}
                minDate={minDate}
                maxDate={maxDate}
                required
                helperText={`Perhatikan tanggal akta: tidak boleh lebih awal dari akta terakhir ${lastCommittedTimestamp ? formatDateTimeWIB(lastCommittedTimestamp) : 'Belum ada data'
                  }.`}
              />

              <div>
                <TimePicker24
                  label="Jam Akta (WIB)"
                  value={jam}
                  onChange={(newJam) => setJam(newJam)}
                  helperText="Format 24 jam. Minimal selisih 5 menit (2 menit khusus Fidusia)"
                />

                {/* Tactical Quick Jump Chips (BR-04) */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap w-full">
                  <span className="text-[11px] text-slate-400 font-medium shrink-0">Tambah:</span>
                  {[5, 10, 15, 30].map(mins => (
                    <button
                      key={mins}
                      type="button"
                      onClick={() => addMinutes(mins)}
                      className="text-[11px] px-2 py-0.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-sky-50 hover:text-sky-700 dark:hover:bg-sky-950/60 dark:hover:text-sky-300 text-slate-700 dark:text-slate-300 font-mono border border-slate-200/60 dark:border-slate-700/60 transition-colors cursor-pointer"
                    >
                      +{mins}m
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Row 2: Nama / Judul Akta */}
            <div>
              <Input
                label="Nama / Judul Akta"
                placeholder="Contoh: Pelepasan Hak"
                value={namaAkta}
                onChange={(e) => setNamaAkta(e.target.value)}
                onBlur={() => setNamaAkta((prev) => formatDeedTitleCase(prev))}
                helperText="Kategori otomatis terklasifikasi dari judul akta tanpa perlu input manual"
                className="font-mono text-sm py-2.5 sm:py-3 bg-white dark:bg-slate-900"
                required
              />
              {/* Subtle Auto-Categorization Badge */}
              {/* {namaAkta.trim() && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Tag className="w-3 h-3 text-sky-500" />
                  <span>Kategori Otomatis:</span>
                  <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                    {jenisAkta}
                  </span>
                  <span className="text-[10px] text-slate-400">(Bentuk Dokumen: Minuta)</span>
                </div>
              )} */}

              {/* Subtle Auto-Categorization Badge */}
              {/* {namaAkta.trim() && (
                <div className="mt-1.5 flex items-center gap-1.5 flex-wrap text-[11px] text-slate-500 dark:text-slate-400">
                  <Tag className="w-3 h-3 text-sky-500 shrink-0" />
                  <span>Kategori:</span>

                  {classification?.status === 'AUTO' ? (
                    <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                      {jenisAkta}
                    </span>
                  ) : (
                    <select
                      value={jenisAkta}
                      onChange={(e) => setJenisAkta(e.target.value)}
                      className={`font-semibold px-2 py-0.5 rounded border text-[11px] cursor-pointer focus:outline-none ${classification?.status === 'REVIEW'
                        ? 'text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/60 border-amber-300 dark:border-amber-800'
                        : 'text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 border-slate-300 dark:border-slate-700'
                        }`}
                    >
                      {ALL_GROUP_OPTIONS.map((groupLabel) => (
                        <option key={groupLabel} value={groupLabel}>
                          {groupLabel}
                        </option>
                      ))}
                    </select>
                  )}

                  {classification?.status === 'REVIEW' && (
                    <span className="text-[10px] text-amber-600 dark:text-amber-400">
                      (Saran otomatis — silakan ubah jika kurang sesuai)
                    </span>
                  )}

                  {(!classification || classification.status === 'UNKNOWN') && (
                    <span className="text-[10px] text-slate-400">
                      (Pilih kategori secara manual)
                    </span>
                  )}
                </div>
              )} */}

              {/* Daftar sub-kategori aktif berdasarkan kelompok makro yang dipilih */}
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
                              {canManageDictionary && (
                                <option value="__NEW__">+ Buat Sub-Kategori Baru...</option>
                              )}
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
                        {/* Opsi tata kelola kamus khusus NOTARIS / ADMIN */}
                        {canManageDictionary && selectedGroup !== 'OTHER' && !isCreatingNewSub && selectedCategoryId && (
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

            {/* Row 3: Format Penulisan Para Pihak (Iteratif, Multiple Anggota/Persetujuan, QQ di Baris Akhir) */}
            <PartyBuilder
              parties={parties}
              onChange={handlePartiesChange}
              compiledText={paraPihak}
              onCompiledTextChange={(text) => setParaPihak(text)}
            />

            {validationError && (
              <AlertBanner
                type="error"
                title={
                  validationError.includes('E-KRONO') || validationError.includes('lebih awal') || validationError.includes('Interval')
                    ? "Pelanggaran Validasi Kronologis (SRS BR-05 / BR-06)"
                    : validationError.includes('uk_periode_nomor_akta') || validationError.includes('duplicate key')
                      ? "Duplikasi Nomor Akta (Constraint: uk_periode_nomor_akta)"
                      : validationError.includes('Supabase Error')
                        ? "Kesalahan Basis Data Supabase"
                        : "Validasi Formulir Ditolak"
                }
                message={validationError}
              />
            )}

            {dictionaryError && (
              <AlertBanner
                type="error"
                title="Aturan Kamus Kategori Akta Ditolak"
                message={dictionaryError}
              />
            )}

            {/* Submit Action */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex flex-col-reverse sm:flex-row items-stretch sm:items-center sm:justify-end gap-3">
              {/* Tombol Aksi */}
              <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-2 w-full sm:w-auto">
                <Button
                  type="button"
                  variant="outline"
                  size="md"
                  onClick={() => {
                    setNamaAkta('');
                    setParties([
                      { id: `party-${Date.now()}-1`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
                      { id: `party-${Date.now()}-2`, primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
                    ]);
                    setParaPihak('');
                  }}
                  className="w-full sm:w-auto justify-center"
                >
                  Reset Form
                </Button>
                <Button
                  type="submit"
                  variant="gradient"
                  size="md"
                  isLoading={isLoading}
                  disabled={Boolean(validationError)}
                  icon={<ShieldCheck className="w-4 h-4" />}
                  className="w-full sm:w-auto justify-center"
                >
                  Alokasikan dan Simpan
                </Button>
              </div>
            </div>

          </form>
        </div>


        {/* Live Transaction Preview & Chronology Guard (5 Columns) */}
        <div className="lg:col-span-5 space-y-4">

          {/* Card: Rujukan Akta Terakhir Committed */}
          <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Riwayat Terbaru</p>
                  <p className="text-xs font-bold text-slate-900 dark:text-slate-100">Akta terakhir dicatat</p>
                </div>
              </div>
              <span className="rounded-full bg-sky-500/10 px-2.5 py-0.5 text-xs font-semibold text-sky-600 dark:text-sky-400">
                {lastActorName || (lastDeed as any)?.actor_name || (lastDeed as any)?.created_by || 'Sistem'}
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 space-y-2 text-xs">
              {isInitialLoading ? (
                /* Skeleton Loader saat data diproses */
                <div className="animate-pulse grid gap-3 px-2 py-2 sm:grid-cols-[auto_1fr] sm:items-center">
                  <div className="h-14 w-20 bg-slate-200 dark:bg-slate-800 rounded-xl" />
                  <div className="space-y-2 min-w-0">
                    <div className="h-4 w-3/4 bg-slate-200 dark:bg-slate-800 rounded" />
                    <div className="h-3 w-1/2 bg-slate-200 dark:bg-slate-800 rounded" />
                  </div>
                </div>
              ) : (
                <div className="grid gap-3 px-2 py-2 grid-cols-[auto_1fr] sm:items-center">
                  {/* Sisi Kiri: Nomor Akta (Besar) & Repertorium (Kecil Hijau) */}
                  <div className="rounded-xl px-3 py-2 text-center">
                    <p className="text-[9px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Nomor</p>
                    <p className="mt-0.5 text-2xl font-bold tabular-nums text-slate-900 dark:text-slate-100">
                      {lastDeed ? `${lastDeed.nomor_akta}` : (nextExpectedAktaNo > 1 ? `${nextExpectedAktaNo - 1}` : '0')}
                    </p>
                    <p className="mt-0.5 font-mono text-xs font-bold text-emerald-600 dark:text-emerald-400">
                      {lastDeed ? `R-${lastDeed.nomor_repertorium}` : (nextExpectedRepNo > 1 ? `R-${nextExpectedRepNo - 1}` : 'R-0')}
                    </p>
                  </div>

                  {/* Sisi Kanan: Judul Akta & Catatan BR-06 */}
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {lastDeed?.nama_akta || 'Belum ada akta tercatat (Basis Data Kosong)'}
                    </p>
                    <p className="text-[10px] leading-snug text-slate-500 dark:text-slate-400">
                      {lastDeed?.para_pihak || 'Belum ada akta tercatat (Basis Data Kosong)'}
                    </p>
                  </div>
                </div>
              )}
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-2.5 border-t border-slate-200/60 dark:border-slate-800">
                <span>Waktu Tercatat:</span>
                {isInitialLoading ? (
                  <div className="h-3.5 w-24 bg-slate-200 dark:bg-slate-800 rounded animate-pulse" />
                ) : (
                  <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                    {lastCommittedTimestamp ? formatDateTimeWIB(lastCommittedTimestamp) : 'Belum ada data'}
                  </span>
                )}
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Sistem menolak pencatatan terlambat (akta yang waktunya mendahului atau sama dengan akta terakhir dicatat).<span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">BR-06</span>
            </p>
          </div>

          {/* Card: Live Alokasi Pratinjau */}
          <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Alokasi Penomoran</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                Live State
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <span className="text-[9px] sm:text-[10px] uppercase font-bold text-slate-500">Nomor Akta Berikutnya</span>
                <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  No. {nextExpectedAktaNo}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Bulan {getPeriodeMonth(tanggal)}</p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <span className="text-[9px] sm:text-[10px] uppercase font-bold text-slate-500">No. Repertorium (R-)</span>
                <p className="text-2xl font-extrabold font-display text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  R-{nextExpectedRepNo}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Kumulatif tanpa reset</p>
              </div>
            </div>

            {/* Validation State Badge */}
            <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${validationError
              ? 'bg-rose-50/80 dark:bg-rose-950/40 border-rose-200 dark:border-rose-900 text-rose-900 dark:text-rose-200'
              : 'bg-emerald-50/80 dark:bg-emerald-950/40 border-emerald-200 dark:border-emerald-900 text-emerald-900 dark:text-emerald-200'
              }`}>
              {validationError ? (
                <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              )}
              <div className="flex-1">
                <p className="font-bold">
                  {validationError ? 'Validasi Kronologis Gagal' : 'Validasi Kronologi Lolos'}
                </p>
                <p className="text-[11px] mt-0.5 leading-relaxed">
                  {validationError || `${timeDeltaLabel}. Memenuhi syarat interval minimal 5 menit.`}
                </p>
              </div>
            </div>
          </div>

        </div>
      </div >
    </div >
  );
};