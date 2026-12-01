import React, { useState, useEffect, useMemo, useRef } from 'react';
import { Button } from '../../components/ui/Button';
import { generateOfficialReportPdf } from '../../services/exportService';
import { exportReportToExcel } from '../../utils/excelParser';
import { DateMaskInput } from '../../components/ui/DateMaskInput';
import { formatDateIndo, formatPeriodeNama, parseDateIdToIso, BULAN_INDO, formatDateNumeric } from '../../utils/dateFormatter';
import { formatParaPihakMultilist, formatSpelledPage, numberToWords, spellDay } from '../../utils/spellNumber';
import { NOTARY_OFFICE_CONFIG } from '../../core/config/constants';
import { MonthlyReportMetadata, MonthlyReportRow } from '../../types';
import {
  fetchMergedDeedsForReport,
  fetchReportPeriodSummary,
  ReportPeriodSummary,
  UnifiedDeed
} from '../../services/aktaKhususService';
import { useAuth } from '../../context/AuthContext';
import { getSupabaseClient } from '../../core/supabase/client';
import {
  FileSpreadsheet,
  FileDown,
  FileText,
  Scale,
  RefreshCw,
  Database,
  ChevronLeft,
  ChevronRight,
  Scroll,
  Minus,
  Plus,
  CalendarDays,
} from 'lucide-react';
import { BadgeSelect } from '../../components/ui/BadgeSelect';

export const LaporanBulananPage: React.FC<{ onNavigateToCatat?: () => void }> = ({ }) => {
  useAuth();

  // Scalable period selection state: Year & Month
  const now = new Date();
  const [selectedYear, setSelectedYear] = useState<string>(String(now.getFullYear()));
  const [selectedMonthNum, setSelectedMonthNum] = useState<number>(now.getMonth() + 1);
  const selectedMonth = `${selectedYear}-${String(selectedMonthNum).padStart(2, '0')}`;
  const isInitialMountStartedRef = useRef<boolean>(false);

  // Hitung tanggal terakhir pada bulan & tahun terpilih
  const [yearNum, monthNum] = [parseInt(selectedYear, 10), selectedMonthNum];
  const lastDayNum = new Date(yearNum, monthNum, 0).getDate(); // Menghasilkan tanggal 28/29/30/31
  const lastDateIso = `${selectedMonth}-${String(lastDayNum).padStart(2, '0')}`;
  const tanggalCetakTerakhir = formatDateIndo(lastDateIso);

  // State for dynamic Wasiat reporting input
  const todayIso = new Date().toISOString().substring(0, 10); // Format "YYYY-MM-DD"
  const [tanggalWasiat, setTanggalWasiat] = useState<string>(todayIso);
  const [jumlahWasiat, setJumlahWasiat] = useState<number>(0);

  const [periodSummary, setPeriodSummary] = useState<ReportPeriodSummary[]>([]);
  const [deeds, setDeeds] = useState<UnifiedDeed[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [lastSyncTime, setLastSyncTime] = useState<string>('');
  const [isSupabaseActive, setIsSupabaseActive] = useState<boolean>(false);

  const hasInitializedRef = useRef<boolean>(false);
  const lastRequestedMonthRef = useRef<string | null>(null);
  const selectedMonthRef = useRef(selectedMonth);
  const requestIdRef = useRef<number>(0);

  useEffect(() => {
    selectedMonthRef.current = selectedMonth;
  }, [selectedMonth]);

  // Fetch detail akta untuk 1 bulan target dengan proteksi race condition
  const loadMonthDeeds = async (targetMonth: string, isManualSync = false) => {
    const currentReqId = ++requestIdRef.current;
    if (isManualSync) setIsSyncing(true);
    else setIsLoading(true);
    setLoadError(null);

    try {
      const data = await fetchMergedDeedsForReport(targetMonth);
      if (currentReqId === requestIdRef.current) {
        setDeeds(data);
        lastRequestedMonthRef.current = targetMonth;
        setLastSyncTime(
          new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) + ' WIB'
        );
      }
    } catch (err) {
      if (currentReqId === requestIdRef.current) {
        console.error('Error loading month report data:', err);
        setLoadError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      if (currentReqId === requestIdRef.current) {
        setIsLoading(false);
        setIsSyncing(false);
      }
    }
  };

  // Load summary semua periode & detail akta bulan aktif (initial load & tombol Perbarui Data)
  const loadData = async (manualSync = false) => {
    if (manualSync) setIsSyncing(true);
    else setIsLoading(true);
    setLoadError(null);

    try {
      const client = getSupabaseClient();
      setIsSupabaseActive(Boolean(client));

      const summary = await fetchReportPeriodSummary();
      setPeriodSummary(summary);

      let targetMonth = selectedMonthRef.current;

      if (!hasInitializedRef.current && summary.length > 0) {
        const validPeriods = summary
          .map(s => s.periode.substring(0, 7))
          .filter(p => /^\d{4}-\d{2}$/.test(p))
          .sort((a, b) => b.localeCompare(a));

        if (validPeriods.length > 0) {
          hasInitializedRef.current = true;
          targetMonth = validPeriods[0];
          lastRequestedMonthRef.current = targetMonth;
          const [y, m] = targetMonth.split('-');
          setSelectedYear(y);
          setSelectedMonthNum(parseInt(m, 10));
        }
      } else {
        hasInitializedRef.current = true;
      }

      await loadMonthDeeds(targetMonth, manualSync);
    } catch (err) {
      console.error('Error loading report summary:', err);
      setLoadError(err instanceof Error ? err.message : String(err));
      setIsLoading(false);
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    if (isInitialMountStartedRef.current) return;
    isInitialMountStartedRef.current = true;
    loadData();
  }, []);

  // Fetch ulang hanya saat pengguna mengganti bulan/tahun
  useEffect(() => {
    if (
      !hasInitializedRef.current ||
      !selectedMonth ||
      selectedMonth === lastRequestedMonthRef.current
    ) {
      return;
    }

    loadMonthDeeds(selectedMonth);
  }, [selectedMonth]);

  // Agregasi jumlah akta per tahun & per bulan dari periodSummary
  const { availableYears, yearStats, periodsWithData } = useMemo(() => {
    const yearMap: Record<string, { total: number; months: Record<number, number> }> = {};
    const periodMap: Record<string, number> = {};

    periodSummary.forEach(({ periode, jumlah_akta }) => {
      const pKey = periode.substring(0, 7);
      if (pKey && /^\d{4}-\d{2}$/.test(pKey)) {
        const count = Number(jumlah_akta) || 0;
        periodMap[pKey] = count;

        const [yStr, mStr] = pKey.split('-');
        const m = parseInt(mStr, 10);
        if (!yearMap[yStr]) {
          yearMap[yStr] = {
            total: 0,
            months: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 }
          };
        }

        yearMap[yStr].total += count;
        yearMap[yStr].months[m] = (yearMap[yStr].months[m] || 0) + count;
      }
    });

    const currentYearStr = String(new Date().getFullYear());
    if (!yearMap[currentYearStr]) {
      yearMap[currentYearStr] = {
        total: 0,
        months: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0, 7: 0, 8: 0, 9: 0, 10: 0, 11: 0, 12: 0 }
      };
    }

    const availableYears = Object.keys(yearMap).sort((a, b) => b.localeCompare(a));
    const periodsWithData = Object.keys(periodMap)
      .sort((a, b) => b.localeCompare(a))
      .map(pKey => ({
        value: pKey,
        label: `${formatPeriodeNama(pKey)} (${periodMap[pKey]} Akta)`,
        count: periodMap[pKey]
      }));

    return {
      availableYears,
      yearStats: yearMap,
      periodsWithData
    };
  }, [periodSummary]);

  // Stepper controls for continuous sequential audit
  const handlePrevMonth = () => {
    if (selectedMonthNum > 1) {
      setSelectedMonthNum(prev => prev - 1);
    } else {
      const prevYear = String(parseInt(selectedYear, 10) - 1);
      setSelectedYear(prevYear);
      setSelectedMonthNum(12);
    }
  };

  const handleNextMonth = () => {
    if (selectedMonthNum < 12) {
      setSelectedMonthNum(prev => prev + 1);
    } else {
      const nextYear = String(parseInt(selectedYear, 10) + 1);
      setSelectedYear(nextYear);
      setSelectedMonthNum(1);
    }
  };

  const handleQuickJump = (periodVal: string) => {
    if (periodVal && periodVal.includes('-')) {
      const [y, m] = periodVal.split('-');
      setSelectedYear(y);
      setSelectedMonthNum(parseInt(m, 10));
    }
  };

  const yearOptions = availableYears.map((yr) => ({
    value: String(yr),
    label: String(yr),
    badge: `${yearStats[yr]?.total || 0} Akta`
  }));

  // Quick Jumper Options
  const quickJumpOptions = periodsWithData
    .filter(p => p.value.startsWith(`${selectedYear}-`))
    .map(p => {
      const match = p.label.match(
        /^(.*?)\s*\(([\d.,]+)\s*Akta\)$/i
      );

      return {
        value: p.value,
        label: match ? match[1] : p.label,
        badge: match ? `${match[2]} Akta` : undefined
      };
    });

  const totalAkta = deeds.length;
  const totalAktif = deeds.filter(d => d.status === 'AKTIF').length;
  const totalBatal = deeds.filter(d => d.status === 'BATAL').length;
  const firstRep = deeds.length > 0 ? deeds[0].nomor_repertorium : 0;
  const lastRep = deeds.length > 0 ? deeds[deeds.length - 1].nomor_repertorium : 0;
  const firstAkta = deeds.length > 0 ? deeds[0].nomor_akta : 0;
  const lastAkta = deeds.length > 0 ? deeds[deeds.length - 1].nomor_akta : 0;

  // Resolved dynamic values for narrative text
  const isoTanggalWasiat = parseDateIdToIso(tanggalWasiat) || todayIso;
  const formattedTanggalWasiatIndo = formatDateIndo(isoTanggalWasiat);
  const spelledDayWasiat = spellDay(isoTanggalWasiat);
  const formattedJumlahWasiatText = jumlahWasiat === 0 ? '0 (Nihil)' : `${jumlahWasiat} ( ${numberToWords(jumlahWasiat)} )`;

  const metadata: MonthlyReportMetadata = {
    periodeBulanTahun: formatPeriodeNama(selectedMonth),
    periodeDate: `${selectedMonth}-01`,
    namaNotaris: NOTARY_OFFICE_CONFIG.fullName,
    jabatan: NOTARY_OFFICE_CONFIG.roleTitle,
    alamatKantor: NOTARY_OFFICE_CONFIG.address,
    totalAkta,
    totalAktif,
    totalBatal,
    nomorAwalRepertorium: firstRep,
    nomorAkhirRepertorium: lastRep,
    nomorAwalAkta: firstAkta,
    nomorAkhirAkta: lastAkta,
    tanggalCetak: tanggalCetakTerakhir,
    tanggalWasiat: formatDateNumeric(tanggalWasiat),
    jumlahWasiat
  };

  const reportRows: MonthlyReportRow[] = deeds.map(d => ({
    nomor_urut: d.nomor_repertorium,
    nomor_bulanan: d.nomor_akta,
    tanggal_akta: formatDateNumeric(d.tanggal_akta),
    sifat_akta: d.nama_akta,
    nama_penghadap: formatParaPihakMultilist(d.para_pihak),
    is_batal: d.status === 'BATAL',
    keterangan: d.status === 'BATAL' ? 'BATAL' : 'AKTIF'
  }));

  const [isExportingExcel, setIsExportingExcel] = useState<boolean>(false);

  const handleDownloadPdf = () => {
    generateOfficialReportPdf(metadata, reportRows);
  };

  const handleDownloadExcel = async () => {
    try {
      setIsExportingExcel(true);
      await exportReportToExcel(metadata, reportRows);
    } catch (err) {
      console.error('Gagal mengekspor laporan Excel:', err);
    } finally {
      setIsExportingExcel(false);
    }
  };

  const currentYearTotal = yearStats[selectedYear]?.total || 0;

  return (
    <div className="space-y-6 max-w-6xl">
      {loadError && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700 dark:border-rose-900 dark:bg-rose-950/30 dark:text-rose-300">
          Gagal memuat data laporan: {loadError}
        </div>
      )}

      {/* Title & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-4 flex-wrap">
            <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100">
              Laporan Bulanan
            </h2>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded-full flex items-center gap-1 border ${isSupabaseActive
              ? 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200/60 dark:border-emerald-800/60'
              : 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200/60 dark:border-amber-800/60'
              }`}>
              <Database className="w-3 h-3" />
              <span>{isSupabaseActive ? 'Data Realtime' : 'Local Storage'}</span>
            </span>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Laporan bulanan Notaris, menampilkan data akta yang tercatat pada periode yang dipilih.
          </p>
        </div>

        <div className="flex items-center gap-2 justify-center flex-wrap">
          <Button
            size="sm"
            variant="outline"
            onClick={() => loadData(true)}
            isLoading={isSyncing}
            icon={<RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} />}
            title="Segarkan data dari database"
          >
            Perbarui Data
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={handleDownloadExcel}
            isLoading={isExportingExcel}
            icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
          >
            Unduh Excel
          </Button>
          <Button
            size="sm"
            variant="gradient"
            onClick={handleDownloadPdf}
            icon={<FileDown className="w-4 h-4" />}
          >
            Cetak PDF
          </Button>
        </div>
      </div>

      {/* Input Panel untuk Daftar Wasiat */}
      <div className="p-4 rounded-2xl border border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/20 shadow-xs space-y-3">
        <div className="flex items-center gap-2 text-sky-800 dark:text-sky-300 font-bold text-xs uppercase tracking-wider">
          <Scroll className="w-4 h-4 text-sky-600" />
          <span>Pengaturan Laporan Daftar Wasiat Online</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 items-start">
          <DateMaskInput
            label="Tanggal Pengiriman Wasiat"
            value={tanggalWasiat}
            onChange={(newVal) => setTanggalWasiat(newVal)}
            required
            helperText="Tanggal pelaporan ke Kantor Pusat Daftar Wasiat."
          />

          <div className="space-y-1.5">
            {/* Label Header & Reset / Status Badge */}
            <div className="flex items-center justify-between">
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Jumlah Akta Wasiat
              </label>
              {jumlahWasiat > 0 ? (
                <button
                  type="button"
                  onClick={() => setJumlahWasiat(0)}
                  className="text-[10px] font-mono text-sky-600 dark:text-sky-400 hover:underline cursor-pointer bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60"
                >
                  Reset ke 0 (Nihil)
                </button>
              ) : (
                <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500 bg-slate-100 dark:bg-slate-800/60 px-1.5 py-0.5 rounded border border-slate-200/60 dark:border-slate-700/60">
                  Nihil
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              {/* Stepper Control (Tinggi diselaraskan h-[44px] dengan DateMaskInput) */}
              <div className="inline-flex items-center h-[44px] rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-2xs">
                <button
                  type="button"
                  onClick={() => setJumlahWasiat((prev) => Math.max(0, prev - 1))}
                  disabled={jumlahWasiat <= 0}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30 disabled:hover:bg-transparent transition-colors cursor-pointer"
                  title="Kurangi Jumlah Wasiat"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>

                <input
                  type="text"
                  inputMode="numeric"
                  pattern="[0-9]*"
                  value={jumlahWasiat}
                  onChange={(e) => {
                    const cleaned = e.target.value.replace(/\D/g, '');
                    const val = parseInt(cleaned, 10);
                    setJumlahWasiat(isNaN(val) ? 0 : val);
                  }}
                  className="w-10 text-center text-xs sm:text-sm font-bold font-mono bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                />

                <button
                  type="button"
                  onClick={() => setJumlahWasiat((prev) => prev + 1)}
                  className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                  title="Tambah Jumlah Wasiat"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Dynamic Status Badge (Tinggi h-[38px] sejajar dengan Stepper) */}
              <span
                className={`h-[38px] inline-flex items-center text-xs font-semibold px-3 rounded-xl border font-mono ${jumlahWasiat === 0
                  ? 'bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                  : 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800'
                  }`}
              >
                {jumlahWasiat === 0 ? '0 (Nihil)' : `${jumlahWasiat} Akta`}
              </span>
            </div>

            {/* Helper Text (Diselaraskan ke text-[10px] text-slate-400) */}
            <p className="text-[10px] text-slate-400 dark:text-slate-500">
              Jumlah akta wasiat yang dibuat pada bulan {metadata.periodeBulanTahun}.
            </p>
          </div>
        </div>
      </div>

      {/* Scalable Multi-Tier Period Navigation Panel (Tahun & Grid 12 Bulan) */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4">
        {/* Tier 1: Year Selector & Summary */}
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 pb-3 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs font-semibold text-slate-500 tracking-wider flex items-center gap-1.5 mr-1 shrink-0">
              <CalendarDays className="w-3.5 h-3.5 text-sky-600" />
              Tahun
            </span>

            <div className="w-fit">
              <BadgeSelect
                value={String(selectedYear)}
                onChange={(value) => setSelectedYear((value))}
                options={yearOptions}
                placeholder="Pilih Tahun"
                triggerClassName="!py-1.5 !px-3 !rounded-xl"
                menuClassName="!w-[190px]"
                maxMenuHeight={256}
                title="Pilih Tahun Data Akta"
              />
            </div>
          </div>

          <div className="flex items-center gap-2 self-end sm:self-center">
            {/* Quick Jumper Dropdown for Direct Access */}
            <div className="flex items-center gap-1.5 ">
              <span className="text-[11px] text-slate-400 hidden md:inline">Lompat Cepat:</span>
              <div>
                <BadgeSelect
                  value={selectedMonth}
                  onChange={handleQuickJump}
                  options={quickJumpOptions}
                  placeholder="Pilih Periode"
                  title="Quick Jump to Month with Data"
                  triggerClassName="!py-1.5 !px-3 !rounded-xl"
                  maxMenuHeight={256}
                />
              </div>
            </div>

          </div>
        </div>

        {/* Tier 2: 12-Month Interactive Grid for Selected Year */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 mb-2">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
              <span className="text-xs font-bold text-slate-700 dark:text-slate-300">
                Pilih Bulan Laporan
              </span>
              <span className="text-xs font-semibold text-slate-500">
                Tahun {selectedYear} ({currentYearTotal} Total Akta)
              </span>
            </div>
            <span className="text-[11px] font-mono text-slate-400">
              {lastSyncTime ? `Terakhir diperbarui: ${lastSyncTime}` : ''}
            </span>

          </div>

          <div className="grid grid-flow-col grid-rows-2 auto-cols-[minmax(100px,1fr)] sm:grid-flow-row sm:grid-rows-none sm:auto-cols-auto sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-6 overflow-x-auto sm:overflow-x-visible gap-2 pb-2">

            {BULAN_INDO.map((namaBulan, idx) => {
              const mNum = idx + 1;
              const isSelected = selectedMonthNum === mNum;
              const count = yearStats[selectedYear]?.months[mNum] || 0;
              return (
                <button
                  key={mNum}
                  type="button"
                  onClick={() => setSelectedMonthNum(mNum)}
                  className={`p-2.5 rounded-xl text-center border transition-all cursor-pointer flex flex-col justify-between min-h-[64px] ${isSelected
                    ? 'bg-sky-50 dark:bg-sky-950/60 border-sky-500 dark:border-sky-500 shadow-xs ring-2 ring-sky-500/25'
                    : count > 0
                      ? 'bg-white dark:bg-slate-900 border-emerald-300 dark:border-emerald-800 hover:border-emerald-500'
                      : 'bg-slate-50/60 dark:bg-slate-900/40 border-slate-200 dark:border-slate-800 hover:border-slate-300'
                    }`}
                >
                  <span className={`text-xs ${isSelected
                    ? 'text-sky-700 dark:text-sky-300 font-extrabold'
                    : count > 0
                      ? 'text-slate-900 dark:text-slate-100 font-bold'
                      : 'text-slate-500 dark:text-slate-400 font-medium'
                    }`}>
                    {namaBulan}
                  </span>

                  <span className={`text-[10px] font-mono mt-1 font-semibold ${isSelected
                    ? 'text-sky-700 dark:text-sky-300 font-bold'
                    : count > 0
                      ? 'text-emerald-600 dark:text-emerald-400 font-bold'
                      : 'text-slate-400 dark:text-slate-600'
                    }`}>
                    {count > 0 ? `${count} Akta` : 'Nihil'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Tier 3: Sequential Auditor Stepper (1-Click Audit Navigation) */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={handlePrevMonth}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer order-2 sm:order-1"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
            <span>Bulan Sebelumnya</span>
          </button>

          <div className="flex flex-col items-center gap-1 order-1 sm:order-2">
            <span className="text-[10px] text-slate-400 uppercase font-bold tracking-wider">
              Periode Terpilih
            </span>

            {/* Modern Badge Container */}
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-100 dark:bg-slate-800/80 border border-slate-200/80 dark:border-slate-700/60 shadow-2xs">
              <span className="text-xs font-extrabold text-slate-900 dark:text-slate-100 font-display">
                {formatPeriodeNama(selectedMonth)}
              </span>
              <span className="w-1 h-1 rounded-full bg-slate-300 dark:bg-slate-600" />
              <span className={`text-[11px] font-mono font-bold px-2 py-0.5 rounded-full ${totalAkta > 0
                ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-slate-200/60 dark:bg-slate-700/60 text-slate-500 dark:text-slate-400'
                }`}>
                {totalAkta} Akta
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleNextMonth}
            className="w-full sm:w-auto flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors cursor-pointer order-3"
          >
            <span>Bulan Berikutnya</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Metric Cards for Active Month */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-center">
        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Volume Akta ({formatPeriodeNama(selectedMonth)})</span>
          <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {totalAkta} Akta
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {totalAktif} Aktif · {totalBatal} Batal
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Rentang Nomor Akta Bulanan</span>
          <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {totalAkta > 0 ? `No. ${firstAkta} s/d ${lastAkta}` : 'Nihil'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Reset ke No. 1 tiap bulan (BR-01)</p>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Rentang Repertorium</span>
          <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {totalAkta > 0 ? `R-${firstRep} s/d R-${lastRep}` : 'Nihil'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Kumulatif tunggal tanpa sela (BR-02)</p>
        </div>
      </div>

      {/* Authentic Parchment/Sheet Preview */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-6 sm:p-12 space-y-8 text-slate-900 dark:text-slate-100 max-h-[800px] overflow-y-auto custom-scrollbar">
        {/* Kop Surat Notaris */}
        <div className="text-center pb-6 border-b-2 border-slate-900 dark:border-slate-200 space-y-1.5 relative">
          <div className="w-12 h-12 mx-auto mb-2 rounded-2xl bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 flex items-center justify-center font-bold shadow-md">
            <Scale className="w-6 h-6 text-sky-400 dark:text-slate-900" />
          </div>
          <h3 className="text-base sm:text-xl font-extrabold font-serif uppercase tracking-wider">
            KANTOR NOTARIS & PPAT LIA AMALIA, S.H.
          </h3>
          <p className="text-xs font-serif text-slate-600 dark:text-slate-400 font-semibold">
            {NOTARY_OFFICE_CONFIG.decreeNumber}
          </p>
          <p className="text-xs text-slate-500">
            {NOTARY_OFFICE_CONFIG.address} | Telp: {NOTARY_OFFICE_CONFIG.phone}
          </p>
        </div>

        {/* Judul & Kata Pengantar (FR-12) */}
        <div className="space-y-4 max-w-4xl mx-auto">
          <div className="text-center space-y-1">
            <h4 className="text-sm sm:text-base font-bold uppercase underline tracking-wide font-serif">
              LAPORAN BULANAN
            </h4>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
              Periode Bulan: {metadata.periodeBulanTahun}
            </p>
          </div>

          <div className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 text-justify font-serif space-y-2">
            <p>
              Pada hari ini, {spelledDayWasiat}, {formattedTanggalWasiatIndo}, telah dikirim ke Kantor Pusat Daftar Wasiat Departemen Kehakiman dan HAM RI di Jakarta, I (satu) buah daftar wasiat secara online tertanggal {formattedTanggalWasiatIndo}, {formattedJumlahWasiatText} Akta Wasiat untuk bulan {metadata.periodeBulanTahun}, sesuai dengan pasal 16 ayat 1 huruf l, UU No. 30/2004.
            </p>
            <p>
              Mulai tanggal {deeds.length > 0 ? formatDateIndo(deeds[0].tanggal_akta) : '-'} s.d. {deeds.length > 0 ? formatDateIndo(deeds[deeds.length - 1].tanggal_akta) : '-'}, Jumlah akta yang dibuat / dikeluarkan tercatat {totalAkta} ( {numberToWords(totalAkta)} ) buah akta.
            </p>
          </div>
        </div>

        {/* 5-Column Legal Table (FR-12 & K-05) */}
        <div className="overflow-x-auto border border-slate-300 dark:border-slate-700 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-b border-slate-300 dark:border-slate-700 font-bold">
              <tr>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 text-center w-20">
                  No. Urut
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 text-center w-20">
                  No. Bulanan
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 w-32 text-center">
                  Tanggal Akta
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 text-center">
                  Sifat Akta
                </th>
                <th className="p-3">
                  Nama Penghadap dan/atau yang Diwakili/Kuasa
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-12 px-6 text-center text-slate-400 font-sans">
                    <RefreshCw className="w-8 h-8 text-sky-500 mx-auto mb-2 animate-spin" />
                    <p className="font-semibold text-sm text-slate-600 dark:text-slate-400">
                      Memuat data akta...
                    </p>
                  </td>
                </tr>
              ) : deeds.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 px-6 text-center text-slate-400 font-sans">
                    <FileText className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto mb-2" />
                    <p className="font-semibold text-sm text-slate-600 dark:text-slate-400">
                      Nihil / Belum Ada Akta Tercatat pada Bulan {metadata.periodeBulanTahun}
                    </p>
                    <p className="text-xs text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
                      Sesuai ketentuan UUJN dan aturan sistem notaris (BR-01), saat akta pertama pada periode ini dicatat, sistem akan otomatis menetapkan <strong>Nomor Akta Bulanan mulai dari No. 1</strong>, sedangkan Nomor Repertorium akan terus melanjutkan urutan kumulatif tanpa terputus.
                    </p>
                  </td>
                </tr>
              ) : (
                deeds.map((akta) => (
                  <tr key={akta.id} className={akta.status === 'BATAL' ? 'bg-rose-50/40 dark:bg-rose-950/20' : 'hover:bg-slate-50/50 dark:hover:bg-slate-800/20'}>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-center font-bold text-emerald-700 dark:text-emerald-400">
                      {akta.nomor_repertorium}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-center font-bold">
                      {akta.nomor_akta}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 text-center whitespace-nowrap font-sans text-[11px]">
                      {formatDateIndo(akta.tanggal_akta)}
                    </td>
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 font-sans font-medium text-center">
                      <span className={akta.status === 'BATAL' ? 'line-through text-slate-400' : ''}>
                        {akta.nama_akta}
                      </span>
                      {akta.status === 'BATAL' && (
                        <span className="block text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                          [STATUS: BATAL - ALASAN: {akta.alasan_pembatalan || 'Dibatalkan Resmi'}]
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-sans text-slate-700 dark:text-slate-300 whitespace-pre-line">
                      {formatParaPihakMultilist(akta.para_pihak)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Spelled Page Numbering (FR-12 & K-05) */}
        <div className="flex items-center justify-between pt-3 text-[11px] text-slate-500 font-serif italic border-t border-slate-200 dark:border-slate-800">
          <span className="font-bold underline text-slate-900 dark:text-slate-100">{formatSpelledPage(1)} (dari Halaman Pertama)</span>
          <span>{metadata.tanggalCetak}</span>
        </div>

        {/* Signature Block (Only on Last Page - FR-12) */}
        <div className="pt-8 flex justify-end">
          <div className="w-72 text-center space-y-1 text-xs">
            <p className="font-serif">Kota Cirebon, {metadata.tanggalCetak}</p>
            <p className="font-serif">Notaris Kota Cirebon,</p>
            <div className="h-20 flex items-center justify-center">
              <span className="text-[10px] font-mono text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-2 rounded-xl">
                [Tanda Tangan & Cap Notaris]
              </span>
            </div>
            <p className="font-bold font-serif text-sm tracking-wide">
              {NOTARY_OFFICE_CONFIG.fullName}
            </p>
          </div>
        </div>
      </div>
    </div >
  );
};