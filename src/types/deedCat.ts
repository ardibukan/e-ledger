// types/deedCat.ts

export type OutOfScopeReason = 'PPAT' | 'NON_AKTA';

export interface OutOfScopeRule {
  reason: OutOfScopeReason;
  phrases: string[];
  exactStrippedTitles?: string[];
  excludeIfContains?: string[];
}

export const OUT_OF_SCOPE_RULES: OutOfScopeRule[] = [
  {
    reason: 'PPAT',
    phrases: [
      'ajb',
      'akta jual beli tanah',
      'jual beli tanah',
      'jual beli rumah',
      'jual beli satuan rumah susun',
      'pemberian hak tanggungan',
      'apht',
      'pembagian hak bersama',
      'aphb',
      'hibah tanah',
      'tukar menukar tanah',
      'inbreng tanah',
      'roya hak tanggungan',
      'hak tanggungan',
    ],
    // Menangkap judul polos "Akta Jual Beli" tanpa memblokir "Akta Jual Beli Saham"
    exactStrippedTitles: ['jual beli'],
    excludeIfContains: ['pengikatan', 'ppjb', 'membebankan', 'membebakan', 'skmht'],
  },
  {
    reason: 'NON_AKTA',
    phrases: [
      'legalisasi',
      'waarmerking',
      'covernote',
      'cover note',
      'pengesahan tanda tangan',
      'pembukuan surat di bawah tangan',
    ],
  },
];

export type DashboardGroup =
  | 'CORP'   // Korporasi dan Badan Usaha (38 entri)
  | 'FIN'    // Pembiayaan dan Jaminan (20 entri)
  | 'OBL'    // Perikatan dan Perjanjian (33 entri)
  | 'PROP'   // Properti dan Pertanahan Non-PPAT (10 entri)
  | 'FAM'    // Keluarga, Perkawinan dan Waris (13 entri)
  | 'LEGAL'  // Kuasa, Pernyataan, Persetujuan dan Pengakuan (17 entri)
  | 'RELAAS'; // Relaas, Berita Acara dan Akta Khusus (9 entri)

export interface DeedCategory {
  id: string;
  dashboardGroup: DashboardGroup;
  name: string;
  isActive: boolean;
  canonicalNames: string[];
  excludedKeywords: string[];
  uniqueIdentifiers: string[];
  exactAbbreviations: string[];
  supportingKeywords: string[];
}

// Helper ringkas untuk menjaga keterbacaan 150 entri tanpa mengurangi ketatnya tipe data
const d = (
  id: string,
  dashboardGroup: DashboardGroup,
  name: string,
  canonicalNames: string[],
  uniqueIdentifiers: string[],
  supportingKeywords: string[] = [],
  exactAbbreviations: string[] = [],
  excludedKeywords: string[] = [],
  isActive = true
): DeedCategory => ({
  id,
  dashboardGroup,
  name,
  isActive,
  canonicalNames: Array.from(
    new Set(canonicalNames.map((item) => item.replace(/^akta\s+/i, '').trim()))
  ),
  excludedKeywords,
  uniqueIdentifiers,
  exactAbbreviations,
  supportingKeywords,
});

export const NOTARY_DEED_DICTIONARY: DeedCategory[] = [
  // =========================================================================
  // A. CORP — KORPORASI DAN BADAN USAHA (38 ENTRI)
  // =========================================================================
  d(
    'CORP_PT_PENDIRIAN',
    'CORP',
    'Pendirian Perseroan Terbatas (PT)',
    ['pendirian perseroan terbatas', 'pendirian perseroan terbatas pt', 'pendirian pt', 'pendirian pt pma'],
    ['pendirian perseroan terbatas', 'pendirian pt'],
    ['perseroan', 'terbatas', 'pma', 'pmdn'],
    [],
    ['perubahan', 'pembubaran', 'likuidasi', 'cv', 'firma', 'yayasan', 'koperasi']
  ),
  d(
    'CORP_PT_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar PT',
    ['perubahan anggaran dasar pt', 'perubahan anggaran dasar perseroan terbatas'],
    ['perubahan anggaran dasar pt', 'perubahan anggaran dasar perseroan', 'perubahan anggaran dasar'],
    ['perseroan', 'penyesuaian', 'uupt', 'pasal'],
    ['pad pt'],
    ['yayasan', 'koperasi', 'perkumpulan', 'cv', 'firma', 'persekutuan perdata', 'maatschap']
  ),
  d(
    'CORP_PT_PKR_RUPS',
    'CORP',
    'Pernyataan Keputusan RUPS (PKR)',
    ['pernyataan keputusan rups', 'pernyataan keputusan rapat', 'pernyataan keputusan rapat umum pemegang saham', 'pernyataan keputusan rupslb'],
    ['pernyataan keputusan rapat', 'pernyataan keputusan rups', 'pernyataan keputusan rupslb'],
    ['tahunan', 'luar biasa', 'perseroan'],
    ['pkr', 'pkr rups', 'pkr rupslb'],
    ['berita acara', 'risalah rapat', 'kuasa', 'sirkuler', 'yayasan', 'koperasi', 'perkumpulan']
  ),
  d(
    'CORP_PT_BA_RUPS',
    'CORP',
    'Berita Acara RUPS',
    ['berita acara rups', 'berita acara rapat umum pemegang saham', 'berita acara rupslb', 'risalah rapat umum pemegang saham'],
    ['berita acara rapat umum pemegang saham', 'berita acara rups', 'berita acara rupslb', 'risalah rups', 'risalah rapat umum pemegang saham'],
    ['tahunan', 'luar biasa', 'perseroan'],
    ['ba rups', 'ba rupslb'],
    ['pernyataan keputusan', 'pkr', 'kuasa', 'anggota', 'koperasi', 'perkumpulan']
  ),
  d(
    'CORP_PT_SIRKULER',
    'CORP',
    'Keputusan Sirkuler Pemegang Saham',
    ['keputusan sirkuler pemegang saham', 'pernyataan keputusan di luar rapat', 'keputusan pemegang saham di luar rups', 'keputusan sirkuler'],
    ['keputusan sirkuler', 'keputusan di luar rapat', 'keputusan pemegang saham di luar rups'],
    ['perseroan', 'pengganti rups'],
    ['circular resolution'],
    ['berita acara', 'kuasa']
  ),
  d(
    'CORP_PT_PERUBAHAN_DATA',
    'CORP',
    'Perubahan Data Perseroan',
    ['perubahan data perseroan', 'perubahan data pt', 'pemberitahuan perubahan data perseroan'],
    ['perubahan data perseroan', 'perubahan data pt'],
    ['alamat', 'kedudukan', 'perseroan'],
    [],
    ['anggaran dasar', 'yayasan', 'koperasi']
  ),
  d(
    'CORP_PT_DIREKSI',
    'CORP',
    'Perubahan Susunan Direksi',
    ['perubahan susunan direksi', 'pengangkatan dan pemberhentian direksi', 'perubahan direksi'],
    ['perubahan susunan direksi', 'perubahan direksi', 'pengangkatan direksi', 'susunan direksi', 'pemberhentian direksi'],
    ['perseroan', 'direktur', 'direktur utama'],
    [],
    ['persetujuan', 'pengurus yayasan', 'pengurus koperasi']
  ),
  d(
    'CORP_PT_KOMISARIS',
    'CORP',
    'Perubahan Susunan Komisaris',
    ['perubahan susunan komisaris', 'perubahan dewan komisaris', 'perubahan komisaris'],
    ['perubahan susunan komisaris', 'perubahan dewan komisaris', 'perubahan komisaris', 'susunan komisaris', 'dewan komisaris'],
    ['perseroan', 'komisaris utama'],
    [],
    ['persetujuan', 'pengawas']
  ),
  d(
    'CORP_PT_PENGALIHAN_SAHAM',
    'CORP',
    'Pengalihan Hak atas Saham',
    ['pengalihan hak atas saham', 'pemindahan hak atas saham', 'peralihan hak atas saham'],
    ['pengalihan hak atas saham', 'pemindahan hak atas saham', 'peralihan hak atas saham'],
    ['perseroan', 'hibah saham', 'waris saham'],
    [],
    ['jual beli saham', 'gadai saham', 'pengikatan jual beli']
  ),
  d(
    'CORP_PT_JUAL_BELI_SAHAM',
    'CORP',
    'Jual Beli Saham',
    ['jual beli saham', 'perjanjian jual beli saham', 'akta jual beli saham'],
    ['jual beli saham', 'perjanjian jual beli saham'],
    ['perseroan', 'lembar saham'],
    ['ajb saham', 'spa'],
    ['pengikatan jual beli', 'ppjb', 'gadai saham']
  ),
  d(
    'CORP_PT_PENINGKATAN_MODAL',
    'CORP',
    'Peningkatan Modal Perseroan',
    ['peningkatan modal perseroan', 'peningkatan modal dasar', 'peningkatan modal ditempatkan dan disetor', 'penambahan modal perseroan'],
    ['peningkatan modal perseroan', 'peningkatan modal dasar', 'peningkatan modal ditempatkan', 'penambahan modal', 'peningkatan modal'],
    ['perseroan', 'disetor'],
    [],
    ['pengurangan modal', 'penurunan modal']
  ),
  d(
    'CORP_PT_PENGURANGAN_MODAL',
    'CORP',
    'Pengurangan Modal Perseroan',
    ['pengurangan modal perseroan', 'penurunan modal perseroan', 'pengurangan modal dasar'],
    ['pengurangan modal perseroan', 'penurunan modal perseroan', 'pengurangan modal'],
    ['perseroan', 'disetor'],
    [],
    ['peningkatan modal', 'penambahan modal']
  ),
  d(
    'CORP_PT_PERJANJIAN_PEMEGANG_SAHAM',
    'CORP',
    'Perjanjian Pemegang Saham',
    ['perjanjian pemegang saham', 'kesepakatan pemegang saham', 'shareholders agreement'],
    ['perjanjian pemegang saham', 'shareholders agreement'],
    ['perseroan', 'para pemegang saham'],
    ['sha'],
    ['jual beli saham', 'kuasa mewakili']
  ),
  d(
    'CORP_PT_PENGGABUNGAN',
    'CORP',
    'Penggabungan Perseroan (Merger)',
    ['penggabungan perseroan', 'akta penggabungan', 'perjanjian penggabungan perseroan', 'merger perseroan'],
    ['penggabungan perseroan', 'rancangan penggabungan', 'merger perseroan'],
    ['perseroan', 'merger'],
    [],
    ['peleburan', 'pengambilalihan', 'pemisahan']
  ),
  d(
    'CORP_PT_PELEBURAN',
    'CORP',
    'Peleburan Perseroan (Konsolidasi)',
    ['peleburan perseroan', 'akta peleburan', 'konsolidasi perseroan'],
    ['peleburan perseroan', 'konsolidasi perseroan'],
    ['perseroan', 'konsolidasi'],
    [],
    ['penggabungan', 'pengambilalihan', 'pemisahan']
  ),
  d(
    'CORP_PT_PENGAMBILALIHAN',
    'CORP',
    'Pengambilalihan Perseroan (Akuisisi)',
    ['pengambilalihan perseroan', 'akta pengambilalihan', 'akuisisi perseroan', 'pengambilalihan saham'],
    ['pengambilalihan perseroan', 'akuisisi perseroan', 'pengambilalihan saham'],
    ['perseroan', 'akuisisi'],
    [],
    ['penggabungan', 'peleburan', 'pemisahan']
  ),
  d(
    'CORP_PT_PEMISAHAN',
    'CORP',
    'Pemisahan Perseroan (Spin-off)',
    ['pemisahan perseroan', 'pemisahan murni', 'pemisahan tidak murni', 'spin off perseroan'],
    ['pemisahan perseroan', 'pemisahan murni', 'pemisahan tidak murni'],
    ['perseroan', 'spin off'],
    [],
    ['penggabungan', 'peleburan', 'pengambilalihan']
  ),
  d(
    'CORP_PT_PEMBUBARAN',
    'CORP',
    'Pembubaran Perseroan',
    ['pembubaran perseroan', 'pembubaran perseroan terbatas', 'pembubaran pt'],
    ['pembubaran perseroan', 'pembubaran pt'],
    ['perseroan', 'berakhirnya'],
    [],
    ['likuidasi', 'yayasan', 'koperasi', 'perkumpulan', 'cv', 'firma']
  ),
  d(
    'CORP_PT_LIKUIDASI',
    'CORP',
    'Likuidasi Perseroan',
    ['likuidasi perseroan', 'pertanggungjawaban likuidator', 'berita acara likuidasi'],
    ['likuidasi perseroan', 'pertanggungjawaban likuidator', 'likuidasi'],
    ['perseroan', 'likuidator', 'pemberesan'],
    [],
    ['pembubaran']
  ),
  d(
    'CORP_YAYASAN_PENDIRIAN',
    'CORP',
    'Pendirian Yayasan',
    ['pendirian yayasan', 'akta pendirian yayasan'],
    ['pendirian yayasan'],
    ['sosial', 'kemanusiaan', 'keagamaan'],
    [],
    ['perubahan', 'pembubaran', 'pengurus']
  ),
  d(
    'CORP_YAYASAN_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar Yayasan',
    ['perubahan anggaran dasar yayasan', 'penyesuaian anggaran dasar yayasan'],
    ['perubahan anggaran dasar yayasan', 'penyesuaian anggaran dasar yayasan'],
    ['yayasan', 'pasal'],
    [],
    ['pendirian', 'pembubaran', 'pt', 'koperasi', 'perkumpulan']
  ),
  d(
    'CORP_YAYASAN_PENGURUS',
    'CORP',
    'Pengangkatan dan Perubahan Pengurus Yayasan',
    ['perubahan pengurus yayasan', 'pengangkatan pengurus yayasan', 'perubahan pembina pengurus dan pengawas yayasan', 'perubahan organ yayasan'],
    ['perubahan pengurus yayasan', 'pengangkatan pengurus yayasan', 'organ yayasan', 'pembina yayasan'],
    ['pembina', 'pengawas', 'yayasan'],
    [],
    ['anggaran dasar', 'koperasi', 'berita acara', 'risalah',]
  ),
  d(
    'CORP_YAYASAN_PEMBUBARAN',
    'CORP',
    'Pembubaran Yayasan',
    ['pembubaran yayasan', 'akta pembubaran yayasan'],
    ['pembubaran yayasan'],
    ['yayasan', 'likuidasi yayasan'],
    [],
    ['pendirian', 'perubahan', 'pt', 'koperasi', 'cv']
  ),
  d(
    'CORP_YAYASAN_PKR',
    'CORP',
    'Pernyataan Keputusan Rapat Yayasan',
    ['pernyataan keputusan rapat yayasan', 'pernyataan keputusan rapat pembina yayasan', 'pernyataan keputusan pembina yayasan'],
    ['pernyataan keputusan rapat yayasan', 'pernyataan keputusan rapat pembina yayasan', 'pernyataan keputusan pembina yayasan'],
    ['pembina', 'pengurus', 'pengawas', 'yayasan'],
    [],
    ['berita acara', 'risalah']
  ),
  d(
    'CORP_KOPERASI_PENDIRIAN',
    'CORP',
    'Pendirian Koperasi',
    ['pendirian koperasi', 'akta pendirian koperasi'],
    ['pendirian koperasi'],
    ['simpan pinjam', 'konsumen', 'produsen', 'jasa', 'primer', 'sekunder'],
    [],
    ['perubahan', 'pembubaran', 'pengurus']
  ),
  d(
    'CORP_KOPERASI_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar Koperasi',
    ['perubahan anggaran dasar koperasi', 'akta perubahan anggaran dasar koperasi'],
    ['perubahan anggaran dasar koperasi'],
    ['koperasi', 'pad koperasi'],
    [],
    ['pendirian', 'pembubaran', 'pt', 'yayasan', 'perkumpulan']
  ),
  d(
    'CORP_KOPERASI_PENGURUS',
    'CORP',
    'Pengangkatan dan Perubahan Pengurus Koperasi',
    ['perubahan pengurus koperasi', 'pengangkatan pengurus koperasi', 'perubahan pengurus dan pengawas koperasi'],
    ['perubahan pengurus koperasi', 'pengangkatan pengurus koperasi', 'pengawas koperasi'],
    ['pengawas', 'koperasi'],
    [],
    ['anggaran dasar', 'yayasan']
  ),
  d(
    'CORP_KOPERASI_PEMBUBARAN',
    'CORP',
    'Pembubaran Koperasi',
    ['pembubaran koperasi', 'akta pembubaran koperasi'],
    ['pembubaran koperasi'],
    ['koperasi', 'penyelesaian'],
    [],
    ['pendirian', 'perubahan', 'pt', 'yayasan']
  ),
  d(
    'CORP_PERKUMPULAN_PENDIRIAN',
    'CORP',
    'Pendirian Perkumpulan',
    ['pendirian perkumpulan', 'pendirian perkumpulan berbadan hukum', 'akta pendirian perkumpulan', 'pendirian dan anggaran dasar perkumpulan'],
    ['pendirian perkumpulan', 'perkumpulan berbadan hukum'],
    ['perkumpulan', 'organisasi', 'asosiasi'],
    [],
    ['perubahan', 'pembubaran']
  ),
  d(
    'CORP_PERKUMPULAN_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar Perkumpulan',
    ['perubahan anggaran dasar perkumpulan', 'akta perubahan anggaran dasar perkumpulan'],
    ['perubahan anggaran dasar perkumpulan'],
    ['perkumpulan', 'pengurus perkumpulan'],
    [],
    ['pendirian', 'pembubaran', 'pt', 'yayasan', 'koperasi']
  ),
  d(
    'CORP_PERKUMPULAN_PEMBUBARAN',
    'CORP',
    'Pembubaran Perkumpulan',
    ['pembubaran perkumpulan', 'akta pembubaran perkumpulan'],
    ['pembubaran perkumpulan'],
    ['perkumpulan'],
    [],
    ['pendirian', 'perubahan', 'pt', 'yayasan']
  ),
  d(
    'CORP_PERSEKUTUAN_PERDATA_PENDIRIAN',
    'CORP',
    'Pendirian Persekutuan Perdata',
    ['pendirian persekutuan perdata', 'perjanjian persekutuan perdata', 'pendirian maatschap'],
    ['pendirian persekutuan perdata', 'perjanjian persekutuan perdata', 'maatschap'],
    ['persekutuan', 'perdata'],
    [],
    ['perubahan', 'pembubaran', 'firma', 'cv']
  ),
  d(
    'CORP_FIRMA_PENDIRIAN',
    'CORP',
    'Pendirian Firma',
    ['pendirian firma', 'pendirian persekutuan firma', 'akta pendirian firma'],
    ['pendirian firma', 'pendirian persekutuan firma'],
    ['persekutuan', 'firma'],
    [],
    ['perubahan', 'pembubaran', 'cv', 'persekutuan perdata']
  ),
  d(
    'CORP_CV_PENDIRIAN',
    'CORP',
    'Pendirian CV',
    ['pendirian cv', 'pendirian persekutuan komanditer', 'akta pendirian cv', 'pendirian persekutuan komanditer cv', 'pendirian perseroan komanditer', 'pendirian perseroan komanditer cv'],
    ['pendirian cv', 'pendirian persekutuan komanditer', 'pendirian perseroan komanditer'],
    ['komanditer', 'persekutuan'],
    [],
    ['perubahan', 'pembubaran', 'masuk dan keluar', 'pt', 'firma']
  ),
  d(
    'CORP_CV_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar CV',
    ['perubahan anggaran dasar cv', 'perubahan anggaran dasar persekutuan komanditer', 'perubahan cv'],
    ['perubahan anggaran dasar cv', 'perubahan anggaran dasar persekutuan komanditer', 'perubahan cv'],
    ['komanditer', 'maksud dan tujuan'],
    [],
    ['pendirian', 'pembubaran', 'firma', 'persekutuan perdata']
  ),
  d(
    'CORP_FIRMA_MAATSCHAP_PERUBAHAN_AD',
    'CORP',
    'Perubahan Anggaran Dasar Firma dan Persekutuan Perdata',
    ['perubahan anggaran dasar firma', 'perubahan anggaran dasar persekutuan perdata', 'perubahan firma', 'perubahan persekutuan perdata'],
    ['perubahan anggaran dasar firma', 'perubahan anggaran dasar persekutuan perdata', 'perubahan firma', 'perubahan persekutuan perdata'],
    ['firma', 'persekutuan perdata', 'maatschap'],
    [],
    ['pendirian', 'pembubaran', 'cv', 'pt']
  ),
  d(
    'CORP_NON_PT_PERUBAHAN_ANGGOTA',
    'CORP',
    'Perubahan Anggota CV, Firma, dan Persekutuan Perdata',
    ['masuk dan keluar persero', 'perubahan susunan persero', 'perubahan anggota cv', 'perubahan anggota firma', 'pemasukan dan pengeluaran sekutu'],
    ['masuk dan keluar persero', 'perubahan susunan persero', 'pemasukan dan pengeluaran sekutu', 'perubahan anggota cv', 'perubahan anggota firma'],
    ['sekutu', 'persero', 'komanditer', 'komplementer', 'pengunduran diri'],
    [],
    ['pendirian', 'pembubaran', 'pt']
  ),
  d(
    'CORP_CV_PEMBUBARAN',
    'CORP',
    'Pembubaran CV',
    ['pembubaran cv', 'pembubaran persekutuan komanditer', 'akta pembubaran cv', 'pembubaran perseroan komanditer', 'pembubaran perseroan komanditer cv'],
    ['pembubaran cv', 'pembubaran persekutuan komanditer', 'pembubaran perseroan komanditer'],
    ['komanditer'],
    [],
    ['pendirian', 'perubahan', 'firma', 'persekutuan perdata', 'pt']
  ),
  d(
    'CORP_FIRMA_MAATSCHAP_PEMBUBARAN',
    'CORP',
    'Pembubaran Firma dan Persekutuan Perdata',
    ['pembubaran firma', 'pembubaran persekutuan perdata', 'pembubaran maatschap'],
    ['pembubaran firma', 'pembubaran persekutuan perdata', 'pembubaran maatschap'],
    ['firma', 'persekutuan perdata'],
    [],
    ['pendirian', 'perubahan', 'cv', 'pt']
  ),
  d(
    'CORP_UDPD_PENDIRIAN',
    'CORP',
    'Pendirian Usaha Dagang (UD) dan Perusahaan Dagang (PD)',
    ['pendirian perusahaan dagang', 'pendirian perusahaan dagang pd', 'pendirian pd', 'pendirian usaha dagang', 'pendirian usaha dagang ud', 'pendirian ud'],
    ['pendirian perusahaan dagang', 'pendirian pd', 'pendirian usaha dagang', 'pendirian ud'],
    ['perusahaan dagang', 'dagang', 'usaha dagang', 'ud', 'pd'],
    [],
    ['perubahan', 'pembubaran']
  ),

  // =========================================================================
  // B. FIN — PEMBIAYAAN DAN JAMINAN (20 ENTRI, TERMASUK SKMHT)
  // =========================================================================
  d(
    'FIN_PERJANJIAN_KREDIT',
    'FIN',
    'Perjanjian Kredit',
    ['perjanjian kredit', 'perjanjian fasilitas kredit', 'perjanjian kredit modal kerja', 'perjanjian kredit investasi'],
    ['perjanjian kredit', 'fasilitas kredit'],
    ['modal kerja', 'investasi', 'konsumsi', 'rekening koran', 'sindikasi', 'perbankan'],
    [],
    ['perubahan perjanjian kredit', 'addendum', 'restrukturisasi', 'pembiayaan']
  ),
  d(
    'FIN_PERJANJIAN_PEMBIAYAAN',
    'FIN',
    'Perjanjian Pembiayaan',
    ['perjanjian pembiayaan', 'perjanjian pembiayaan konsumen', 'perjanjian pembiayaan modal kerja', 'perjanjian pembiayaan syariah'],
    ['perjanjian pembiayaan', 'fasilitas pembiayaan', 'akad pembiayaan', 'line facility agreement'],
    ['konsumen', 'investasi', 'multiguna', 'syariah', 'murabahah', 'ijarah'],
    [],
    ['perjanjian kredit', 'fidusia']
  ),
  d(
    'FIN_PENGAKUAN_UTANG',
    'FIN',
    'Pengakuan Utang',
    ['pengakuan utang', 'akta pengakuan utang', 'pernyataan pengakuan utang', 'pengakuan hutang', 'pengakuan pembiayaan'],
    ['pengakuan utang', 'pengakuan hutang'],
    ['murni', 'sejumlah uang'],
    [],
    ['dengan kewajiban pembayaran', 'pembebasan utang', 'restrukturisasi']
  ),
  d(
    'FIN_PENGAKUAN_UTANG_BAYAR',
    'FIN',
    'Pengakuan Utang dengan Kewajiban Pembayaran',
    ['pengakuan utang dengan kewajiban pembayaran', 'pengakuan utang dan kesanggupan membayar', 'pengakuan dan pembayaran utang'],
    ['pengakuan utang dengan kewajiban pembayaran', 'pengakuan utang dan kesanggupan membayar', 'pengakuan dan pembayaran utang'],
    ['kewajiban pembayaran', 'angsuran', 'pelunasan'],
    [],
    ['pembebasan utang']
  ),
  d(
    'FIN_PINJAM_MEMINJAM',
    'FIN',
    'Perjanjian Pinjam-Meminjam Uang',
    ['perjanjian pinjam meminjam uang', 'perjanjian pinjam meminjam'],
    ['perjanjian pinjam meminjam uang', 'perjanjian pinjam meminjam', 'perjanjian pinjaman'],
    ['uang', 'dana', 'tanpa bunga', 'berbunga'],
    [],
    ['pinjam pakai', 'perjanjian kredit']
  ),
  d(
    'FIN_PERUBAHAN_KREDIT',
    'FIN',
    'Perubahan Perjanjian Kredit',
    ['perubahan perjanjian kredit', 'addendum perjanjian kredit', 'perubahan dan pernyataan kembali perjanjian kredit'],
    ['perubahan perjanjian kredit', 'addendum perjanjian kredit'],
    ['addendum', 'perpanjangan', 'fasilitas kredit'],
    [],
    ['restrukturisasi', 'penjadwalan kembali']
  ),
  d(
    'FIN_RESTRUKTURISASI_UTANG',
    'FIN',
    'Restrukturisasi Utang',
    ['restrukturisasi utang', 'perjanjian restrukturisasi utang', 'restrukturisasi kredit', 'restrukturisasi pembiayaan'],
    ['restrukturisasi utang', 'restrukturisasi kredit', 'restrukturisasi pembiayaan'],
    ['penyelesaian', 'kredit'],
    [],
    ['penjadwalan kembali', 'pembebasan utang']
  ),
  d(
    'FIN_RESCHEDULING',
    'FIN',
    'Penjadwalan Kembali Utang (Rescheduling)',
    ['penjadwalan kembali utang', 'perjanjian penjadwalan kembali utang', 'penjadwalan kembali pembayaran utang', 'rescheduling utang'],
    ['penjadwalan kembali utang', 'penjadwalan kembali pembayaran', 'rescheduling'],
    ['angsuran', 'tenor', 'kredit'],
    [],
    ['restrukturisasi', 'pembebasan utang']
  ),
  d(
    'FIN_PEMBEBASAN_UTANG',
    'FIN',
    'Pembebasan Utang',
    ['pembebasan utang', 'pernyataan pembebasan utang', 'pernyataan pelunasan dan pembebasan utang', 'kwitansi dan pembebasan'],
    ['pembebasan utang', 'pelunasan dan pembebasan'],
    ['pelunasan', 'pelepasan tagihan'],
    [],
    ['pengakuan utang', 'restrukturisasi']
  ),
  d(
    'FIN_CESSIE',
    'FIN',
    'Pengalihan Piutang (Cessie)',
    ['pengalihan piutang', 'cessie', 'akta cessie', 'pengalihan hak tagih', 'perjanjian pengalihan piutang'],
    ['pengalihan piutang', 'cessie', 'pengalihan hak tagih'],
    ['piutang', 'tagihan'],
    [],
    ['subrogasi', 'novasi', 'pengalihan hak dan kewajiban']
  ),
  d(
    'FIN_SUBROGASI',
    'FIN',
    'Subrogasi',
    ['subrogasi', 'akta subrogasi', 'perjanjian subrogasi', 'penggantian hak kreditur'],
    ['subrogasi', 'penggantian hak kreditur'],
    ['pembayaran', 'hak tagih'],
    [],
    ['cessie', 'novasi']
  ),
  d(
    'FIN_NOVASI',
    'FIN',
    'Novasi',
    ['novasi', 'akta novasi', 'perjanjian novasi', 'pembaruan utang'],
    ['novasi', 'pembaruan utang'],
    ['subjektif', 'objektif', 'utang'],
    [],
    ['cessie', 'subrogasi', 'restrukturisasi']
  ),
  d(
    'FIN_BORGTOCHT',
    'FIN',
    'Penanggungan Utang (Borgtocht)',
    ['penanggungan utang', 'borgtocht', 'perjanjian penanggungan', 'jaminan perorangan', 'personal guarantee'],
    ['penanggungan utang', 'borgtocht', 'jaminan perorangan', 'personal guarantee'],
    ['penanggung', 'perorangan'],
    [],
    ['corporate guarantee', 'jaminan perusahaan']
  ),
  d(
    'FIN_FIDUSIA',
    'FIN',
    'Jaminan Fidusia',
    ['jaminan fidusia', 'akta jaminan fidusia', 'pembebanan jaminan fidusia'],
    ['jaminan fidusia', 'pembebanan jaminan fidusia'],
    ['kendaraan', 'mesin', 'persediaan', 'piutang', 'benda bergerak'],
    ['ajf'],
    ['perubahan jaminan fidusia', 'roya fidusia', 'gadai']
  ),
  d(
    'FIN_FIDUSIA_PERUBAHAN',
    'FIN',
    'Perubahan Jaminan Fidusia',
    ['perubahan jaminan fidusia', 'akta perubahan jaminan fidusia', 'addendum jaminan fidusia'],
    ['perubahan jaminan fidusia', 'addendum jaminan fidusia'],
    ['fidusia', 'penggantian objek'],
    [],
    []
  ),
  d(
    'FIN_GADAI_SAHAM',
    'FIN',
    'Gadai Saham',
    ['gadai saham', 'perjanjian gadai saham', 'akta gadai saham'],
    ['gadai saham'],
    ['perseroan', 'lembar saham'],
    [],
    ['gadai deposito', 'gadai giro', 'jual beli saham']
  ),
  d(
    'FIN_GADAI_DEPOSITO',
    'FIN',
    'Gadai Deposito',
    ['gadai deposito', 'perjanjian gadai deposito', 'akta gadai deposito', 'gadai deposito berjangka'],
    ['gadai deposito'],
    ['berjangka', 'perbankan'],
    [],
    ['gadai saham', 'gadai giro']
  ),
  d(
    'FIN_GADAI_GIRO',
    'FIN',
    'Gadai Giro',
    ['gadai giro', 'perjanjian gadai giro', 'gadai rekening giro', 'gadai rekening'],
    ['gadai giro', 'gadai rekening'],
    ['rekening', 'perbankan'],
    [],
    ['gadai saham', 'gadai deposito']
  ),
  d(
    'FIN_CORPORATE_GUARANTEE',
    'FIN',
    'Jaminan Perusahaan (Corporate Guarantee)',
    ['jaminan perusahaan', 'corporate guarantee', 'perjanjian jaminan perusahaan', 'penanggungan perusahaan', 'penjaminan perusahaan', 'perjanjian penjaminan perusahaan'],
    ['jaminan perusahaan', 'corporate guarantee', 'penanggungan perusahaan', 'penjaminan perusahaan'],
    ['perseroan', 'korporasi'],
    ['cg'],
    ['borgtocht', 'personal guarantee']
  ),
  d(
    'FIN_GARANSI_BANK',
    'FIN',
    'Garansi Bank',
    ['garansi bank', 'perjanjian garansi bank', 'bank garansi'],
    ['garansi bank', 'bank garansi'],
    ['bank', 'penjamin', 'beneficiary', 'jaminan pelaksanaan'],
    [],
    ['addendum', 'perubahan']
  ),
  d(
    'FIN_PERUBAHAN_GARANSI_BANK',
    'FIN',
    'Perubahan Garansi Bank',
    ['addendum garansi bank', 'perubahan garansi bank', 'perubahan perjanjian garansi bank'],
    ['addendum garansi bank', 'perubahan garansi bank', 'perubahan perjanjian garansi bank'],
    ['garansi', 'bank'],
    [],
    []
  ),
  d(
    'FIN_GADAI_TABUNGAN',
    'FIN',
    'Gadai Tabungan',
    ['gadai tabungan', 'perjanjian gadai tabungan', 'akad gadai tabungan'],
    ['gadai tabungan'],
    ['tabungan', 'perbankan'],
    [],
    ['gadai saham', 'gadai deposito', 'gadai giro']
  ),
  d(
    'FIN_BUY_BACK_GUARANTEE',
    'FIN',
    'Perjanjian Beli Kembali (Buy Back Guarantee)',
    ['perjanjian beli kembali buy back guarantee', 'perjanjian beli kembali buy back guarantee pt', 'perjanjian beli kembali', 'buy back guarantee'],
    ['beli kembali', 'buy back guarantee', 'buy back'],
    ['jaminan', 'pengembang', 'unit', 'debitur'],
    [],
    []
  ),
  d(
    'FIN_SKMHT',
    'FIN',
    'Surat Kuasa Membebankan Hak Tanggungan (SKMHT)',
    ['surat kuasa membebankan hak tanggungan', 'kuasa membebankan hak tanggungan', 'skmht'],
    ['surat kuasa membebankan hak tanggungan', 'kuasa membebankan hak tanggungan'],
    ['hak tanggungan', 'peringkat pertama', 'peringkat kedua', 'tanah'],
    ['skmht'],
    ['apht', 'pemberian hak tanggungan', 'kuasa menjual', 'kuasa khusus']
  ),

  // =========================================================================
  // C. OBL — PERIKATAN DAN PERJANJIAN (33 ENTRI)
  // =========================================================================
  d(
    'OBL_PERJANJIAN_JUAL_BELI',
    'OBL',
    'Perjanjian Jual Beli',
    ['perjanjian jual beli', 'perjanjian jual beli barang', 'perjanjian jual beli aset', 'perjanjian jual beli kapal', 'perjanjian jual beli mesin'],
    ['perjanjian jual beli'],
    ['barang', 'mesin', 'kendaraan', 'kapal', 'peralatan', 'aset bergerak'],
    [],
    ['tanah', 'bangunan', 'rumah', 'hak milik', 'hak guna bangunan', 'saham', 'pengikatan', 'ppjb', 'sewa beli', 'rusun', 'rumah susun', 'kavling', 'apartemen', 'ruko', 'gudang']
  ),
  d(
    'OBL_PPJB_SAHAM_BERGERAK',
    'OBL',
    'Pengikatan Jual Beli Saham dan Aset Bergerak',
    ['pengikatan jual beli saham', 'perjanjian pengikatan jual beli saham', 'pengikatan jual beli aset bergerak'],
    ['pengikatan jual beli saham', 'pengikatan jual beli aset', 'pengikatan jual beli kendaraan', 'pengikatan jual beli mesin', 'pengikatan jual beli kapal'],
    ['saham', 'bergerak', 'mesin', 'kendaraan', 'kapal'],
    [],
    ['tanah', 'bangunan', 'rumah', 'rusun', 'kavling', 'ppjb tanah']
  ),
  d(
    'OBL_TUKAR_MENUKAR',
    'OBL',
    'Perjanjian Tukar-Menukar',
    ['perjanjian tukar menukar', 'tukar menukar barang', 'perjanjian tukar menukar aset'],
    ['perjanjian tukar menukar', 'tukar menukar'],
    ['barang', 'aset bergerak', 'kendaraan'],
    [],
    ['tanah', 'bangunan', 'hak milik']
  ),
  d(
    'OBL_SEWA_MENYEWA',
    'OBL',
    'Perjanjian Sewa-Menyewa',
    ['perjanjian sewa menyewa', 'perjanjian sewa', 'perjanjian sewa kendaraan', 'perjanjian sewa mesin', 'perjanjian sewa alat berat'],
    ['perjanjian sewa menyewa', 'perjanjian sewa'],
    ['kendaraan', 'mesin', 'alat berat', 'peralatan', 'kapal'],
    [],
    ['tanah', 'bangunan', 'rumah', 'ruko', 'gudang', 'kantor', 'sewa beli', 'pengoperan hak sewa']
  ),
  d(
    'OBL_SEWA_BELI',
    'OBL',
    'Perjanjian Sewa Beli',
    ['perjanjian sewa beli', 'sewa beli', 'perjanjian sewa guna usaha'],
    ['perjanjian sewa beli', 'sewa beli', 'sewa guna usaha'],
    ['kendaraan', 'mesin', 'peralatan', 'angsuran'],
    [],
    ['sewa menyewa', 'sewa tanah', 'sewa bangunan']
  ),
  d(
    'OBL_PINJAM_PAKAI',
    'OBL',
    'Perjanjian Pinjam Pakai',
    ['perjanjian pinjam pakai', 'pinjam pakai', 'perjanjian pinjam pakai barang'],
    ['perjanjian pinjam pakai', 'pinjam pakai'],
    ['barang', 'kendaraan', 'peralatan', 'sementara'],
    [],
    ['pinjam meminjam', 'sewa menyewa']
  ),
  d(
    'OBL_PENITIPAN_BARANG',
    'OBL',
    'Perjanjian Penitipan Barang',
    ['perjanjian penitipan barang', 'penitipan barang', 'perjanjian konsinyasi', 'konsinyasi barang'],
    ['perjanjian penitipan barang', 'penitipan barang', 'perjanjian konsinyasi', 'konsinyasi'],
    ['barang', 'dokumen', 'sementara'],
    [],
    ['wasiat olografis']
  ),
  d(
    'OBL_PERJANJIAN_HIBAH',
    'OBL',
    'Perjanjian Hibah',
    ['perjanjian hibah', 'hibah saham', 'hibah barang bergerak', 'hibah uang'],
    ['perjanjian hibah', 'hibah saham', 'hibah uang'],
    ['saham', 'uang', 'barang bergerak', 'kendaraan'],
    [],
    ['tanah', 'bangunan', 'rumah', 'hak milik', 'wasiat']
  ),
  d(
    'OBL_PERDAMAIAN',
    'OBL',
    'Perjanjian Perdamaian (Dading)',
    ['perjanjian perdamaian', 'akta perdamaian', 'dading', 'kesepakatan perdamaian'],
    ['perjanjian perdamaian', 'akta perdamaian', 'dading'],
    ['penyelesaian sengketa', 'bersama'],
    [],
    ['pembatalan perjanjian']
  ),
  d(
    'OBL_PEMBATALAN_PERJANJIAN',
    'OBL',
    'Pembatalan Perjanjian',
    ['pembatalan perjanjian', 'akta pembatalan perjanjian', 'pengakhiran perjanjian', 'kesepakatan pembatalan perjanjian'],
    ['pembatalan perjanjian', 'pengakhiran perjanjian'],
    ['kesepakatan', 'pengakhiran'],
    [],
    ['perdamaian', 'pencabutan kuasa', 'pencabutan wasiat']
  ),
  d(
    'OBL_KERJA_SAMA',
    'OBL',
    'Perjanjian Kerja Sama',
    ['perjanjian kerja sama', 'nota kesepahaman', 'perjanjian kerjasama usaha', 'perjanjian kemitraan'],
    ['perjanjian kerja sama', 'perjanjian kerjasama', 'nota kesepahaman'],
    ['usaha', 'bisnis', 'investasi', 'kemitraan'],
    ['pks', 'mou'],
    ['kerja sama operasional', 'kso', 'joint venture', 'konsorsium']
  ),
  d(
    'OBL_KSO',
    'OBL',
    'Perjanjian Kerja Sama Operasional (KSO)',
    ['perjanjian kerja sama operasional', 'kerja sama operasional', 'perjanjian kso'],
    ['kerja sama operasional', 'kerjasama operasional', 'perjanjian kso'],
    ['proyek', 'operasional'],
    ['kso'],
    []
  ),
  d(
    'OBL_JOINT_VENTURE',
    'OBL',
    'Perjanjian Joint Venture',
    ['perjanjian joint venture', 'joint venture agreement', 'perjanjian usaha patungan'],
    ['joint venture', 'usaha patungan'],
    ['patungan', 'investasi'],
    ['jv', 'jva'],
    []
  ),
  d(
    'OBL_BOT',
    'OBL',
    'Perjanjian Bangun Guna Serah (BOT)',
    ['perjanjian bangun guna serah', 'bangun guna serah', 'build operate transfer'],
    ['bangun guna serah', 'build operate transfer'],
    ['infrastruktur', 'aset'],
    ['bot'],
    ['bangun serah guna', 'bto', 'bangun milik guna', 'boot', 'boo']
  ),
  d(
    'OBL_BTO',
    'OBL',
    'Perjanjian Bangun Serah Guna (BTO)',
    ['perjanjian bangun serah guna', 'bangun serah guna', 'build transfer operate'],
    ['bangun serah guna', 'build transfer operate'],
    ['infrastruktur', 'aset'],
    ['bto'],
    ['bangun guna serah', 'bot', 'bangun milik guna']
  ),
  d(
    'OBL_BOOT_BOO',
    'OBL',
    'Perjanjian Bangun Milik Guna (BOOT/BOO)',
    ['perjanjian bangun milik guna', 'bangun milik guna', 'build own operate transfer', 'build own operate'],
    ['bangun milik guna', 'build own operate'],
    ['infrastruktur', 'fasilitas'],
    ['boot', 'boo'],
    ['bangun guna serah', 'bot', 'bangun serah guna', 'bto']
  ),
  d(
    'OBL_PENGELOLAAN',
    'OBL',
    'Perjanjian Pengelolaan',
    ['perjanjian pengelolaan', 'perjanjian pengelolaan aset', 'perjanjian manajemen'],
    ['perjanjian pengelolaan', 'perjanjian manajemen'],
    ['aset', 'operasional'],
    [],
    ['pengelolaan gedung', 'pengelolaan usaha', 'pengelolaan properti']
  ),
  d(
    'OBL_PENGELOLAAN_GEDUNG',
    'OBL',
    'Perjanjian Pengelolaan Gedung',
    ['perjanjian pengelolaan gedung', 'pengelolaan gedung', 'building management agreement'],
    ['pengelolaan gedung', 'building management'],
    ['perkantoran', 'apartemen', 'pusat perbelanjaan'],
    [],
    ['pengelolaan usaha', 'pengelolaan properti']
  ),
  d(
    'OBL_PENGELOLAAN_USAHA',
    'OBL',
    'Perjanjian Pengelolaan Usaha',
    ['perjanjian pengelolaan usaha', 'pengelolaan usaha', 'perjanjian operasional usaha'],
    ['pengelolaan usaha'],
    ['hotel', 'restoran', 'klinik', 'bisnis'],
    [],
    ['pengelolaan gedung', 'pengelolaan properti']
  ),
  d(
    'OBL_PEMBORONGAN',
    'OBL',
    'Perjanjian Pemborongan Pekerjaan',
    ['perjanjian pemborongan pekerjaan', 'perjanjian pemborongan', 'perjanjian jasa konstruksi', 'kontrak konstruksi'],
    ['pemborongan pekerjaan', 'perjanjian pemborongan', 'jasa konstruksi', 'kontrak konstruksi'],
    ['konstruksi', 'pembangunan', 'proyek'],
    ['epc'],
    ['pengadaan barang dan jasa', 'perjanjian kerja']
  ),
  d(
    'OBL_PERJANJIAN_JASA',
    'OBL',
    'Perjanjian Jasa',
    ['perjanjian jasa', 'perjanjian pemberian jasa', 'perjanjian jasa konsultasi', 'perjanjian layanan'],
    ['perjanjian jasa', 'pemberian jasa', 'jasa konsultasi'],
    ['konsultasi', 'profesional', 'teknis', 'manajemen'],
    [],
    ['jasa konstruksi', 'pengadaan barang dan jasa', 'perjanjian kerja']
  ),
  d(
    'OBL_PERJANJIAN_KERJA',
    'OBL',
    'Perjanjian Kerja',
    ['perjanjian kerja', 'perjanjian kerja waktu tertentu', 'perjanjian kerja waktu tidak tertentu', 'kontrak kerja'],
    ['perjanjian kerja', 'kontrak kerja'],
    ['waktu tertentu', 'waktu tidak tertentu', 'tenaga ahli', 'ekspatriat'],
    ['pkwt', 'pkwtt'],
    ['kerja sama', 'pemborongan pekerjaan', 'perjanjian jasa']
  ),
  d(
    'OBL_KEAGENAN',
    'OBL',
    'Perjanjian Keagenan',
    ['perjanjian keagenan', 'keagenan', 'perjanjian agen tunggal'],
    ['perjanjian keagenan', 'agen tunggal'],
    ['agen', 'pemasaran', 'wilayah'],
    [],
    []
  ),
  d(
    'OBL_DISTRIBUSI',
    'OBL',
    'Perjanjian Distribusi',
    ['perjanjian distribusi', 'perjanjian distributor', 'perjanjian distributor tunggal'],
    ['perjanjian distribusi', 'perjanjian distributor'],
    ['distributor', 'eksklusif', 'produk'],
    [],
    []
  ),
  d(
    'OBL_KOMISI',
    'OBL',
    'Perjanjian Komisi',
    ['perjanjian komisi', 'perjanjian komisioner', 'perjanjian imbalan jasa perantara'],
    ['perjanjian komisi', 'perjanjian komisioner'],
    ['komisioner', 'perantara'],
    [],
    ['keagenan', 'distribusi']
  ),
  d(
    'OBL_WARALABA',
    'OBL',
    'Perjanjian Waralaba (Franchise)',
    ['perjanjian waralaba', 'perjanjian franchise', 'franchise agreement'],
    ['perjanjian waralaba', 'perjanjian franchise'],
    ['waralaba', 'gerai', 'merek'],
    [],
    []
  ),
  d(
    'OBL_LISENSI',
    'OBL',
    'Perjanjian Lisensi',
    ['perjanjian lisensi', 'perjanjian lisensi merek', 'perjanjian lisensi paten', 'perjanjian lisensi perangkat lunak'],
    ['perjanjian lisensi'],
    ['merek', 'paten', 'hak cipta', 'perangkat lunak', 'hki', 'teknologi'],
    [],
    []
  ),
  d(
    'OBL_KONTRAK_MANUFAKTUR',
    'OBL',
    'Perjanjian Kontrak Manufaktur',
    ['perjanjian kontrak manufaktur', 'perjanjian maklon', 'manufacturing agreement'],
    ['kontrak manufaktur', 'perjanjian maklon'],
    ['produksi', 'manufaktur', 'maklon'],
    ['oem'],
    [],
    false // Menunggu verifikasi praktik kenotariatan
  ),
  d(
    'OBL_NDA',
    'OBL',
    'Perjanjian Kerahasiaan (NDA)',
    ['perjanjian kerahasiaan', 'non disclosure agreement', 'perjanjian menjaga kerahasiaan'],
    ['perjanjian kerahasiaan', 'non disclosure agreement', 'menjaga kerahasiaan'],
    ['informasi rahasia', 'timbal balik'],
    ['nda'],
    []
  ),
  d(
    'OBL_BAGI_HASIL',
    'OBL',
    'Perjanjian Bagi Hasil',
    ['perjanjian bagi hasil', 'perjanjian musyarakah', 'perjanjian mudharabah', 'perjanjian pembagian keuntungan'],
    ['perjanjian bagi hasil', 'perjanjian musyarakah', 'perjanjian mudharabah', 'akad musyarakah', 'akad mudharabah', 'pembagian keuntungan'],
    ['syariah', 'keuntungan', 'usaha', 'musyarakah', 'mudharabah'],
    [],
    ['joint venture']
  ),
  d(
    'OBL_KONSORSIUM',
    'OBL',
    'Perjanjian Konsorsium',
    ['perjanjian konsorsium', 'kesepakatan konsorsium', 'consortium agreement'],
    ['perjanjian konsorsium', 'kesepakatan konsorsium'],
    ['tender', 'proyek'],
    [],
    []
  ),
  d(
    'OBL_PENGADAAN',
    'OBL',
    'Perjanjian Pengadaan Barang dan Jasa',
    ['perjanjian pengadaan barang dan jasa', 'perjanjian pengadaan barang', 'perjanjian pasokan barang'],
    ['pengadaan barang dan jasa', 'pengadaan barang', 'pasokan barang'],
    ['pengadaan', 'pemasokan'],
    ['procurement'],
    ['pemborongan pekerjaan', 'perjanjian jasa']
  ),
  d(
    'OBL_PENGALIHAN_HAK_KEWAJIBAN',
    'OBL',
    'Perjanjian Pengalihan Hak dan Kewajiban',
    ['perjanjian pengalihan hak dan kewajiban', 'pengalihan hak dan kewajiban'],
    ['pengalihan hak dan kewajiban'],
    ['kontrak', 'perjanjian'],
    [],
    ['pengalihan piutang', 'cessie', 'pengalihan hak atas saham', 'pelepasan hak']
  ),

  // =========================================================================
  // D. PROP — PROPERTI DAN PERTANAHAN NON-PPAT (10 ENTRI)
  // =========================================================================
  d(
    'PROP_PPJB_TANAH_BANGUNAN',
    'PROP',
    'Perjanjian Pengikatan Jual Beli (PPJB) Tanah dan Bangunan',
    ['perjanjian pengikatan jual beli tanah dan bangunan', 'ppjb tanah dan bangunan', 'perjanjian pengikatan jual beli tanah', 'perjanjian pengikatan jual beli rumah', 'perjanjian pengikatan jual beli satuan rumah susun', 'perjanjian pengikatan jual beli'],
    ['pengikatan jual beli tanah', 'pengikatan jual beli bangunan', 'pengikatan jual beli rumah', 'ppjb tanah', 'ppjb rumah', 'ppjb rusun', 'perjanjian pengikatan jual beli', 'pengikatan jual beli kavling', 'perjanjian pengikatan jual beli'],
    ['tanah', 'bangunan', 'rumah', 'rusun', 'kavling', 'ruko', 'lunas', 'belum lunas'],
    ['ppjb'],
    ['akta jual beli', 'ajb', 'saham', 'kendaraan', 'mesin']
  ),
  d(
    'PROP_PELEPASAN_HAK',
    'PROP',
    'Pelepasan Hak',
    ['pelepasan hak', 'akta pelepasan hak', 'pernyataan pelepasan hak', 'pelepasan hak atas tanah'],
    ['pelepasan hak'],
    ['tanah', 'kepentingan umum', 'ganti rugi'],
    ['sph'],
    ['pengalihan hak atas saham', 'kuasa menjual']
  ),
  d(
    'PROP_SEWA_TANAH',
    'PROP',
    'Perjanjian Sewa Tanah',
    ['perjanjian sewa tanah', 'perjanjian sewa menyewa tanah', 'perjanjian sewa lahan'],
    ['perjanjian sewa tanah', 'sewa menyewa tanah', 'perjanjian sewa lahan'],
    ['lahan', 'persil', 'kosong'],
    [],
    ['bangunan', 'rumah', 'ruko', 'pengoperan hak sewa']
  ),
  d(
    'PROP_SEWA_BANGUNAN',
    'PROP',
    'Perjanjian Sewa Bangunan',
    ['perjanjian sewa bangunan', 'perjanjian sewa menyewa bangunan', 'perjanjian sewa rumah', 'perjanjian sewa ruko', 'perjanjian sewa gedung', 'perjanjian sewa gudang', 'perjanjian sewa ruang kantor'],
    ['perjanjian sewa bangunan', 'sewa menyewa bangunan', 'perjanjian sewa rumah', 'perjanjian sewa ruko', 'perjanjian sewa gudang', 'perjanjian sewa ruang kantor'],
    ['rumah', 'ruko', 'gudang', 'kantor', 'apartemen', 'kios'],
    [],
    ['pengoperan hak sewa', 'sewa beli']
  ),
  d(
    'PROP_PEMANFAATAN_TANAH',
    'PROP',
    'Perjanjian Pemanfaatan Tanah',
    ['perjanjian pemanfaatan tanah', 'perjanjian penggunaan tanah', 'kerja sama pemanfaatan tanah'],
    ['pemanfaatan tanah', 'penggunaan tanah'],
    ['lahan', 'area'],
    [],
    ['sewa tanah', 'penggunaan bangunan']
  ),
  d(
    'PROP_PENGELOLAAN_PROPERTI',
    'PROP',
    'Perjanjian Pengelolaan Properti',
    ['perjanjian pengelolaan properti', 'perjanjian pengelolaan kawasan', 'perjanjian pengelolaan perumahan'],
    ['pengelolaan properti', 'pengelolaan kawasan', 'pengelolaan perumahan'],
    ['kawasan', 'perumahan', 'komersial'],
    [],
    ['pengelolaan gedung', 'pengelolaan usaha']
  ),
  d(
    'PROP_PEMBANGUNAN_PROPERTI',
    'PROP',
    'Perjanjian Pembangunan Properti',
    ['perjanjian pembangunan properti', 'perjanjian pengembangan properti', 'kerja sama pembangunan perumahan'],
    ['pembangunan properti', 'pengembangan properti', 'pembangunan perumahan'],
    ['perumahan', 'kawasan', 'komersial'],
    [],
    ['pemborongan pekerjaan']
  ),
  d(
    'PROP_PENGGUNAAN_BANGUNAN',
    'PROP',
    'Perjanjian Penggunaan Bangunan',
    ['perjanjian penggunaan bangunan', 'perjanjian pinjam pakai bangunan', 'perjanjian pemanfaatan bangunan'],
    ['penggunaan bangunan', 'pemanfaatan bangunan', 'pinjam pakai bangunan'],
    ['ruangan', 'fasilitas'],
    [],
    ['sewa bangunan', 'pengosongan bangunan']
  ),
  d(
    'PROP_PENGIKATAN_PENYERAHAN_BANGUNAN',
    'PROP',
    'Pengikatan Penyerahan Bangunan',
    ['pengikatan penyerahan bangunan', 'perjanjian penyerahan bangunan', 'kesepakatan penyerahan bangunan'],
    ['pengikatan penyerahan bangunan', 'perjanjian penyerahan bangunan'],
    ['fisik', 'unit'],
    [],
    ['ppjb', 'pengosongan bangunan']
  ),
  d(
    'PROP_PENGOPERAN_HAK_SEWA',
    'PROP',
    'Perjanjian Pengoperan Hak Sewa',
    ['perjanjian pengoperan hak sewa', 'pengoperan hak sewa', 'pengalihan hak sewa', 'over kontrak sewa'],
    ['pengoperan hak sewa', 'pengalihan hak sewa', 'over kontrak'],
    ['sewa', 'sisa masa sewa'],
    [],
    ['sewa tanah', 'sewa bangunan']
  ),
  d(
    'PROP_PENGOSONGAN_BANGUNAN',
    'PROP',
    'Perjanjian Pengosongan Bangunan',
    ['perjanjian pengosongan bangunan', 'perjanjian pengosongan tanah dan bangunan', 'kesepakatan pengosongan rumah'],
    ['perjanjian pengosongan', 'kesepakatan pengosongan'],
    ['tanah', 'rumah', 'bangunan'],
    [],
    ['berita acara pengosongan']
  ),
  d(
    'PROP_CONSENT_ROYA',
    'PROP',
    'Consent Roya',
    ['consent roya', 'izin roya', 'akta izin roya', 'persetujuan roya'],
    ['consent roya', 'izin roya', 'persetujuan roya'],
    ['hak tanggungan', 'sertifikat', 'hilang', 'kreditur'],
    [],
    []
  ),

  // =========================================================================
  // E. FAM — KELUARGA, PERKAWINAN DAN WARIS (13 ENTRI)
  // =========================================================================
  d(
    'FAM_PERJANJIAN_KAWIN',
    'FAM',
    'Perjanjian Kawin',
    ['perjanjian kawin', 'perjanjian perkawinan', 'perjanjian pra nikah', 'perjanjian selama perkawinan'],
    ['perjanjian kawin', 'perjanjian perkawinan', 'pra nikah'],
    ['perkawinan', 'nikah'],
    [],
    ['perubahan perjanjian kawin', 'pisah harta']
  ),
  d(
    'FAM_PISAH_HARTA',
    'FAM',
    'Perjanjian Pisah Harta',
    ['perjanjian pisah harta', 'perjanjian pemisahan harta', 'pemisahan harta kekayaan perkawinan'],
    ['pisah harta', 'pemisahan harta'],
    ['perkawinan', 'kekayaan'],
    [],
    ['pembagian harta bersama', 'pengaturan harta bersama']
  ),
  d(
    'FAM_PERUBAHAN_PERJANJIAN_KAWIN',
    'FAM',
    'Perubahan Perjanjian Kawin',
    ['perubahan perjanjian kawin', 'perubahan perjanjian perkawinan', 'pencabutan perjanjian kawin'],
    ['perubahan perjanjian kawin', 'perubahan perjanjian perkawinan', 'pencabutan perjanjian kawin'],
    ['perkawinan'],
    [],
    []
  ),
  d(
    'FAM_PENGATURAN_HARTA_BERSAMA',
    'FAM',
    'Pengaturan Harta Bersama',
    ['pengaturan harta bersama', 'perjanjian pengaturan harta bersama', 'kesepakatan harta bersama'],
    ['pengaturan harta bersama', 'kesepakatan harta bersama'],
    ['suami istri', 'gono gini'],
    [],
    ['pembagian harta bersama', 'pisah harta']
  ),
  d(
    'FAM_PEMBAGIAN_HARTA_BERSAMA',
    'FAM',
    'Pembagian Harta Bersama',
    ['pembagian harta bersama', 'perjanjian pembagian harta bersama', 'pembagian harta gono gini'],
    ['pembagian harta bersama', 'pembagian harta gono gini'],
    ['suami istri', 'perceraian'],
    [],
    ['pengaturan harta bersama', 'pembagian harta warisan']
  ),
  d(
    'FAM_WASIAT_UMUM',
    'FAM',
    'Wasiat Umum (Openbaar Testament)',
    ['wasiat umum', 'akta wasiat', 'surat wasiat umum', 'openbaar testament', 'surat wasiat'],
    ['wasiat umum', 'openbaar testament', 'akta wasiat'],
    ['testamen', 'wasiat'],
    [],
    ['wasiat rahasia', 'wasiat olografis', 'pencabutan wasiat']
  ),
  d(
    'FAM_WASIAT_RAHASIA',
    'FAM',
    'Wasiat Rahasia (Geheim Testament)',
    ['wasiat rahasia', 'akta penceritaan wasiat rahasia', 'geheim testament'],
    ['wasiat rahasia', 'geheim testament'],
    ['tertutup', 'wasiat'],
    [],
    ['wasiat umum', 'wasiat olografis', 'pencabutan wasiat']
  ),
  d(
    'FAM_WASIAT_OLOGRAFIS',
    'FAM',
    'Penyimpanan Wasiat Olografis',
    ['penyimpanan wasiat olografis', 'akta penyimpanan wasiat', 'wasiat olografis', 'olographis testament'],
    ['wasiat olografis', 'penyimpanan wasiat', 'olographis testament'],
    ['penyimpanan', 'wasiat'],
    [],
    ['wasiat umum', 'wasiat rahasia', 'pencabutan wasiat']
  ),
  d(
    'FAM_PENCABUTAN_WASIAT',
    'FAM',
    'Pencabutan Wasiat',
    ['pencabutan wasiat', 'akta pencabutan wasiat', 'pencabutan surat wasiat'],
    ['pencabutan wasiat', 'pencabutan surat wasiat'],
    ['wasiat'],
    [],
    ['pencabutan kuasa']
  ),
  d(
    'FAM_HIBAH_NON_PPAT',
    'FAM',
    'Hibah Selain Objek Kewenangan PPAT',
    ['hibah saham keluarga', 'hibah harta bergerak', 'hibah uang kepada anak'],
    ['hibah keluarga', 'hibah harta bergerak'],
    ['keluarga', 'anak', 'bergerak'],
    [],
    ['tanah', 'bangunan', 'rumah', 'hak milik', 'perjanjian hibah', 'wasiat']
  ),
  d(
    'FAM_PEMBAGIAN_WARISAN',
    'FAM',
    'Pembagian Harta Warisan',
    ['pembagian harta warisan', 'perjanjian pembagian warisan', 'pembagian harta peninggalan'],
    ['pembagian harta warisan', 'pembagian warisan', 'pembagian harta peninggalan', 'pembagian harta waris'],
    ['ahli waris', 'peninggalan'],
    [],
    ['pembagian harta bersama', 'pernyataan ahli waris']
  ),
  d(
    'FAM_PENOLAKAN_WARISAN',
    'FAM',
    'Pernyataan Penolakan Warisan',
    ['pernyataan penolakan warisan', 'penolakan warisan', 'pernyataan menolak warisan'],
    ['penolakan warisan', 'menolak warisan'],
    ['waris', 'ahli waris'],
    [],
    ['pernyataan ahli waris', 'pembagian harta warisan']
  ),
  d(
    'FAM_KESEPAKATAN_AHLI_WARIS',
    'FAM',
    'Kesepakatan Ahli Waris',
    ['kesepakatan ahli waris', 'perjanjian kesepakatan ahli waris', 'persetujuan para ahli waris'],
    ['kesepakatan ahli waris', 'persetujuan para ahli waris'],
    ['ahli waris', 'warisan'],
    [],
    ['pernyataan ahli waris']
  ),
  d(
    'FAM_PERWALIAN',
    'FAM',
    'Perwalian',
    ['pernyataan perwalian', 'perwalian', 'penetapan perwalian', 'pengangkatan wali'],
    ['pernyataan perwalian', 'perwalian', 'pengangkatan wali'],
    ['anak', 'di bawah umur', 'wali', 'pengampuan'],
    [],
    []
  ),

  // =========================================================================
  // F. LEGAL — KUASA, PERNYATAAN, PERSETUJUAN DAN PENGAKUAN (17 ENTRI)
  // =========================================================================
  d(
    'LEGAL_KUASA_UMUM',
    'LEGAL',
    'Kuasa Umum',
    ['kuasa umum', 'surat kuasa umum', 'akta kuasa umum'],
    ['kuasa umum'],
    ['umum'],
    [],
    ['kuasa khusus', 'kuasa menjual', 'kuasa mengurus', 'pencabutan kuasa', 'skmht']
  ),
  d(
    'LEGAL_KUASA_KHUSUS',
    'LEGAL',
    'Kuasa Khusus',
    ['kuasa khusus', 'surat kuasa khusus', 'akta kuasa khusus', 'kuasa mengambil', 'surat kuasa mengambil'],
    ['kuasa khusus', 'kuasa mengambil'],
    ['khusus', 'kuasa'],
    [],
    ['kuasa umum', 'kuasa menjual', 'kuasa mengurus', 'kuasa substitusi', 'rups', 'pemegang saham', 'perbankan', 'hak tanggungan', 'skmht', 'pencabutan']
  ),
  d(
    'LEGAL_KUASA_MENJUAL',
    'LEGAL',
    'Kuasa Menjual',
    ['kuasa menjual', 'surat kuasa menjual', 'kuasa untuk menjual', 'kuasa menjual dan melepaskan hak'],
    ['kuasa menjual', 'kuasa untuk menjual', 'kuasa menjual dan melepaskan'],
    ['menjual', 'mengalihkan'],
    [],
    ['hak tanggungan', 'skmht', 'pencabutan']
  ),
  d(
    'LEGAL_KUASA_MENGURUS',
    'LEGAL',
    'Kuasa Mengurus',
    ['kuasa mengurus', 'surat kuasa mengurus', 'kuasa pengurusan', 'kuasa mengurus perizinan'],
    ['kuasa mengurus', 'kuasa pengurusan'],
    ['perizinan', 'administrasi', 'pajak', 'sertifikat'],
    [],
    ['kuasa menjual', 'pencabutan']
  ),
  d(
    'LEGAL_KUASA_SUBSTITUSI',
    'LEGAL',
    'Kuasa Substitusi',
    ['kuasa substitusi', 'surat kuasa substitusi', 'kuasa melimpahkan'],
    ['kuasa substitusi', 'kuasa melimpahkan'],
    ['substitusi', 'pelimpahan'],
    [],
    ['pencabutan']
  ),
  d(
    'LEGAL_KUASA_RUPS',
    'LEGAL',
    'Kuasa Menghadiri RUPS',
    ['kuasa menghadiri rups', 'surat kuasa menghadiri rups', 'kuasa menghadiri rapat umum pemegang saham'],
    ['kuasa menghadiri rups', 'kuasa menghadiri rapat umum pemegang saham'],
    ['rups', 'rupslb', 'perseroan'],
    [],
    ['pernyataan keputusan', 'berita acara', 'pencabutan']
  ),
  d(
    'LEGAL_KUASA_PEMEGANG_SAHAM',
    'LEGAL',
    'Kuasa Mewakili Pemegang Saham',
    ['kuasa mewakili pemegang saham', 'surat kuasa pemegang saham', 'kuasa menggunakan hak suara'],
    ['kuasa mewakili pemegang saham', 'kuasa pemegang saham', 'kuasa menggunakan hak suara'],
    ['pemegang saham', 'perseroan'],
    [],
    ['menghadiri rups', 'pencabutan']
  ),
  d(
    'LEGAL_KUASA_PERBANKAN',
    'LEGAL',
    'Kuasa Perbankan',
    ['kuasa perbankan', 'kuasa pengelolaan rekening', 'kuasa pendebetan rekening', 'kuasa transaksi perbankan'],
    ['kuasa perbankan', 'kuasa pengelolaan rekening', 'kuasa pendebetan rekening'],
    ['rekening', 'bank', 'perbankan'],
    [],
    ['pencabutan']
  ),
  d(
    'LEGAL_PENCABUTAN_KUASA',
    'LEGAL',
    'Pencabutan Kuasa',
    ['pencabutan kuasa', 'akta pencabutan kuasa', 'pencabutan surat kuasa'],
    ['pencabutan kuasa', 'pencabutan surat kuasa'],
    ['kuasa'],
    [],
    ['pencabutan wasiat']
  ),
  d(
    'LEGAL_PERNYATAAN',
    'LEGAL',
    'Pernyataan',
    ['pernyataan bersama', 'pernyataan pengembang', 'pernyataan kesanggupan', 'pernyataan pembatalan', 'pernyataan pelepasan', 'pernyataan persetujuan'],
    ['pernyataan pengembang', 'pernyataan kesanggupan', 'pernyataan pembatalan', 'pernyataan pelepasan', 'pernyataan persetujuan'],
    [],
    [],
    ['kepemilikan', 'tanggung jawab', 'ahli waris', 'penolakan warisan', 'keputusan rapat', 'keputusan rups', 'pengakuan utang', 'pembebasan utang']
  ),
  d(
    'LEGAL_PERNYATAAN_KEPEMILIKAN',
    'LEGAL',
    'Pernyataan Kepemilikan',
    ['pernyataan kepemilikan', 'akta pernyataan kepemilikan', 'pernyataan hak milik'],
    ['pernyataan kepemilikan', 'pernyataan hak milik'],
    ['kepemilikan', 'aset', 'saham'],
    [],
    []
  ),
  d(
    'LEGAL_PERNYATAAN_TANGGUNG_JAWAB',
    'LEGAL',
    'Pernyataan Tanggung Jawab',
    ['pernyataan tanggung jawab', 'pernyataan pertanggungjawaban', 'pernyataan jaminan dan tanggung jawab'],
    ['pernyataan tanggung jawab', 'pernyataan pertanggungjawaban'],
    ['tanggung jawab', 'mutlak'],
    ['sptjm'],
    []
  ),
  d(
    'LEGAL_PERNYATAAN_AHLI_WARIS',
    'LEGAL',
    'Pernyataan Ahli Waris',
    ['pernyataan ahli waris', 'akta pernyataan ahli waris', 'keterangan hak mewaris'],
    ['pernyataan ahli waris', 'keterangan hak mewaris'],
    ['ahli waris', 'waris'],
    [],
    ['penolakan warisan', 'kesepakatan ahli waris', 'pembagian harta warisan']
  ),
  d(
    'LEGAL_PENGAKUAN_ANAK',
    'LEGAL',
    'Pengakuan Anak',
    ['pengakuan anak', 'akta pengakuan anak', 'pernyataan pengakuan anak'],
    ['pengakuan anak'],
    ['anak', 'luar kawin'],
    [],
    []
  ),
  d(
    'LEGAL_PENGAKUAN_HAK',
    'LEGAL',
    'Pengakuan Hak',
    ['pengakuan hak', 'akta pengakuan hak', 'pernyataan pengakuan hak'],
    ['pengakuan hak'],
    ['hak'],
    [],
    ['pengakuan utang', 'pengakuan anak'],
    false // Menunggu verifikasi batas kewenangan pertanahan
  ),
  d(
    'LEGAL_PERSETUJUAN',
    'LEGAL',
    'Persetujuan',
    ['persetujuan suami istri', 'persetujuan komisaris', 'persetujuan pemegang saham'],
    ['persetujuan suami istri', 'persetujuan komisaris'],
    ['persetujuan', 'suami', 'istri', 'komisaris', 'penjaminan'],
    [],
    ['ahli waris', 'pernyataan keputusan', 'pkr']
  ),
  d(
    'LEGAL_KUASA_PERSETUJUAN',
    'LEGAL',
    'Kuasa dan Persetujuan',
    ['surat kuasa dan persetujuan', 'kuasa dan persetujuan', 'persetujuan dan kuasa', 'surat persetujuan dan kuasa'],
    ['surat kuasa dan persetujuan', 'kuasa dan persetujuan', 'persetujuan dan kuasa'],
    ['kuasa', 'persetujuan', 'debitur', 'bank', 'suami', 'istri'],
    [],
    ['pencabutan']
  ),

  // =========================================================================
  // G. RELAAS — RELAAS, BERITA ACARA DAN AKTA KHUSUS (9 ENTRI)
  // =========================================================================
  d(
    'RELAAS_BA_RAPAT_ANGGOTA',
    'RELAAS',
    'Berita Acara Rapat Anggota',
    ['berita acara rapat anggota', 'risalah rapat anggota', 'berita acara rapat umum anggota'],
    ['berita acara rapat anggota', 'risalah rapat anggota'],
    ['tahunan', 'luar biasa', 'anggota'],
    ['ba rat'],
    ['rups', 'koperasi', 'perkumpulan']
  ),
  d(
    'RELAAS_BA_RAPAT_PERKUMPULAN',
    'RELAAS',
    'Berita Acara Rapat Perkumpulan',
    ['berita acara rapat perkumpulan', 'risalah rapat perkumpulan', 'berita acara rapat umum perkumpulan'],
    ['berita acara rapat perkumpulan', 'risalah rapat perkumpulan'],
    ['perkumpulan', 'organisasi'],
    [],
    ['rups', 'koperasi']
  ),
  d(
    'RELAAS_BA_RAPAT_KOPERASI',
    'RELAAS',
    'Berita Acara Rapat Koperasi',
    ['berita acara rapat koperasi', 'berita acara rapat anggota koperasi', 'risalah rapat anggota tahunan koperasi'],
    ['berita acara rapat koperasi', 'berita acara rapat anggota koperasi', 'rat koperasi'],
    ['koperasi', 'tahunan', 'luar biasa'],
    ['ba rat koperasi'],
    ['rups', 'perkumpulan']
  ),
  d(
    'RELAAS_BA_RAPAT_YAYASAN',
    'RELAAS',
    'Berita Acara Rapat Yayasan',
    ['berita acara rapat pembina yayasan', 'berita acara rapat yayasan', 'risalah rapat pembina yayasan'],
    ['berita acara rapat pembina yayasan', 'berita acara rapat yayasan', 'risalah rapat pembina', 'risalah rapat yayasan'],
    ['pembina', 'pengurus', 'pengawas', 'yayasan'],
    [],
    ['pernyataan keputusan']
  ),
  d(
    'RELAAS_BA_PENCATATAN_BUDEL',
    'RELAAS',
    'Berita Acara Pencatatan Budel',
    ['berita acara pencatatan budel', 'pencatatan budel', 'inventarisasi harta peninggalan', 'berita acara inventarisasi budel'],
    ['pencatatan budel', 'inventarisasi budel', 'inventarisasi harta peninggalan'],
    ['budel', 'harta peninggalan'],
    [],
    []
  ),
  d(
    'RELAAS_BA_PENAWARAN_PEMBAYARAN',
    'RELAAS',
    'Berita Acara Penawaran Pembayaran',
    ['berita acara penawaran pembayaran', 'penawaran pembayaran tunai', 'berita acara konsinyasi pembayaran'],
    ['penawaran pembayaran', 'penawaran pembayaran tunai'],
    ['tunai', 'konsinyasi'],
    [],
    []
  ),
  d(
    'RELAAS_BA_PEMBETULAN_MINUTA',
    'RELAAS',
    'Berita Acara Pembetulan Minuta',
    ['berita acara pembetulan minuta', 'pembetulan minuta akta', 'berita acara pembetulan kesalahan tulis'],
    ['pembetulan minuta', 'pembetulan kesalahan tulis'],
    ['minuta', 'kesalahan ketik', 'renvoi'],
    [],
    []
  ),
  d(
    'RELAAS_BA_PENGUNDIAN',
    'RELAAS',
    'Berita Acara Pengundian',
    ['berita acara pengundian', 'berita acara penarikan undian', 'berita acara undian berhadiah'],
    ['berita acara pengundian', 'penarikan undian', 'undian berhadiah'],
    ['undian', 'hadiah', 'nomor'],
    [],
    []
  ),
  d(
    'RELAAS_BA_PEMERIKSAAN_FAKTA',
    'RELAAS',
    'Berita Acara Pemeriksaan atau Pencatatan Fakta',
    ['berita acara pemeriksaan fakta', 'berita acara pencatatan fakta', 'berita acara pemeriksaan', 'berita acara peninjauan lapangan'],
    ['pemeriksaan fakta', 'pencatatan fakta', 'peninjauan lapangan'],
    ['fakta', 'kondisi fisik', 'lapangan'],
    [],
    ['pengosongan']
  ),
  d(
    'RELAAS_BA_PENGOSONGAN',
    'RELAAS',
    'Berita Acara Pengosongan',
    ['berita acara pengosongan', 'berita acara pengosongan bangunan', 'berita acara pengosongan tanah'],
    ['berita acara pengosongan'],
    ['bangunan', 'tanah', 'rumah'],
    [],
    ['perjanjian pengosongan'],
    false // Menunggu verifikasi batas kewenangan eksekusi pengosongan
  ),
];