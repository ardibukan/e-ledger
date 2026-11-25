import { UnifiedDeed } from '../services/aktaKhususService';
import { INITIAL_MIGRATION_BASELINE } from '../core/config/constants';

interface DeedTemplate {
  nama_akta: string;
  jenis_akta: string;
  bentuk_dokumen: 'Minuta' | 'Salinan' | 'Grosse';
}

const DEED_TEMPLATES: DeedTemplate[] = [
  {
    nama_akta: 'Akta Pendirian Perseroan Terbatas PT Grage Nusantara Jaya',
    jenis_akta: 'Pendirian Perseroan Terbatas (PT)',
    bentuk_dokumen: 'Minuta',
  },
  {
    nama_akta: 'Akta Perjanjian Pengikatan Jual Beli Tanah dan Bangunan',
    jenis_akta: 'Perjanjian Pengikatan Jual Beli (PPJB)',
    bentuk_dokumen: 'Minuta',
  },
  {
    nama_akta: 'Akta Jaminan Fidusia Pembiayaan Kendaraan Bermotor',
    jenis_akta: 'Akta Jaminan Fidusia',
    bentuk_dokumen: 'Grosse',
  },
  {
    nama_akta: 'Akta Pendirian Persekutuan Komanditer CV Cirebon Mandiri',
    jenis_akta: 'Pendirian Persekutuan Komanditer (CV)',
    bentuk_dokumen: 'Minuta',
  },
  {
    nama_akta: 'Akta Perjanjian Sewa Menyewa Ruko Komersial',
    jenis_akta: 'Perjanjian Sewa Menyewa',
    bentuk_dokumen: 'Salinan',
  },
  {
    nama_akta: 'Surat Kuasa Membebankan Hak Tanggungan (SKMHT)',
    jenis_akta: 'Surat Kuasa Membebankan Hak Tanggungan (SKMHT)',
    bentuk_dokumen: 'Minuta',
  },
  {
    nama_akta: 'Akta Pernyataan Keputusan Rapat Umum Pemegang Saham (PKR)',
    jenis_akta: 'Perubahan Anggaran Dasar / RUPS',
    bentuk_dokumen: 'Minuta',
  },
  {
    nama_akta: 'Akta Keterangan Hak Waris',
    jenis_akta: 'Keterangan Hak Waris',
    bentuk_dokumen: 'Salinan',
  },
];

const TIME_SLOTS = ['08:30', '09:15', '10:00', '10:30', '11:15', '13:30', '14:15', '15:00', '16:00', '17:30'];

/**
 * Menghasilkan 12 bulan data dummy akta (Sep 2026 - Agu 2027)
 * untuk menguji scroll horizontal tren bulanan, heatmap, dan donut chart.
 */
export function generateOneYearDummyDeeds(): UnifiedDeed[] {
  const result: UnifiedDeed[] = [];
  let runningRepertorium = INITIAL_MIGRATION_BASELINE.lastNumberRepertoriumAgustus;

  // 12 bulan: 2026-09 sampai 2027-08
  const startYear = 2026;
  const startMonth = 9; // September

  for (let mOffset = 0; mOffset < 12; mOffset++) {
    const rawMonth = startMonth + mOffset;
    const year = startYear + Math.floor((rawMonth - 1) / 12);
    const month = ((rawMonth - 1) % 12) + 1;
    const monthStr = String(month).padStart(2, '0');

    // Variasi volume per bulan antara 14 s.d. 28 akta
    const monthlyVolume = 14 + ((mOffset * 5 + 3) % 15);
    let monthlyAktaNum = 0;

    for (let i = 0; i < monthlyVolume; i++) {
      monthlyAktaNum += 1;
      runningRepertorium += 1;

      // Sebar tanggal di hari kerja (Senin - Sabtu, hindari Minggu)
      let day = Math.min(28, Math.floor((i / monthlyVolume) * 26) + 1);
      const checkDate = new Date(`${year}-${monthStr}-${String(day).padStart(2, '0')}`);
      if (checkDate.getDay() === 0) {
        day = day < 28 ? day + 1 : day - 1;
      }
      const dayStr = String(day).padStart(2, '0');

      const template = DEED_TEMPLATES[(i + mOffset) % DEED_TEMPLATES.length];
      // Buat jam 10:00 - 12:00 lebih padat agar heatmap terlihat realistis
      const slotIndex = (i * 3 + mOffset) % TIME_SLOTS.length;
      const jamAkta = TIME_SLOTS[slotIndex];

      // Sesekali tandai status BATAL (~6%) atau Akta Khusus (~4%)
      const isBatal = i > 0 && (i + mOffset) % 16 === 0;
      const isKhusus = !isBatal && i > 0 && (i + mOffset) % 23 === 0;

      result.push({
        id: `dummy-${year}${monthStr}-${monthlyAktaNum}`,
        nomor_akta: monthlyAktaNum,
        nomor_repertorium: runningRepertorium,
        tanggal_akta: `${year}-${monthStr}-${dayStr}`,
        jam_akta: jamAkta,
        nama_akta: template.nama_akta,
        jenis_akta: template.jenis_akta,
        bentuk_dokumen: template.bentuk_dokumen,
        status: isBatal ? 'BATAL' : 'AKTIF',
        is_khusus: isKhusus,
        para_pihak: 'Tn. Ahmad Fauzi dan Ny. Siti Aminah',
      } as UnifiedDeed);
    }
  }

  return result;
}