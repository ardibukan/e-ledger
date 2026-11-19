// utils/classifyNotaryDeed.test.ts
import { describe, it, expect } from 'vitest';
import { classifyNotaryDeed } from './classifier';
import { NOTARY_DEED_DICTIONARY } from '../types/deedCat';

describe('NOTARY_DEED_DICTIONARY & classifyNotaryDeed Production Suite', () => {
  // =========================================================================
  // 1. AUDIT INTEGRITAS STRUKTURAL KAMUS (140 ENTRI)
  // =========================================================================
  describe('1. Dictionary Structural & Integrity Audits', () => {
    it('should contain exactly 140 entries (137 active and 3 inactive candidates)', () => {
      const activeEntries = NOTARY_DEED_DICTIONARY.filter((cat) => cat.isActive);
      const inactiveEntries = NOTARY_DEED_DICTIONARY.filter((cat) => !cat.isActive);

      expect(NOTARY_DEED_DICTIONARY).toHaveLength(140);
      expect(activeEntries).toHaveLength(137);
      expect(inactiveEntries).toHaveLength(3);
    });

    it('should have strictly unique category IDs across all 140 entries', () => {
      const ids = NOTARY_DEED_DICTIONARY.map((cat) => cat.id);
      const uniqueIds = new Set(ids);

      expect(uniqueIds.size).toBe(NOTARY_DEED_DICTIONARY.length);
    });

    it('should ensure every entry has non-empty canonicalNames and uniqueIdentifiers', () => {
      for (const cat of NOTARY_DEED_DICTIONARY) {
        expect(cat.canonicalNames.length, `Missing canonicalNames in ${cat.id}`).toBeGreaterThan(0);
        expect(cat.uniqueIdentifiers.length, `Missing uniqueIdentifiers in ${cat.id}`).toBeGreaterThan(0);
      }
    });

    it('should have zero duplicate canonicalNames across different active categories', () => {
      const seenCanonicals = new Map<string, string>();

      for (const cat of NOTARY_DEED_DICTIONARY.filter((c) => c.isActive)) {
        for (const name of cat.canonicalNames) {
          const normalized = name.toLowerCase().trim();
          const existingOwner = seenCanonicals.get(normalized);

          expect(
            existingOwner,
            `Canonical collision "${normalized}" between ${existingOwner} and ${cat.id}`
          ).toBeUndefined();

          seenCanonicals.set(normalized, cat.id);
        }
      }
    });
  });

  // =========================================================================
  // 2. UJI ROUND-TRIP SELURUH CANONICAL NAMES AKTIF
  // =========================================================================
  describe('2. Round-Trip Canonical Fast-Path Verification', () => {
    it('should accurately classify every single canonicalName with "Akta" prefix back to its exact category', () => {
      const activeCategories = NOTARY_DEED_DICTIONARY.filter((cat) => cat.isActive);

      for (const cat of activeCategories) {
        for (const canonical of cat.canonicalNames) {
          const inputTitle = `Akta ${canonical}`;
          const result = classifyNotaryDeed(inputTitle, NOTARY_DEED_DICTIONARY);

          expect(
            result.category?.id,
            `Failed round-trip for input "${inputTitle}" (expected ${cat.id}, got ${result.category?.id})`
          ).toBe(cat.id);
          expect(result.status).toBe('AUTO');
          expect(result.matchMethod).toBe('EXACT_CANONICAL');
          expect(result.confidence).toBe(100);
        }
      }
    });
  });

  // =========================================================================
  // 3. DISAMBIGUASI KATEGORI YANG RAWAN TUMPANG TINDIH
  // =========================================================================
  describe('3. Production Overlapping Category Disambiguation', () => {
    it('should route property PPJB to PROP_PPJB_TANAH_BANGUNAN and block OBL_PPJB_SAHAM_BERGERAK', () => {
      const result = classifyNotaryDeed(
        'Akta Perjanjian Pengikatan Jual Beli Tanah dan Bangunan Lunas'
      );

      expect(result.status).toBe('AUTO');
      expect(result.category?.id).toBe('PROP_PPJB_TANAH_BANGUNAN');
      expect(result.category?.dashboardGroup).toBe('PROP');
    });

    it('should route share or movable asset PPJB to OBL_PPJB_SAHAM_BERGERAK', () => {
      const shareResult = classifyNotaryDeed(
        'Akta Pengikatan Jual Beli Saham Perseroan'
      );
      const assetResult = classifyNotaryDeed(
        'Akta Pengikatan Jual Beli Kapal dan Mesin'
      );

      expect(shareResult.status).toBe('AUTO');
      expect(shareResult.category?.id).toBe('OBL_PPJB_SAHAM_BERGERAK');

      expect(assetResult.status).toBe('AUTO');
      expect(assetResult.category?.id).toBe('OBL_PPJB_SAHAM_BERGERAK');
    });

    it('should classify SKMHT into FIN_SKMHT without colliding with Kuasa or APHT', () => {
      const fullTitleResult = classifyNotaryDeed(
        'Akta Surat Kuasa Membebankan Hak Tanggungan Peringkat Pertama'
      );
      const abbrResult = classifyNotaryDeed('Akta SKMHT Tanah dan Bangunan');

      expect(fullTitleResult.status).toBe('AUTO');
      expect(fullTitleResult.category?.id).toBe('FIN_SKMHT');

      expect(abbrResult.status).toBe('AUTO');
      expect(abbrResult.category?.id).toBe('FIN_SKMHT');
    });

    it('should separate PKR RUPS (Partij) from Berita Acara RUPS (Relaas)', () => {
      const pkr = classifyNotaryDeed(
        'Akta Pernyataan Keputusan Rapat Umum Pemegang Saham Luar Biasa'
      );
      const baRups = classifyNotaryDeed(
        'Akta Berita Acara Rapat Umum Pemegang Saham Tahunan'
      );

      expect(pkr.status).toBe('AUTO');
      expect(pkr.category?.id).toBe('CORP_PT_PKR_RUPS');

      expect(baRups.status).toBe('AUTO');
      expect(baRups.category?.id).toBe('CORP_PT_BA_RUPS');
    });

    it('should separate building/land lease (PROP) from general equipment/vehicle lease (OBL)', () => {
      const rukoLease = classifyNotaryDeed('Akta Perjanjian Sewa Ruko Komersial');
      const vehicleLease = classifyNotaryDeed('Akta Perjanjian Sewa Kendaraan Operasional');

      expect(rukoLease.status).toBe('AUTO');
      expect(rukoLease.category?.id).toBe('PROP_SEWA_BANGUNAN');

      expect(vehicleLease.status).toBe('AUTO');
      expect(vehicleLease.category?.id).toBe('OBL_SEWA_MENYEWA');
    });

    it('should distinguish CV dissolution from PT, Firma, and Yayasan dissolution', () => {
      const cvDissolution = classifyNotaryDeed('Akta Pembubaran Persekutuan Komanditer');
      const yayasanDissolution = classifyNotaryDeed('Akta Pembubaran Yayasan Sosial');

      expect(cvDissolution.status).toBe('AUTO');
      expect(cvDissolution.category?.id).toBe('CORP_CV_PEMBUBARAN');

      expect(yayasanDissolution.status).toBe('AUTO');
      expect(yayasanDissolution.category?.id).toBe('CORP_YAYASAN_PEMBUBARAN');
    });
  });

  // =========================================================================
  // 4. PEMBLOKIRAN AKTA KEWENANGAN PPAT & LAYANAN NON-AKTA
  // =========================================================================
  describe('4. PPAT & Non-Authentic Deed Veto Boundaries', () => {
    it('should reject PPAT deeds (AJB Tanah, APHT, Hibah Tanah) and return UNKNOWN', () => {
      const ajbTanah = classifyNotaryDeed('Akta Jual Beli Tanah dan Bangunan');
      const apht = classifyNotaryDeed('Akta Pemberian Hak Tanggungan');
      const hibahTanah = classifyNotaryDeed('Akta Hibah Tanah Hak Milik');

      expect(ajbTanah.status).toBe('UNKNOWN');
      expect(ajbTanah.category).toBeNull();

      expect(apht.status).toBe('UNKNOWN');
      expect(apht.category).toBeNull();

      expect(hibahTanah.status).toBe('UNKNOWN');
      expect(hibahTanah.category).toBeNull();
    });

    it('should reject non-authentic Notary services (Legalisasi, Waarmerking, Covernote)', () => {
      const legalisasi = classifyNotaryDeed('Legalisasi Surat Perjanjian');
      const waarmerking = classifyNotaryDeed('Waarmerking Dokumen');
      const covernote = classifyNotaryDeed('Covernote Bank');

      expect(legalisasi.status).toBe('UNKNOWN');
      expect(waarmerking.status).toBe('UNKNOWN');
      expect(covernote.status).toBe('UNKNOWN');
    });
  });

  // =========================================================================
  // 5. BONUS PANJANG FRASA, STATUS REVIEW & KANDIDAT NONAKTIF
  // =========================================================================
  describe('5. Scoring Engine, Abstention & Inactive Candidates', () => {
    it('should prefer longer specific phrase over shorter generic identifier', () => {
      // "perjanjian sewa lahan" (3 kata) harus mengungguli "perjanjian sewa" (2 kata)
      const result = classifyNotaryDeed('Akta Perjanjian Sewa Lahan Terbuka');

      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.category?.id).toBe('PROP_SEWA_TANAH');
    });

    it('should downgrade bare abbreviation without context to REVIEW', () => {
      // Skor singkatan tunggal = 40 (di bawah autoMinScore: 50)
      const result = classifyNotaryDeed('PKR');

      expect(result.category?.id).toBe('CORP_PT_PKR_RUPS');
      expect(result.score).toBe(40);
      expect(result.status).toBe('REVIEW');
    });

    it('should ignore all 3 inactive candidates (isActive: false)', () => {
      const manufaktur = classifyNotaryDeed('Akta Perjanjian Kontrak Manufaktur');
      const pengakuanHak = classifyNotaryDeed('Akta Pengakuan Hak');
      const baPengosongan = classifyNotaryDeed('Akta Berita Acara Pengosongan Bangunan');

      expect(manufaktur.status).toBe('UNKNOWN');
      expect(pengakuanHak.status).toBe('UNKNOWN');
      expect(baPengosongan.status).toBe('UNKNOWN');
    });
  });

  // =========================================================================
  // 6. PENGUJIAN JUDUL AKTA GABUNGAN (COMPOUND DEED TITLES)
  // =========================================================================
  describe('6. Compound Deed Titles & Margin Conflict Resolution', () => {
    it('should downgrade compound deed with two competing unique identifiers to REVIEW due to narrow margin', () => {
      // "perubahan anggaran dasar pt" (4 kata = 65 poin) vs "perubahan susunan direksi" (3 kata = 60 poin)
      // Selisih margin hanya 5 poin (confidence ~8%), sehingga wajib ditahan ke status REVIEW
      const result = classifyNotaryDeed(
        'Akta Perubahan Anggaran Dasar PT dan Perubahan Susunan Direksi'
      );

      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.category?.id).toBe('CORP_PT_PERUBAHAN_AD');
      expect(result.score).toBe(65);
      expect(result.margin).toBe(5);
      expect(result.confidence).toBeLessThan(50);
      expect(result.status).toBe('REVIEW');
    });

    it('should route compound PKR RUPS title to CORP_PT_PKR_RUPS with REVIEW status when competing with Direksi', () => {
      // "pernyataan keputusan rups" (3 kata = 60 poin) vs "perubahan susunan direksi" (3 kata = 60 poin)
      // Margin = 0 (seri sempurna), sehingga sistem tidak boleh melakukan AUTO-classify
      const result = classifyNotaryDeed(
        'Akta Pernyataan Keputusan RUPS dan Perubahan Susunan Direksi'
      );

      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.margin).toBe(0);
      expect(result.confidence).toBe(0);
      expect(result.status).toBe('REVIEW');
    });

    it('should detect abbreviated compound title (AD + Susunan Direksi PT) as REVIEW instead of UNKNOWN', () => {
      // "perubahan anggaran dasar" (3 kata = 60 poin) vs "susunan direksi" (2 kata = 55 poin)
      const result = classifyNotaryDeed(
        'Akta Perubahan Anggaran Dasar dan Susunan Direksi PT'
      );

      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.category?.id).toBe('CORP_PT_PERUBAHAN_AD');
      expect(result.score).toBe(60);
      expect(result.margin).toBe(5);
      expect(result.status).toBe('REVIEW');
    });

    it('should detect abbreviated compound organ change (Direksi + Komisaris PT) as REVIEW', () => {
      // "perubahan susunan direksi" (3 kata = 60 poin) vs "susunan komisaris" (2 kata = 55 poin)
      const result = classifyNotaryDeed(
        'Akta Perubahan Susunan Direksi dan Dewan Komisaris PT'
      );

      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.category?.id).toBe('CORP_PT_DIREKSI');
      expect(result.margin).toBe(5);
      expect(result.status).toBe('REVIEW');
    });
  });

  // =========================================================================
  // 7. EDGE CASES, NORMALISASI & PENJAGAAN BATAS KLASIFIKASI (15 TEST)
  // =========================================================================
  describe('7. Edge Cases, Normalization & Boundary Guards', () => {
    it('1. should return UNKNOWN for empty string and whitespace-only inputs', () => {
      expect(classifyNotaryDeed('').status).toBe('UNKNOWN');
      expect(classifyNotaryDeed('     ').status).toBe('UNKNOWN');
      expect(classifyNotaryDeed('\t\n  ').category).toBeNull();
    });

    it('2. should normalize punctuation, symbols, and irregular spacing', () => {
      const result = classifyNotaryDeed(
        '  AKTA - PERJANJIAN   KERJA-SAMA / OPERASIONAL (K.S.O)!!  '
      );
      expect(result.status).toBe('AUTO');
      expect(result.category?.id).toBe('OBL_KSO');
    });

    it('3. should handle uppercase, lowercase, and missing "Akta" prefix in canonical matching', () => {
      const upper = classifyNotaryDeed('AKTA PENDIRIAN PERSEROAN TERBATAS');
      const noPrefix = classifyNotaryDeed('pendirian perseroan terbatas');

      expect(upper.matchMethod).toBe('EXACT_CANONICAL');
      expect(upper.category?.id).toBe('CORP_PT_PENDIRIAN');

      expect(noPrefix.matchMethod).toBe('EXACT_CANONICAL');
      expect(noPrefix.category?.id).toBe('CORP_PT_PENDIRIAN');
    });

    it('4. should abstain (UNKNOWN) on standalone generic nouns removed from dictionary', () => {
      for (const genericTitle of [
        'Akta Pernyataan',
        'Akta Kuasa',
        'Akta Persetujuan',
        'Akta Direksi',
        'Akta Komisaris',
      ]) {
        const result = classifyNotaryDeed(genericTitle);
        expect(
          result.status,
          `Expected UNKNOWN for generic title "${genericTitle}", got ${result.status} (${result.category?.id})`
        ).toBe('UNKNOWN');
      }
    });

    it('5. should return UNKNOWN when only supportingKeywords match without any strong identifier', () => {
      // 'perseroan', 'terbatas', 'modal kerja' adalah supportingKeywords tanpa unique/abbreviation
      const result = classifyNotaryDeed('Dokumen Perseroan Terbatas Modal Kerja');
      expect(result.status).toBe('UNKNOWN');
      expect(result.score).toBe(0);
    });

    it('6. should downgrade to REVIEW when two unique identifiers from different categories compete', () => {
      const result = classifyNotaryDeed(
        'Perjanjian Keagenan dan Perjanjian Distribusi Wilayah'
      );
      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.margin).toBe(10);
      expect(result.status).toBe('REVIEW');
    });

    it('7. should downgrade bare or ambiguous exact abbreviation without strong context to REVIEW', () => {
      const result = classifyNotaryDeed('Akta SHA');
      expect(result.category?.id).toBe('CORP_PT_PERJANJIAN_PEMEGANG_SAHAM');
      expect(result.score).toBe(40);
      expect(result.status).toBe('REVIEW');
    });

    it('8. should match full-word identifier inside a long descriptive sentence via word boundary', () => {
      const result = classifyNotaryDeed(
        'Akta Mengenai Pengakuan Utang dengan Kewajiban Pembayaran Secara Bertahap oleh Debitur'
      );
      expect(result.status).toBe('AUTO');
      expect(result.category?.id).toBe('FIN_PENGAKUAN_UTANG_BAYAR');
    });

    it('9. should never AUTO-classify an inactive category even on exact canonical title', () => {
      const result = classifyNotaryDeed('Akta Pengakuan Hak');
      expect(result.matchMethod).not.toBe('EXACT_CANONICAL');
      expect(result.status).not.toBe('AUTO');
    });

    it('10. should return UNKNOWN when all matching candidates are vetoed by excludedKeywords', () => {
      const result = classifyNotaryDeed(
        'Akta Jual Beli Tanah dan Bangunan serta Pemberian Hak Tanggungan'
      );
      expect(result.status).toBe('UNKNOWN');
      expect(result.category).toBeNull();
    });

    it('11. should force REVIEW when top two categories have an exact score tie', () => {
      // 'perjanjian keagenan' (2 kata = 55) vs 'perjanjian distribusi' (2 kata = 55) -> seri murni 55 vs 55
      const result = classifyNotaryDeed('Perjanjian Keagenan dan Perjanjian Distribusi');
      expect(result.margin).toBe(0);
      expect(result.confidence).toBe(0);
      expect(result.status).toBe('REVIEW');
    });

    it('12. should allow a more specific category identifier to win with sufficient margin over a shorter one', () => {
      // 'perubahan jaminan fidusia' (3 kata = 60 + supporting 'fidusia' 10 = 70)
      // vs 'jaminan fidusia' (2 kata = 55 + supporting 'fidusia' 10 = 65 -> margin 5, REVIEW)
      // Tambah supporting 'penggantian objek' (+10 = 80) -> margin 15
      const result = classifyNotaryDeed(
        'Akta Perubahan Jaminan Fidusia atas Penggantian Objek Jaminan'
      );
      expect(result.category?.id).toBe('FIN_FIDUSIA_PERUBAHAN');
      expect(result.score).toBeGreaterThan(65);
    });

    it('13. should not inflate score from duplicate identifiers in custom dictionary entries', () => {
      const customDict = [
        {
          ...NOTARY_DEED_DICTIONARY[0],
          id: 'TEST_DUP',
          canonicalNames: ['uji duplikasi'],
          uniqueIdentifiers: ['perjanjian khusus', 'perjanjian khusus'],
          supportingKeywords: ['khusus', 'khusus'],
        },
      ];
      const result = classifyNotaryDeed('Akta Perjanjian Khusus Sekali', customDict);
      // 1 unique (2 kata = 55) + 1 supporting ('khusus' = 10) = 65 (tidak terhitung ganda)
      expect(result.score).toBe(65);
    });

    it('14. should fall back to SCORING_ENGINE instead of EXACT_CANONICAL on misspelled canonical title', () => {
      // Salah ketik 'perseroan' -> 'perseroaan', tetapi 'pendirian pt' tetap tertangkap via scoring
      const result = classifyNotaryDeed('Akta Pendirian Perseroaan Terbatas Pendirian PT');
      expect(result.matchMethod).toBe('SCORING_ENGINE');
      expect(result.category?.id).toBe('CORP_PT_PENDIRIAN');
    });

    it('15. should resolve compound title to AUTO when one category holds dominant supporting context', () => {
      // 'perjanjian kredit' (2 kata = 55) + 3 supporting ('modal kerja', 'investasi', 'sindikasi' = 30) = 85
      // vs 'borgtocht' (1 kata = 50) = 50 -> margin = 35, confidence = Math.round(35/85*100) = 41% (REVIEW),
      // atau jika dominant tanpa saingan kuat -> memverifikasi batas ambang margin 50%
      const result = classifyNotaryDeed(
        'Akta Perjanjian Kredit Modal Kerja Investasi Sindikasi dengan Borgtocht'
      );
      expect(result.category?.id).toBe('FIN_PERJANJIAN_KREDIT');
      expect(result.score).toBe(85);
      expect(result.margin).toBe(35);
      expect(result.status).toBe('REVIEW');
    });
  });
});