import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { DateMaskInput } from '../../components/ui/DateMaskInput';
import { TimePicker24 } from '../../components/ui/TimePicker24';
import { PartyBuilder, PartyItem, formatPartiesToLegalString } from './PartyBuilder';
import { useAuth } from '../../context/AuthContext';
import { recordSingleAkta, fetchAllDeeds } from '../../services/aktaService';
import {
  fetchTrueCounterRepertorium,
  fetchTrueMonthlyCounters,
  getStoredMonthlyCounters
} from '../../services/migrationService';
import { validateChronology, combineDateTime } from '../../utils/validationRules';
import { formatDateIndoFull, formatDateTimeWIB, getTodayDateString, getPeriodeMonth } from '../../utils/dateFormatter';
import { DEFAULT_DEED_CATEGORIES } from '../../core/config/constants';
import { Akta, BentukDokumen } from '../../types';
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ArrowRight,
  Sparkles,
  Tag
} from 'lucide-react';

export const PencatatanAktaPage: React.FC<{ onNavigateToRepertorium?: () => void }> = ({ onNavigateToRepertorium }) => {
  const { activeRole, currentUser } = useAuth();
  
  // Reference last committed deed
  const [lastDeed, setLastDeed] = useState<Akta | null>(null);
  const [lastCommittedTimestamp, setLastCommittedTimestamp] = useState<string | null>(null);
  const [nextExpectedAktaNo, setNextExpectedAktaNo] = useState<number>(1);
  const [nextExpectedRepNo, setNextExpectedRepNo] = useState<number>(1);

  // Form State: Date strictly defaults to today's date
  const [tanggal, setTanggal] = useState<string>(getTodayDateString());
  const [jam, setJam] = useState<string>('09:00');
  const [namaAkta, setNamaAkta] = useState<string>('');
  
  // Auto-categorized in background based on Nama/Judul Akta
  const [jenisAkta, setJenisAkta] = useState<string>(DEFAULT_DEED_CATEGORIES[0].name);
  const [bentukDokumen] = useState<BentukDokumen>('Minuta');

  // Iterative Parties with multiple members/persetujuan and QQ at the end
  const [parties, setParties] = useState<PartyItem[]>([
    { id: 'party-1', primaryName: '', additionalMembers: [], hasQq: false, qq: '' },
    { id: 'party-2', primaryName: '', additionalMembers: [], hasQq: false, qq: '' }
  ]);
  const [paraPihak, setParaPihak] = useState<string>('');
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [successAkta, setSuccessAkta] = useState<Akta | null>(null);

  const refreshLastCommitted = async () => {
    // SOT: Ambil counter langsung dari Supabase
    const counter = await fetchTrueCounterRepertorium();
    setLastCommittedTimestamp(counter.last_waktu_akta);

    // Ambil akta terakhir langsung dari database
    const deeds = await fetchAllDeeds();
    const sorted = [...deeds].sort((a, b) => b.nomor_repertorium - a.nomor_repertorium);
    const last = sorted[0] || null;
    setLastDeed(last);

    // Calculate expected next numbers
    setNextExpectedRepNo(counter.last_number + 1);
    const monthly = await fetchTrueMonthlyCounters();
    const curMonthKey = getPeriodeMonth(tanggal || getTodayDateString());
    setNextExpectedAktaNo((monthly[curMonthKey] || 0) + 1);

    // Default time is 24-hour format: if last committed deed exists on today's date, calculate +15 mins
    if (counter.last_waktu_akta) {
      const dt = new Date(counter.last_waktu_akta);
      if (!isNaN(dt.getTime())) {
        const nextDt = new Date(dt.getTime() + 15 * 60 * 1000);
        const hh = String(nextDt.getHours()).padStart(2, '0');
        const min = String(nextDt.getMinutes()).padStart(2, '0');
        setJam(`${hh}:${min}`);
      }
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

  // Live Inline Chronological Validation (FR-02)
  useEffect(() => {
    if (tanggal && jam) {
      const check = validateChronology(tanggal, jam, lastCommittedTimestamp);
      if (!check.valid) {
        setValidationError(check.message);
      } else {
        setValidationError(null);
      }
    }
  }, [tanggal, jam, lastCommittedTimestamp]);

  // Quick 15-minute adder buttons in 24-hour format (BR-04)
  const addMinutes = (mins: number) => {
    try {
      const baseDate = new Date(combineDateTime(tanggal, jam));
      const newDate = new Date(baseDate.getTime() + mins * 60 * 1000);
      const hh = String(newDate.getHours()).padStart(2, '0');
      const min = String(newDate.getMinutes()).padStart(2, '0');
      setJam(`${hh}:${min}`);
    } catch {
      // Fallback
    }
  };

  // Keyword-based smart deed category auto-tagging from Nama Akta
  const handleNamaAktaChange = (val: string) => {
    setNamaAkta(val);
    const lower = val.toLowerCase();
    let matchedCategory = 'Lainnya / Umum';
    for (const cat of DEFAULT_DEED_CATEGORIES) {
      if (cat.keywords.some(k => lower.includes(k))) {
        matchedCategory = cat.name;
        break;
      }
    }
    setJenisAkta(matchedCategory);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (validationError) return;

    const compiledParties = paraPihak.trim() || formatPartiesToLegalString(parties);
    if (!namaAkta.trim() || !compiledParties) {
      setValidationError('Nama akta dan minimal satu pihak wajib diisi.');
      return;
    }

    setIsLoading(true);
    setValidationError(null);

    // Sifat Akta diambil otomatis dari Nama / Judul Akta untuk rekap
    const res = await recordSingleAkta(
      {
        tanggal_akta: tanggal,
        jam_akta: jam,
        nama_akta: namaAkta.trim(),
        jenis_akta: jenisAkta,
        para_pihak: compiledParties,
        sifat_akta: namaAkta.trim(),
        bentuk_dokumen: bentukDokumen
      },
      currentUser.name,
      activeRole
    );

    setIsLoading(false);

    if (res.success && res.akta) {
      setSuccessAkta(res.akta);
      setNamaAkta('');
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

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Page Title */}
      <div>
        <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
          Pencatatan Akta Satuan (E-LEDGER AKTA)
        </h2>
        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
          Formulir presisi keyboard-first dengan alokasi nomor akta dan nomor repertorium atomik R- (FR-01, FR-02).
        </p>
      </div>

      {/* Success Modal / Banner */}
      {successAkta && (
        <div className="p-5 rounded-2xl border border-emerald-200 dark:border-emerald-800/80 bg-linear-to-r from-emerald-50/90 to-teal-50/80 dark:from-emerald-950/40 dark:to-teal-950/30 text-emerald-950 dark:text-emerald-100 shadow-sm space-y-4 animate-in fade-in duration-200">
          <div className="flex items-start gap-3.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="flex-1">
              <h4 className="text-sm font-bold tracking-tight">
                Akta Berhasil Dicatat &amp; Bernomor Resmi!
              </h4>
              <p className="text-xs text-emerald-800 dark:text-emerald-300 mt-0.5">
                Transaksi basis data atomik berhasil mengalokasikan nomor tanpa duplikasi atau gap.
              </p>

              <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                  <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">No. Akta Bulanan</span>
                  <p className="text-lg font-extrabold font-mono text-slate-900 dark:text-slate-100 mt-0.5">
                    No. {successAkta.nomor_akta}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                  <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">No. Repertorium</span>
                  <p className="text-lg font-extrabold font-mono text-emerald-600 dark:text-emerald-400 mt-0.5">
                    R-{successAkta.nomor_repertorium}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                  <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Waktu Pembuatan</span>
                  <p className="text-xs font-semibold font-mono text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                    {formatDateIndoFull(successAkta.tanggal_akta)}, {successAkta.jam_akta} WIB
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/80 dark:bg-slate-900/80 border border-emerald-200/80 dark:border-emerald-800/60 shadow-2xs">
                  <span className="text-[10px] text-slate-500 uppercase font-bold tracking-wider">Status Record</span>
                  <p className="text-xs font-bold text-emerald-700 dark:text-emerald-400 mt-0.5 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                    AKTIF
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1 border-t border-emerald-200/60 dark:border-emerald-800/60">
            <Button
              size="sm"
              variant="outline"
              onClick={() => setSuccessAkta(null)}
              className="bg-white/80 dark:bg-slate-900/80 border-emerald-300 dark:border-emerald-700"
            >
              Tutup
            </Button>
            {onNavigateToRepertorium && (
              <Button
                size="sm"
                variant="primary"
                onClick={onNavigateToRepertorium}
                icon={<ArrowRight className="w-3.5 h-3.5" />}
              >
                Buka di Buku Repertorium
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Main Split Layout: Form (Left) & Live Guard / Preview (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Form Container (7 Columns) */}
        <div className="lg:col-span-7 space-y-4">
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

          <form
            onSubmit={handleSubmit}
            className="p-6 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-5"
          >
            {/* Header Form */}
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800/80">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Data Waktu &amp; Isi Akta Notaris
              </span>
              <span className="text-[11px] text-slate-400 font-mono">
                Tab / Enter untuk navigasi
              </span>
            </div>

            {/* Row 1: Tanggal Akta (Default Hari Ini) & Jam Akta (TimePicker24 Popover) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <DateMaskInput
                label="Tanggal Akta"
                value={tanggal}
                onChange={(newVal) => setTanggal(newVal)}
                required
              />

              <div>
                <TimePicker24
                  label="Jam Akta (WIB)"
                  value={jam}
                  onChange={(newJam) => setJam(newJam)}
                  helperText="Format 24 jam. Minimal selisih 15 menit"
                />

                {/* Tactical Quick Jump Chips (BR-04) */}
                <div className="mt-2 flex items-center gap-1.5 flex-wrap">
                  <span className="text-[11px] text-slate-400 font-medium">Tambah:</span>
                  {[15, 30, 45, 60].map(mins => (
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
                placeholder="Contoh: Akta Jual Beli Tanah dan Bangunan No. 12"
                value={namaAkta}
                onChange={(e) => handleNamaAktaChange(e.target.value)}
                helperText="Kategori analitik otomatis terklasifikasi dari judul akta tanpa perlu input manual"
                required
              />
              {/* Subtle Auto-Categorization Badge */}
              {namaAkta.trim() && (
                <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                  <Tag className="w-3 h-3 text-sky-500" />
                  <span>Kategori Analitik Otomatis:</span>
                  <span className="font-semibold text-sky-700 dark:text-sky-300 bg-sky-50 dark:bg-sky-950/60 px-2 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
                    {jenisAkta}
                  </span>
                  <span className="text-[10px] text-slate-400">(Bentuk Dokumen: Minuta)</span>
                </div>
              )}
            </div>

            {/* Row 3: Format Penulisan Para Pihak (Iteratif, Multiple Anggota/Persetujuan, QQ di Baris Akhir) */}
            <PartyBuilder
              parties={parties}
              onChange={handlePartiesChange}
              compiledText={paraPihak}
              onCompiledTextChange={(text) => setParaPihak(text)}
            />

            {/* Submit Action */}
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800/80 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-mono">
                Stored Procedure: <code className="text-sky-600 dark:text-sky-400">catat_akta()</code>
              </span>

              <div className="flex items-center gap-2">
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
                >
                  Alokasikan &amp; Simpan
                </Button>
              </div>
            </div>
          </form>
        </div>

        {/* Live Transaction Preview & Chronology Guard (5 Columns) */}
        <div className="lg:col-span-5 space-y-4">
          {/* Card: Live Alokasi Pratinjau */}
          <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                <span>Pratinjau Alokasi Transaksional</span>
              </span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400">
                Live State
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <span className="text-[10px] uppercase font-bold text-slate-500">Nomor Akta Berikutnya</span>
                <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-0.5 tabular-nums">
                  No. {nextExpectedAktaNo}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Bulan {getPeriodeMonth(tanggal)}</p>
              </div>

              <div className="p-3.5 rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60">
                <span className="text-[10px] uppercase font-bold text-slate-500">No. Repertorium (R-)</span>
                <p className="text-2xl font-extrabold font-display text-emerald-600 dark:text-emerald-400 mt-0.5 tabular-nums">
                  R-{nextExpectedRepNo}
                </p>
                <p className="text-[10px] text-slate-400 mt-1">Kumulatif tanpa reset</p>
              </div>
            </div>

            {/* Validation State Badge */}
            <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
              validationError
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
                  {validationError || `${timeDeltaLabel}. Memenuhi syarat interval minimal 15 menit.`}
                </p>
              </div>
            </div>
          </div>

          {/* Card: Rujukan Akta Terakhir Committed */}
          <div className="p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs space-y-3">
            <div className="flex items-center gap-2">
              <Clock className="w-4 h-4 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                Akta Terakhir yang Telah Committed:
              </span>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800/80 space-y-2 text-xs">
              <div className="flex justify-between items-baseline">
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-sm">
                  {lastDeed ? `R-${lastDeed.nomor_repertorium}` : (nextExpectedRepNo > 1 ? `R-${nextExpectedRepNo - 1}` : 'Kosong (0)')}
                </span>
                <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                  {lastDeed ? `No. ${lastDeed.nomor_akta}` : (nextExpectedAktaNo > 1 ? `No. ${nextExpectedAktaNo - 1}` : 'Kosong (0)')}
                </span>
              </div>
              <p className="font-medium text-slate-900 dark:text-slate-100 truncate">
                {lastDeed?.nama_akta || 'Belum ada akta tercatat (Basis Data Kosong)'}
              </p>
              <div className="flex items-center justify-between text-[11px] text-slate-500 pt-1 border-t border-slate-200/60 dark:border-slate-800">
                <span>Waktu Committed:</span>
                <span className="font-mono font-semibold text-slate-700 dark:text-slate-300">
                  {lastCommittedTimestamp ? formatDateTimeWIB(lastCommittedTimestamp) : 'Belum ada data'}
                </span>
              </div>
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              <strong>Aturan Bisnis BR-06:</strong> Sistem menolak pencatatan terlambat (akta yang waktunya mendahului atau sama dengan titik komit terakhir) untuk menjaga keutuhan buku fisik notariat.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};