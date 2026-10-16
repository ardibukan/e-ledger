import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Select } from '../../components/ui/Select';
import { fetchAllDeeds } from '../../services/aktaService';
import { generateOfficialReportPdf } from '../../services/exportService';
import { exportReportToExcel } from '../../utils/excelParser';
import { formatDateIndo } from '../../utils/dateFormatter';
import { formatSpelledPage } from '../../utils/spellNumber';
import { NOTARY_OFFICE_CONFIG } from '../../core/config/constants';
import { MonthlyReportMetadata, MonthlyReportRow, Akta } from '../../types';
import { useAuth } from '../../context/AuthContext';
import {
  FileSpreadsheet,
  FileDown,
  Printer,
  Calendar,
  CheckCircle2,
  FileText,
  Building,
  UserCheck,
  Scale
} from 'lucide-react';

export const LaporanBulananPage: React.FC = () => {
  const { activeRole } = useAuth();
  const [selectedMonth, setSelectedMonth] = useState<string>('2026-10');
  const [deeds, setDeeds] = useState<Akta[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(false);

  const availableMonths = [
    { value: '2026-10', label: 'Oktober 2026 (Periode Berjalan)' },
    { value: '2026-09', label: 'September 2026 (Periode Migrasi Awal)' },
    { value: '2026-11', label: 'November 2026' }
  ];

  const monthNames: Record<string, string> = {
    '2026-09': 'September 2026',
    '2026-10': 'Oktober 2026',
    '2026-11': 'November 2026'
  };

  const loadMonthData = async () => {
    setIsLoading(true);
    const all = await fetchAllDeeds();
    const filtered = all
      .filter(d => d.tanggal_akta.startsWith(selectedMonth))
      .sort((a, b) => a.nomor_repertorium - b.nomor_repertorium);
    setDeeds(filtered);
    setIsLoading(false);
  };

  useEffect(() => {
    loadMonthData();
  }, [selectedMonth]);

  const totalAkta = deeds.length;
  const totalAktif = deeds.filter(d => d.status === 'AKTIF').length;
  const totalBatal = deeds.filter(d => d.status === 'BATAL').length;
  const firstRep = deeds.length > 0 ? deeds[0].nomor_repertorium : 0;
  const lastRep = deeds.length > 0 ? deeds[deeds.length - 1].nomor_repertorium : 0;
  const firstAkta = deeds.length > 0 ? deeds[0].nomor_akta : 0;
  const lastAkta = deeds.length > 0 ? deeds[deeds.length - 1].nomor_akta : 0;

  const metadata: MonthlyReportMetadata = {
    periodeBulanTahun: monthNames[selectedMonth] || selectedMonth,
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
    tanggalCetak: formatDateIndo(new Date().toISOString().substring(0, 10))
  };

  const reportRows: MonthlyReportRow[] = deeds.map(d => ({
    nomor_urut: d.nomor_repertorium,
    nomor_bulanan: d.nomor_akta,
    tanggal_akta: formatDateIndo(d.tanggal_akta),
    sifat_akta: d.nama_akta,
    nama_penghadap: d.para_pihak,
    is_batal: d.status === 'BATAL',
    keterangan: d.status === 'BATAL' ? 'BATAL' : 'AKTIF'
  }));

  const handleDownloadPdf = () => {
    generateOfficialReportPdf(metadata, reportRows);
  };

  const handleDownloadExcel = () => {
    exportReportToExcel(metadata, reportRows);
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Title & Action Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display tracking-tight">
            Laporan Bulanan Repertorium (Kemenkumham)
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Format resmi sesuai UUJN (Kata Pengantar, 5 Kolom Baku, Ejaan Halaman & Tanda Tangan Notaris di Halaman Terakhir).
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="md"
            variant="outline"
            onClick={handleDownloadExcel}
            icon={<FileSpreadsheet className="w-4 h-4 text-emerald-600" />}
          >
            Unduh Excel (.xlsx)
          </Button>
          <Button
            size="md"
            variant="gradient"
            onClick={handleDownloadPdf}
            icon={<FileDown className="w-4 h-4" />}
          >
            Cetak PDF Resmi
          </Button>
        </div>
      </div>

      {/* Selector & Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
            Pilih Periode Laporan:
          </label>
          <select
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-900 text-xs font-bold text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500/20"
          >
            {availableMonths.map(m => (
              <option key={m.value} value={m.value}>{m.label}</option>
            ))}
          </select>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Volume Akta Periode</span>
          <p className="text-2xl font-extrabold font-display text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {totalAkta} Akta
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">
            {totalAktif} Aktif · {totalBatal} Batal
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Rentang Nomor Akta</span>
          <p className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100 mt-1 tabular-nums">
            {firstAkta > 0 ? `No. ${firstAkta} s/d ${lastAkta}` : 'Nihil'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Reset ke No. 1 tiap bulan (BR-01)</p>
        </div>

        <div className="p-4 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs">
          <span className="text-xs font-semibold text-slate-500">Rentang Repertorium</span>
          <p className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 mt-1 tabular-nums">
            {firstRep > 0 ? `Rep. ${firstRep} s/d ${lastRep}` : 'Nihil'}
          </p>
          <p className="text-[11px] text-slate-400 mt-0.5">Kumulatif tunggal tanpa sela (BR-02)</p>
        </div>
      </div>

      {/* Authentic Parchment/Sheet Preview */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-lg p-6 sm:p-12 space-y-8 text-slate-900 dark:text-slate-100">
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
              LAPORAN BULANAN BUKU DAFTAR AKTA (REPERTORIUM)
            </h4>
            <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
              Periode Bulan: {metadata.periodeBulanTahun}
            </p>
          </div>

          <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 text-justify font-serif">
            Bersama ini disampaikan Buku Daftar Akta (Repertorium) Kantor Notaris & PPAT Lia Amalia, S.H., Kota Cirebon untuk periode <strong>{metadata.periodeBulanTahun}</strong>.
            Selama periode ini telah dicatat sebanyak <strong>{totalAkta} akta</strong> ({totalAktif} akta aktif dan {totalBatal} akta berstatus batal) dengan rentang Nomor Repertorium <strong>{firstRep}</strong> sampai dengan <strong>{lastRep}</strong>.
            Seluruh data tersusun berurutan secara kronologis tanpa duplikasi maupun nomor terlewat sesuai dengan ketentuan Undang-Undang Jabatan Notaris.
          </p>
        </div>

        {/* 5-Column Legal Table (FR-12 & K-05) */}
        <div className="overflow-x-auto border border-slate-300 dark:border-slate-700 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-100/80 dark:bg-slate-800/80 text-slate-800 dark:text-slate-200 border-b border-slate-300 dark:border-slate-700 font-bold">
              <tr>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 text-center w-20">
                  No. Urut<br />(Repertorium)
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 text-center w-20">
                  No. Bulanan<br />(Akta)
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700 w-32 text-center">
                  Tanggal Akta
                </th>
                <th className="p-3 border-r border-slate-300 dark:border-slate-700">
                  Sifat Akta (Judul Akta)
                </th>
                <th className="p-3">
                  Nama Penghadap dan/atau yang Diwakili/Kuasa
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono">
              {deeds.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-10 text-center text-slate-400 font-sans">
                    Nihil pada periode ini.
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
                    <td className="p-2.5 border-r border-slate-200 dark:border-slate-800 font-sans font-medium">
                      <span className={akta.status === 'BATAL' ? 'line-through text-slate-400' : ''}>
                        {akta.nama_akta}
                      </span>
                      {akta.status === 'BATAL' && (
                        <span className="block text-[10px] font-bold text-rose-600 dark:text-rose-400 mt-0.5">
                          [STATUS: BATAL - ALASAN: {akta.alasan_pembatalan || 'Dibatalkan Resmi'}]
                        </span>
                      )}
                    </td>
                    <td className="p-2.5 font-sans text-slate-700 dark:text-slate-300">
                      {akta.para_pihak}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Spelled Page Numbering (FR-12 & K-05) */}
        <div className="flex items-center justify-between pt-3 text-[11px] text-slate-500 font-serif italic border-t border-slate-200 dark:border-slate-800">
          <span>E-LEDGER REKAPTA · Notaris & PPAT Kota Cirebon</span>
          <span className="font-bold underline text-slate-900 dark:text-slate-100">{formatSpelledPage(1)} (dari Halaman Pertama)</span>
          <span>{metadata.tanggalCetak}</span>
        </div>

        {/* Signature Block (Only on Last Page - FR-12) */}
        <div className="pt-8 flex justify-end">
          <div className="w-72 text-center space-y-1 text-xs">
            <p className="font-serif">Kota Cirebon, {metadata.tanggalCetak}</p>
            <p className="font-serif font-semibold">Notaris dan PPAT Kota Cirebon,</p>
            <div className="h-20 flex items-center justify-center">
              <span className="text-[10px] font-mono text-slate-400 border border-dashed border-slate-300 dark:border-slate-700 px-4 py-2 rounded-xl">
                [Tanda Tangan & Cap Notaris]
              </span>
            </div>
            <p className="font-bold font-serif underline text-sm tracking-wide">
              {NOTARY_OFFICE_CONFIG.fullName}
            </p>
            <p className="text-[11px] text-slate-500 font-serif">
              SK Menkumham RI No. C-184.HT.03.01
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
