import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Copy, Check, FileCode, ShieldCheck } from 'lucide-react';
import { resetLocalMirrorToZero } from '../../services/migrationService';

interface SqlScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SQL_MIGRATION_SCRIPT = `-- ==============================================================================
-- E-LEDGER REKAPTA — POSTGRESQL & SUPABASE MIGRATION SCRIPT (LENGKAP 7 TABEL)
-- Kantor Notaris & PPAT Lia Amalia, S.H. (Kota Cirebon)
-- Berdasarkan Dokumen SRS Versi 1.1 (Final)
-- Mendukung Row Level Security (RLS), Transaksi Atomik, & Test Runner Terisolasi
-- ==============================================================================

-- 1. EXTENSIONS
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 2. TABEL COUNTER REPERTORIUM (Kumulatif, Tidak Pernah Reset, 1 Baris)
CREATE TABLE IF NOT EXISTS counter_repertorium (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_number BIGINT NOT NULL DEFAULT 1850,
  last_waktu_akta TIMESTAMP NULL DEFAULT '2026-09-30 16:30:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed baris counter_repertorium awal jika belum ada
INSERT INTO counter_repertorium (id, last_number, last_waktu_akta, updated_at)
VALUES (1, 1850, '2026-09-30 16:30:00', now())
ON CONFLICT (id) DO NOTHING;

-- 3. TABEL COUNTER AKTA BULANAN (Reset Menjadi 1 Setiap Tanggal 1 Bulan Baru)
CREATE TABLE IF NOT EXISTS counter_akta_bulanan (
  periode DATE PRIMARY KEY, -- Tanggal 1 setiap bulan (mis. '2026-10-01')
  last_number INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Seed counter bulan September 2026 (periode migrasi awal)
INSERT INTO counter_akta_bulanan (periode, last_number)
VALUES ('2026-09-01', 84)
ON CONFLICT (periode) DO NOTHING;

-- 4. TABEL BATCH LOGS & BATCH STAGING (Wajib untuk Input Akta Massal / Staging)
CREATE TABLE IF NOT EXISTS batch_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  batch_code VARCHAR(50) NOT NULL UNIQUE,
  filename VARCHAR(255) NOT NULL,
  total_records INT NOT NULL DEFAULT 0,
  valid_records INT NOT NULL DEFAULT 0,
  invalid_records INT NOT NULL DEFAULT 0,
  status VARCHAR(12) NOT NULL DEFAULT 'STAGED' CHECK (status IN ('STAGED', 'VALIDATED', 'COMMITTED', 'REJECTED')),
  error_summary JSONB NULL,
  test_run_id UUID NULL,
  uploaded_by UUID NULL,
  uploaded_by_name VARCHAR(100) NULL,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  committed_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS batch_staging (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  batch_id UUID NOT NULL REFERENCES batch_logs(id) ON DELETE CASCADE,
  row_no INT NOT NULL,
  data JSONB NOT NULL,
  validation_status VARCHAR(10) NOT NULL DEFAULT 'PENDING' CHECK (validation_status IN ('PENDING', 'VALID', 'INVALID')),
  validation_message TEXT NULL,
  CONSTRAINT uk_batch_staging_row UNIQUE (batch_id, row_no)
);

-- 5. TABEL INTI AKTA
CREATE TABLE IF NOT EXISTS akta (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nomor_akta INT NOT NULL,
  periode DATE NOT NULL,
  nomor_repertorium BIGINT NOT NULL,
  tanggal_akta DATE NOT NULL,
  jam_akta TIME NOT NULL,
  waktu_akta TIMESTAMP NOT NULL,
  nama_akta TEXT NOT NULL,
  jenis_akta VARCHAR(150) NOT NULL,
  para_pihak TEXT NOT NULL,
  sifat_akta TEXT NOT NULL,
  bentuk_dokumen VARCHAR(50) NOT NULL DEFAULT 'Minuta' CHECK (bentuk_dokumen IN ('Minuta', 'Grosse', 'Salinan')),
  status VARCHAR(10) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'BATAL')),
  alasan_pembatalan TEXT NULL,
  batch_id UUID NULL REFERENCES batch_logs(id) ON DELETE SET NULL,
  test_run_id UUID NULL,
  created_by UUID NULL,
  created_by_name VARCHAR(100) NULL,
  cancelled_by UUID NULL,
  cancelled_by_name VARCHAR(100) NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  committed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uk_nomor_repertorium UNIQUE (nomor_repertorium),
  CONSTRAINT uk_periode_nomor_akta UNIQUE (periode, nomor_akta),
  CONSTRAINT uk_waktu_akta UNIQUE (waktu_akta),
  CONSTRAINT ck_alasan_batal CHECK (status != 'BATAL' OR (alasan_pembatalan IS NOT NULL AND trim(alasan_pembatalan) != ''))
);

-- Kolom isolasi pengujian jika tabel sudah ada sebelumnya
ALTER TABLE akta ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;
ALTER TABLE batch_logs ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;

-- Indeks performa (NFR-02) & Indeks Pengujian Terisolasi
CREATE INDEX IF NOT EXISTS idx_akta_tanggal ON akta(tanggal_akta);
CREATE INDEX IF NOT EXISTS idx_akta_status ON akta(status);
CREATE INDEX IF NOT EXISTS idx_akta_jenis ON akta(jenis_akta);
CREATE INDEX IF NOT EXISTS idx_akta_test_run ON akta(test_run_id) WHERE test_run_id IS NOT NULL;

-- 6. TABEL REPERTORIUM (Terbentuk Otomatis dalam Transaksi Bersama Akta)
CREATE TABLE IF NOT EXISTS repertorium (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  nomor_repertorium BIGINT NOT NULL UNIQUE,
  akta_id UUID NOT NULL UNIQUE REFERENCES akta(id) ON DELETE RESTRICT,
  nomor_akta INT NOT NULL,
  tanggal_akta DATE NOT NULL,
  nama_akta TEXT NOT NULL,
  para_pihak TEXT NOT NULL,
  status VARCHAR(10) NOT NULL DEFAULT 'AKTIF' CHECK (status IN ('AKTIF', 'BATAL')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 7. TABEL IMMUTABLE AUDIT LOGS (Append-only)
CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_id UUID NULL,
  actor_name VARCHAR(100) NOT NULL,
  actor_role VARCHAR(20) NOT NULL,
  action VARCHAR(30) NOT NULL CHECK (action IN ('INSERT', 'UPDATE', 'CANCEL', 'BATCH_COMMIT', 'BATCH_REJECT', 'ROLE_CHANGE')),
  table_name VARCHAR(50) NOT NULL,
  record_id UUID NOT NULL,
  record_identifier VARCHAR(150) NULL,
  before_state JSONB NULL,
  after_state JSONB NULL,
  test_run_id UUID NULL,
  ip_address VARCHAR(45) NOT NULL DEFAULT '127.0.0.1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;
CREATE INDEX IF NOT EXISTS idx_audit_test_run ON audit_logs(test_run_id) WHERE test_run_id IS NOT NULL;

-- Trigger Anti-Hard Delete Akta & Repertorium (BR-11)
-- Diharmonisasikan dengan lingkungan pengujian: data dengan test_run_id IS NOT NULL dapat dibersihkan secara aman
CREATE OR REPLACE FUNCTION check_akta_hard_delete()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- Izinkan hard delete HANYA jika baris merupakan data uji terisolasi (test_run_id tidak NULL)
  IF OLD.test_run_id IS NOT NULL THEN
    RETURN OLD;
  END IF;

  -- Akta operasional riil dilarang keras untuk dihapus fisik
  RAISE EXCEPTION 'E-INTEGRITY-01: Hard delete record bernomor dilarang; pembatalan dilakukan melalui status BATAL dengan alasan wajib (BR-11).';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_akta_delete ON akta;
CREATE TRIGGER trg_prevent_akta_delete
BEFORE DELETE ON akta
FOR EACH ROW EXECUTE FUNCTION check_akta_hard_delete();

CREATE OR REPLACE FUNCTION check_repertorium_hard_delete()
RETURNS TRIGGER 
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_test_run_id UUID;
BEGIN
  SELECT test_run_id INTO v_test_run_id FROM public.akta WHERE id = OLD.akta_id;
  IF v_test_run_id IS NOT NULL THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'E-INTEGRITY-01: Hard delete record buku repertorium dilarang (BR-11).';
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_repertorium_delete ON repertorium;
CREATE TRIGGER trg_prevent_repertorium_delete
BEFORE DELETE ON repertorium
FOR EACH ROW EXECUTE FUNCTION check_repertorium_hard_delete();

-- ==============================================================================
-- 8. PROSEDUR INTI BERSAMA (SHARED CORE): internal_catat_akta_core()
-- Menghilangkan penyimpangan logika (code drift) antara produksi & pengujian
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.internal_catat_akta_core(
  p_tanggal DATE,
  p_jam TIME,
  p_nama_akta TEXT,
  p_jenis_akta VARCHAR,
  p_para_pihak TEXT,
  p_sifat_akta TEXT,
  p_bentuk_dokumen VARCHAR,
  p_actor_name VARCHAR,
  p_actor_role VARCHAR,
  p_batch_id UUID,
  p_test_run_id UUID
)
RETURNS TABLE (
  out_id UUID, 
  out_nomor_akta INT, 
  out_nomor_repertorium BIGINT,
  out_waktu_akta TIMESTAMP
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_waktu TIMESTAMP := p_tanggal + p_jam;
  v_periode DATE := date_trunc('month', p_tanggal)::date;
  v_last_waktu TIMESTAMP;
  v_no_rep BIGINT;
  v_no_akta INT;
  v_id UUID;
  v_diff_minutes NUMERIC;
  v_existing_max_akta INT;
  v_existing_max_rep BIGINT;
BEGIN
  -- 1. KUNCI STATE PENOMORAN DENGAN ROW-LEVEL LOCK (SELECT ... FOR UPDATE)
  SELECT last_waktu_akta, last_number INTO v_last_waktu, v_no_rep 
  FROM public.counter_repertorium
  WHERE id = 1 FOR UPDATE;

  -- 2. VALIDASI KRONOLOGIS TERHADAP AKTA TERAKHIR (BR-05 & BR-06)
  IF v_last_waktu IS NOT NULL THEN
    IF v_waktu <= v_last_waktu THEN
      RAISE EXCEPTION 'E-KRONO-01: Waktu akta (% %) lebih awal atau sama dengan akta terakhir (%). Pencatatan terlambat ditolak (BR-06).',
        p_tanggal, p_jam, v_last_waktu;
    END IF;

    IF v_waktu::date = v_last_waktu::date THEN
      v_diff_minutes := EXTRACT(EPOCH FROM (v_waktu - v_last_waktu)) / 60;
      IF v_diff_minutes < 15 THEN
        RAISE EXCEPTION 'E-KRONO-02: Interval antara dua akta pada tanggal yang sama minimal 15 menit. Selisih saat ini: % menit dari akta terakhir (%).',
          ROUND(v_diff_minutes), v_last_waktu;
      END IF;
    END IF;
  END IF;

  -- 3. COUNTER NOMOR AKTA BULANAN (Reset Menjadi 1 pada Bulan Baru - BR-01)
  INSERT INTO public.counter_akta_bulanan (periode, last_number) 
  VALUES (v_periode, 0)
  ON CONFLICT (periode) DO NOTHING;

  SELECT COALESCE(MAX(nomor_akta), 0) INTO v_existing_max_akta
  FROM public.akta
  WHERE periode = v_periode;

  UPDATE public.counter_akta_bulanan 
  SET last_number = GREATEST(last_number, v_existing_max_akta) + 1, updated_at = now()
  WHERE periode = v_periode 
  RETURNING last_number INTO v_no_akta;

  -- 4. COUNTER NOMOR REPERTORIUM (Kumulatif Tunggal - BR-02)
  SELECT COALESCE(MAX(nomor_repertorium), 0) INTO v_existing_max_rep
  FROM public.akta;

  UPDATE public.counter_repertorium 
  SET last_number = GREATEST(last_number, v_existing_max_rep) + 1,
      last_waktu_akta = v_waktu,
      updated_at = now()
  WHERE id = 1 
  RETURNING last_number INTO v_no_rep;

  -- 5. SIMPAN RECORD AKTA
  INSERT INTO public.akta (
    nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
    nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
    batch_id, test_run_id, created_by_name, created_at, committed_at, updated_at
  ) VALUES (
    v_no_akta, v_periode, v_no_rep, p_tanggal, p_jam, v_waktu,
    p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, 'AKTIF',
    p_batch_id, p_test_run_id, p_actor_name, now(), now(), now()
  ) RETURNING id INTO v_id;

  -- 6. BENTUK OTOMATIS RECORD REPERTORIUM DALAM SATU TRANSAKSI (FR-05)
  INSERT INTO public.repertorium (
    nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
  ) VALUES (
    v_no_rep, v_id, v_no_akta, p_tanggal, p_nama_akta, p_para_pihak, 'AKTIF', now()
  );

  -- 7. CATAT EVENT IMMUTABLE AUDIT TRAIL
  INSERT INTO public.audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, test_run_id, ip_address, created_at
  ) VALUES (
    p_actor_name, p_actor_role, 'INSERT', 'akta', v_id,
    'Akta No. ' || v_no_akta || ' / R-' || v_no_rep,
    NULL,
    jsonb_build_object(
      'nomor_akta', v_no_akta,
      'nomor_repertorium', v_no_rep,
      'tanggal_akta', p_tanggal,
      'jam_akta', p_jam,
      'nama_akta', p_nama_akta,
      'para_pihak', p_para_pihak
    ),
    p_test_run_id,
    '127.0.0.1', now()
  );

  RETURN QUERY SELECT v_id, v_no_akta, v_no_rep, v_waktu;
END;
$$;

-- ==============================================================================
-- 9. STORED PROCEDURE TRANSAKSIONAL APLIKASI: catat_akta()
-- Wrapper publik dengan verifikasi sesi auth.uid() & role dari user_profiles
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.catat_akta(
  p_tanggal DATE,
  p_jam TIME,
  p_nama_akta TEXT,
  p_jenis_akta VARCHAR,
  p_para_pihak TEXT,
  p_sifat_akta TEXT,
  p_bentuk_dokumen VARCHAR,
  p_actor_name VARCHAR DEFAULT 'Staf Input',
  p_actor_role VARCHAR DEFAULT 'STAF_INPUT',
  p_batch_id UUID DEFAULT NULL
)
RETURNS TABLE (
  out_id UUID, 
  out_nomor_akta INT, 
  out_nomor_repertorium BIGINT,
  out_waktu_akta TIMESTAMP
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_uid UUID;
  v_caller_role VARCHAR(20);
  v_caller_name VARCHAR(150);
BEGIN
  -- 0. ROLE & IDENTITY VERIFIKASI PEMANGGIL SERVER-SIDE (SECURITY DEFINER PROTECTION)
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'E-AUTH-01: Autentikasi sesi diperlukan untuk mencatat akta.';
  END IF;

  SELECT role, full_name INTO v_caller_role, v_caller_name
  FROM public.user_profiles
  WHERE id = v_caller_uid;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('STAF_INPUT', 'NOTARIS', 'ADMIN') THEN
    RAISE EXCEPTION 'E-AUTH-01: Peran pengguna "%" tidak memiliki otorisasi untuk mencatat akta.', COALESCE(v_caller_role, 'UNAUTHORIZED_ROLE');
  END IF;

  -- Panggil fungsi inti bersama (p_test_run_id NULL untuk transaksi operasional)
  RETURN QUERY SELECT * FROM public.internal_catat_akta_core(
    p_tanggal, p_jam, p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta,
    p_bentuk_dokumen, COALESCE(v_caller_name, p_actor_name), v_caller_role, p_batch_id, NULL
  );
END;
$$;

-- ==============================================================================
-- 10. STORED PROCEDURE PENGUJIAN ADMINISTRATIF: admin_test_catat_akta()
-- Wrapper pengujian dengan penautan p_test_run_id untuk assertion terisolasi
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.admin_test_catat_akta(
  p_tanggal DATE,
  p_jam TIME,
  p_nama_akta TEXT,
  p_jenis_akta VARCHAR,
  p_para_pihak TEXT,
  p_sifat_akta TEXT,
  p_bentuk_dokumen VARCHAR,
  p_actor_name VARCHAR DEFAULT 'Test Runner',
  p_actor_role VARCHAR DEFAULT 'ADMIN',
  p_batch_id UUID DEFAULT NULL,
  p_test_run_id UUID DEFAULT NULL
)
RETURNS TABLE (
  out_id UUID, 
  out_nomor_akta INT, 
  out_nomor_repertorium BIGINT,
  out_waktu_akta TIMESTAMP
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_uid UUID;
  v_caller_role VARCHAR(20);
BEGIN
  IF p_test_run_id IS NULL THEN
    RAISE EXCEPTION 'E-TEST-01: admin_test_catat_akta mewajibkan parameter p_test_run_id yang valid.';
  END IF;

  -- Akses dibatasi: caller terautentikasi wajib memiliki role ADMIN atau NOTARIS
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.user_profiles WHERE id = v_caller_uid;
    IF v_caller_role NOT IN ('ADMIN', 'NOTARIS') THEN
      RAISE EXCEPTION 'E-AUTH-02: Peran "%" tidak berwenang mengeksekusi test runner administratif.', COALESCE(v_caller_role, 'UNAUTHORIZED');
    END IF;
  END IF;

  -- Panggil fungsi inti bersama dengan p_test_run_id
  RETURN QUERY SELECT * FROM public.internal_catat_akta_core(
    p_tanggal, p_jam, p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta,
    p_bentuk_dokumen, p_actor_name, p_actor_role, p_batch_id, p_test_run_id
  );
END;
$$;

-- ==============================================================================
-- 11. PROSEDUR ISOLASI & PEMBERSIHAN PENGUJIAN: cleanup_test_run()
-- Menghapus data uji secara teratur berdasarkan urutan relasi foreign key
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.cleanup_test_run(p_test_run_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_caller_uid UUID;
  v_caller_role TEXT;
  v_akta_count INT := 0;
  v_rep_count INT := 0;
  v_audit_count INT := 0;
  v_batch_count INT := 0;
BEGIN
  IF p_test_run_id IS NULL THEN
    RAISE EXCEPTION 'E-CLEANUP-01: p_test_run_id tidak boleh NULL.';
  END IF;

  -- Verifikasi pemanggil
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.user_profiles WHERE id = v_caller_uid;
    IF v_caller_role NOT IN ('ADMIN', 'NOTARIS') THEN
      RAISE EXCEPTION 'E-AUTH-03: Peran "%" tidak berwenang menjalankan cleanup pengujian.', COALESCE(v_caller_role, 'UNKNOWN');
    END IF;
  END IF;

  -- 1. Hapus tabel anak: repertorium
  -- 1. Hapus tabel anak: repertorium
  WITH del_rep AS (
    DELETE FROM public.repertorium
    WHERE akta_id IN (
      SELECT id FROM public.akta 
      WHERE test_run_id = p_test_run_id 
         OR batch_id IN (SELECT id FROM public.batch_logs WHERE test_run_id = p_test_run_id)
    )
    RETURNING id
  )
  SELECT count(*) INTO v_rep_count FROM del_rep;

  -- 2. Hapus audit log terkait pengujian
  WITH del_audit AS (
    DELETE FROM public.audit_logs 
    WHERE test_run_id = p_test_run_id 
       OR record_id IN (SELECT id FROM public.batch_logs WHERE test_run_id = p_test_run_id)
    RETURNING id
  )
  SELECT count(*) INTO v_audit_count FROM del_audit;

  -- 2b. Hapus data staging uji
  DELETE FROM public.batch_staging
  WHERE batch_id IN (SELECT id FROM public.batch_logs WHERE test_run_id = p_test_run_id);

  -- 3. Hapus batch log terkait pengujian
  WITH del_batch AS (
    DELETE FROM public.batch_logs WHERE test_run_id = p_test_run_id RETURNING id
  )
  SELECT count(*) INTO v_batch_count FROM del_batch;

  -- 4. Hapus tabel induk: akta (lolos evaluasi check_akta_hard_delete karena test_run_id IS NOT NULL)
  WITH del_akta AS (
    DELETE FROM public.akta 
    WHERE test_run_id = p_test_run_id 
       OR batch_id IN (SELECT id FROM public.batch_logs WHERE test_run_id = p_test_run_id)
    RETURNING id
  )
  SELECT count(*) INTO v_akta_count FROM del_akta;

  RETURN jsonb_build_object(
    'success', true,
    'deleted_akta', v_akta_count,
    'deleted_repertorium', v_rep_count,
    'deleted_audit', v_audit_count,
    'deleted_batch', v_batch_count
  );
END;
$$;

-- ==============================================================================
-- 12. PROSEDUR SIMULASI ROLLBACK TRANSAKSI ATOMIK
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.test_atomic_rollback_simulation(p_test_run_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_dummy_id UUID := gen_random_uuid();
BEGIN
  IF p_test_run_id IS NULL THEN
    RAISE EXCEPTION 'E-TEST-02: p_test_run_id tidak boleh NULL.';
  END IF;

  -- Mutasi nyata 1: modifikasi counter
  UPDATE public.counter_repertorium
  SET last_number = last_number + 99, updated_at = now()
  WHERE id = 1;

  -- Mutasi nyata 2: insert baris ke akta
  INSERT INTO public.akta (
    id, nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
    nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
    test_run_id, created_at, committed_at, updated_at
  ) VALUES (
    v_dummy_id, 999, '2099-01-01', 999999, '2099-01-01', '12:00:00', '2099-01-01 12:00:00',
    'Akta Simulasi Rollback', 'Simulasi', 'Pihak Simulasi', 'Biasa', 'Minuta', 'AKTIF',
    p_test_run_id, now(), now(), now()
  );

  -- Mutasi nyata 3: insert ke repertorium
  INSERT INTO public.repertorium (
    nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
  ) VALUES (
    999999, v_dummy_id, 999, '2099-01-01', 'Akta Simulasi Rollback', 'Pihak Simulasi', 'AKTIF', now()
  );

  -- Paksa pengecualian transaksi fatal
  RAISE EXCEPTION 'SIMULATED_TRANSACTION_FAILURE: Memaksa rollback atomik pada seluruh operasi.';
END;
$$;

-- ==============================================================================
-- 13. TABEL PROFIL PENGGUNA (SUPABASE AUTH INTEGRATION)
-- ==============================================================================
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username VARCHAR(50) UNIQUE NOT NULL,
  full_name VARCHAR(150) NOT NULL,
  email VARCHAR(255) NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'STAF_INPUT' CHECK (role IN ('STAF_INPUT', 'NOTARIS', 'ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_user_profiles_username ON user_profiles(lower(username));
CREATE INDEX IF NOT EXISTS idx_user_profiles_email ON user_profiles(lower(email));

-- Auto-create profile trigger on Supabase Auth signup
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
  v_username VARCHAR(50);
  v_full_name VARCHAR(150);
  v_role VARCHAR(20);
BEGIN
  v_username := COALESCE(new.raw_user_meta_data->>'username', split_part(new.email, '@', 1));
  v_full_name := COALESCE(new.raw_user_meta_data->>'full_name', v_username);
  v_role := COALESCE(new.raw_user_meta_data->>'role', 'STAF_INPUT');

  INSERT INTO public.user_profiles (id, username, full_name, email, role)
  VALUES (new.id, v_username, v_full_name, new.email, v_role)
  ON CONFLICT (id) DO UPDATE
  SET full_name = EXCLUDED.full_name,
      username = EXCLUDED.username,
      updated_at = now();

  RETURN new;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- Helper RPC: Resolusi email dari username untuk Login fleksibel
CREATE OR REPLACE FUNCTION resolve_email_from_username(p_username TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_email TEXT;
BEGIN
  SELECT email INTO v_email
  FROM user_profiles
  WHERE lower(username) = lower(trim(p_username))
  LIMIT 1;

  RETURN v_email;
END;
$$;

-- ==============================================================================
-- 14. BERSIHKAN VARIASI SIGNATURE LAMA & SP MIGRASI BATCH AKTA FISIK
-- ==============================================================================
DROP FUNCTION IF EXISTS public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, INT);
DROP FUNCTION IF EXISTS public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, BIGINT);
DROP FUNCTION IF EXISTS public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR);
DROP FUNCTION IF EXISTS public.reset_database_to_zero();
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR, UUID);
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR);
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB);

CREATE OR REPLACE FUNCTION public.migrasi_batch_akta(
  p_deeds JSONB,
  p_actor_name VARCHAR DEFAULT 'Admin Migrasi',
  p_actor_role VARCHAR DEFAULT 'ADMIN',
  p_test_run_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_item JSONB;
  v_count INT := 0;
  v_max_rep BIGINT := 0;
  v_max_waktu TIMESTAMP := NULL;
  v_cur_waktu TIMESTAMP;
  v_id UUID;
  v_nomor_akta INT;
  v_nomor_rep BIGINT;
  v_tanggal DATE;
  v_jam TIME;
  v_nama_akta TEXT;
  v_para_pihak TEXT;
  v_sifat_akta TEXT;
  v_status VARCHAR(10);
  v_periode DATE;
  v_caller_uid UUID;
  v_caller_role VARCHAR(20);
BEGIN
  -- Validasi otorisasi jika ada sesi login
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NOT NULL THEN
    SELECT role INTO v_caller_role FROM public.user_profiles WHERE id = v_caller_uid;
    IF v_caller_role IS NULL THEN
      v_caller_role := auth.jwt() -> 'user_metadata' ->> 'role';
    END IF;
    IF v_caller_role NOT IN ('ADMIN', 'NOTARIS') THEN
      RAISE EXCEPTION 'E-AUTH-02: Hanya Administrator atau Notaris yang memiliki hak migrasi batch akta fisik.';
    END IF;
  END IF;

  -- Kunci baris counter repertorium
  PERFORM 1 FROM public.counter_repertorium WHERE id = 1 FOR UPDATE;

  -- PENGURUTAN DI DALAM DATABASE (ORDER BY tanggal_akta + jam_akta ASC)
  -- Mendukung input format waktu titik (13.00) maupun titik dua (22:00)
  FOR v_item IN 
    SELECT value FROM jsonb_array_elements(p_deeds)
    ORDER BY (
      (value->>'tanggal_akta')::date + 
      COALESCE(
        CASE 
          WHEN NULLIF(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g'), '') IS NULL THEN '12:00:00'::time
          WHEN REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') ~ '^\d{4}$' THEN
            (SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 1 FOR 2) || ':' || 
             SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 3 FOR 2))::time
          ELSE REPLACE(REGEXP_REPLACE(TRIM(COALESCE(value->>'jam_akta', '')), '[^\d.:]', '', 'g'), '.', ':')::time
        END,
        '12:00:00'::time
      )
    ) ASC
  LOOP
    v_nomor_rep := (v_item->>'nomor_repertorium')::BIGINT;
    v_nomor_akta := (v_item->>'nomor_akta')::INT;
    v_tanggal := (v_item->>'tanggal_akta')::DATE;
    
    -- Penanganan fleksibel waktu titik (13.00) maupun titik dua (22:00)
    v_jam := COALESCE(
      CASE 
        WHEN NULLIF(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g'), '') IS NULL THEN '12:00:00'::time
        WHEN REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') ~ '^\d{4}$' THEN
          (SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 1 FOR 2) || ':' || 
           SUBSTRING(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g') FROM 3 FOR 2))::time
        ELSE REPLACE(REGEXP_REPLACE(TRIM(COALESCE(v_item->>'jam_akta', '')), '[^\d.:]', '', 'g'), '.', ':')::time
      END,
      '12:00:00'::time
    );
    v_cur_waktu := v_tanggal + v_jam;
    v_periode := date_trunc('month', v_tanggal)::DATE;
    v_nama_akta := COALESCE(v_item->>'nama_akta', 'Akta Migrasi Fisik');
    v_para_pihak := COALESCE(v_item->>'para_pihak', '-');
    v_sifat_akta := COALESCE(v_item->>'sifat_akta', 'Peralihan Hak');
    v_status := COALESCE(v_item->>'status', 'AKTIF');

    -- Validasi integritas baris (All-or-Nothing BR-08)
    IF v_nomor_rep IS NULL OR v_nomor_rep <= 0 THEN
      RAISE EXCEPTION 'E-BATCH-01: Baris batch memuat nomor repertorium tidak valid: %', v_nomor_rep;
    END IF;

    INSERT INTO public.akta (
      nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
      nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
      test_run_id, created_by, created_by_name, created_at, committed_at, updated_at
    ) VALUES (
      v_nomor_akta, v_periode, v_nomor_rep, v_tanggal, v_jam, v_cur_waktu,
      v_nama_akta, 'Migrasi Akta Fisik', v_para_pihak, v_sifat_akta, 'Minuta', v_status,
      p_test_run_id, v_caller_uid, p_actor_name, now(), now(), now()
    ) ON CONFLICT (nomor_repertorium) DO UPDATE
    SET nama_akta = EXCLUDED.nama_akta,
        para_pihak = EXCLUDED.para_pihak,
        updated_at = now()
    RETURNING id INTO v_id;

    IF v_id IS NOT NULL THEN
      INSERT INTO public.repertorium (
        nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
      ) VALUES (
        v_nomor_rep, v_id, v_nomor_akta, v_tanggal, v_nama_akta, v_para_pihak, v_status, now()
      ) ON CONFLICT (nomor_repertorium) DO NOTHING;

      v_count := v_count + 1;
      IF v_nomor_rep > v_max_rep THEN
        v_max_rep := v_nomor_rep;
      END IF;
      IF v_max_waktu IS NULL OR v_cur_waktu > v_max_waktu THEN
        v_max_waktu := v_cur_waktu;
      END IF;
    END IF;
  END LOOP;

  -- Perbarui counter_repertorium ke angka tertinggi jika terlampaui
  IF v_max_rep > 0 THEN
    UPDATE public.counter_repertorium
    SET last_number = GREATEST(last_number, v_max_rep),
        last_waktu_akta = COALESCE(v_max_waktu, last_waktu_akta),
        updated_at = now()
    WHERE id = 1;
  END IF;

  -- Perbarui counter_akta_bulanan untuk setiap periode bulanan dari akta yang dimigrasikan
  INSERT INTO public.counter_akta_bulanan (periode, last_number, updated_at)
  SELECT 
    date_trunc('month', (item->>'tanggal_akta')::date)::date AS periode,
    MAX((item->>'nomor_akta')::int) AS last_number,
    now()
  FROM jsonb_array_elements(p_deeds) AS item
  WHERE (item->>'nomor_akta') IS NOT NULL AND (item->>'nomor_akta')::int > 0
  GROUP BY 1
  ON CONFLICT (periode) DO UPDATE
  SET last_number = GREATEST(counter_akta_bulanan.last_number, EXCLUDED.last_number),
      updated_at = now();

  -- Audit log immutable (mencatat actor_id dan test_run_id)
  INSERT INTO public.audit_logs (
    actor_id, actor_name, actor_role, action, table_name, record_id, record_identifier,
    after_state, test_run_id, ip_address, created_at
  ) VALUES (
    v_caller_uid, p_actor_name, p_actor_role, 'BATCH_COMMIT', 'akta', gen_random_uuid(),
    'Migrasi Fisik Sukses: ' || v_count || ' Akta',
    jsonb_build_object('total_migrated', v_count, 'last_repertorium', v_max_rep),
    p_test_run_id, '127.0.0.1', now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'migrated_count', v_count,
    'total_committed', v_count,
    'max_repertorium', v_max_rep
  );
END;
$$;

-- ==============================================================================
-- 15. ROW LEVEL SECURITY (RLS) HARDENING & PENUTUPAN AKSES TULIS LANGSUNG
-- Sesuai Spesifikasi: Direct INSERT/UPDATE/DELETE pada tabel inti ditutup
-- Seluruh mutasi transaksi wajib lewat Stored Procedure SECURITY DEFINER
-- ==============================================================================
ALTER TABLE counter_repertorium ENABLE ROW LEVEL SECURITY;
ALTER TABLE counter_akta_bulanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE akta ENABLE ROW LEVEL SECURITY;
ALTER TABLE repertorium ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;

-- 15.A Cabut hak tulis langsung dari role anon dan authenticated
REVOKE INSERT, UPDATE, DELETE ON counter_repertorium FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON counter_akta_bulanan FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON akta FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON repertorium FROM anon, authenticated;
REVOKE INSERT, UPDATE, DELETE ON audit_logs FROM anon, authenticated;

-- 15.B Izinkan SELECT (Baca) bagi anon & authenticated untuk dashboard & repertorium
DROP POLICY IF EXISTS "Allow read counter_repertorium" ON counter_repertorium;
CREATE POLICY "Allow read counter_repertorium" ON counter_repertorium FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read counter_akta_bulanan" ON counter_akta_bulanan;
CREATE POLICY "Allow read counter_akta_bulanan" ON counter_akta_bulanan FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read batch_logs" ON batch_logs;
CREATE POLICY "Allow read batch_logs" ON batch_logs FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read batch_staging" ON batch_staging;
CREATE POLICY "Allow read batch_staging" ON batch_staging FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read akta" ON akta;
CREATE POLICY "Allow read akta" ON akta FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read repertorium" ON repertorium;
CREATE POLICY "Allow read repertorium" ON repertorium FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read audit_logs" ON audit_logs;
CREATE POLICY "Allow read audit_logs" ON audit_logs FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow read user_profiles" ON user_profiles;
CREATE POLICY "Allow read user_profiles" ON user_profiles FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow update own profile" ON user_profiles;
CREATE POLICY "Allow update own profile" ON user_profiles FOR UPDATE TO authenticated USING (auth.uid() = id);

-- 16. PERIZINAN EKSEKUSI ROUTINES
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;

GRANT EXECUTE ON FUNCTION catat_akta TO authenticated;
GRANT EXECUTE ON FUNCTION resolve_email_from_username TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION migrasi_batch_akta TO authenticated;
GRANT EXECUTE ON FUNCTION admin_test_catat_akta TO authenticated;
GRANT EXECUTE ON FUNCTION cleanup_test_run TO authenticated;
GRANT EXECUTE ON FUNCTION test_atomic_rollback_simulation TO authenticated;

-- 17. FUNGSI STORED PROCEDURE RESET CLEAN SLATE KE 0 ATAU KE BASELINE TERTENTU
CREATE OR REPLACE FUNCTION public.reset_database_clean_slate(
  p_baseline_rep BIGINT DEFAULT 0,
  p_baseline_waktu TIMESTAMP DEFAULT NULL,
  p_actor_role VARCHAR DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_uid UUID;
  v_role VARCHAR(20);
  v_actor_name VARCHAR(100);
BEGIN
  -- 1. Validasi otorisasi ketat (Pencegahan Privilege Escalation: Tolak NULL Session)
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'E-AUTH-01: Operasi reset basis data membutuhkan sesi login resmi.';
  END IF;

  SELECT role INTO v_role FROM public.user_profiles WHERE id = v_caller_uid;
  IF v_role IS NULL THEN
    v_role := auth.jwt() -> 'user_metadata' ->> 'role';
  END IF;

  IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'E-AUTH-03: Akses ditolak: Hanya Administrator atau Notaris yang berwenang mereset basis data.';
  END IF;

  v_actor_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Administrator');

  -- 2. Kosongkan tabel transaksi
  TRUNCATE TABLE public.repertorium CASCADE;
  TRUNCATE TABLE public.akta CASCADE;
  TRUNCATE TABLE public.batch_staging CASCADE;
  TRUNCATE TABLE public.batch_logs CASCADE;
  TRUNCATE TABLE public.audit_logs CASCADE;
  DELETE FROM public.counter_akta_bulanan;

  -- 3. Reset counter repertorium
  UPDATE public.counter_repertorium
  SET last_number = p_baseline_rep,
      last_waktu_akta = p_baseline_waktu,
      updated_at = now()
  WHERE id = 1;

  -- 4. Catatkan kembali jejak audit ke tabel audit_logs yang baru saja dikosongkan (Immutable Audit Trail)
  INSERT INTO public.audit_logs (
    actor_id,
    actor_name,
    actor_role,
    action,
    table_name,
    record_id,
    record_identifier,
    after_state,
    ip_address,
    created_at
  ) VALUES (
    v_caller_uid,
    v_actor_name,
    v_role,
    'ROLE_CHANGE',
    'database_reset',
    gen_random_uuid(),
    'Database Clean Slate Reset (Baseline R-' || p_baseline_rep || ')',
    jsonb_build_object(
      'baseline_repertorium', p_baseline_rep,
      'baseline_waktu', p_baseline_waktu,
      'reset_by', v_actor_name,
      'role', v_role,
      'timestamp', now()
    ),
    '127.0.0.1',
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Reset database clean slate berhasil dilaksanakan.',
    'counts', jsonb_build_object(
      'akta', 0,
      'repertorium', 0,
      'batch_logs', 0,
      'batch_staging', 0,
      'counter_akta_bulanan', 0
    ),
    'counter', jsonb_build_object(
      'last_number', p_baseline_rep,
      'last_waktu_akta', p_baseline_waktu
    )
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR) TO anon, authenticated, service_role;

-- ==============================================================================
-- 18. FUNGSI KOREKSI AKTA & ALIAS (SECURITY DEFINER DENGAN AUTH.JWT)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.koreksi_akta(
  p_id UUID,
  p_nama_akta TEXT,
  p_jenis_akta VARCHAR,
  p_para_pihak TEXT,
  p_sifat_akta TEXT,
  p_bentuk_dokumen VARCHAR,
  p_status VARCHAR DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_old RECORD;
  v_new_status VARCHAR(10);
  v_jwt_role TEXT;
  v_jwt_name TEXT;
BEGIN
  v_jwt_role := COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'STAF_INPUT');
  v_jwt_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Staf Input');

  IF v_jwt_role NOT IN ('ADMIN', 'NOTARIS', 'STAF_INPUT') THEN
    RAISE EXCEPTION 'Akses ditolak: Peran % tidak memiliki wewenang untuk mengoreksi akta.', v_jwt_role;
  END IF;

  SELECT * INTO v_old FROM public.akta WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akta dengan ID % tidak ditemukan pada basis data.', p_id;
  END IF;

  IF v_jwt_role = 'STAF_INPUT' AND v_old.created_by_name IS NOT NULL AND v_old.created_by_name != v_jwt_name THEN
    RAISE EXCEPTION 'Akses ditolak: Staf Input hanya berwenang mengoreksi akta buatannya sendiri. Akta ini dibuat oleh: %', v_old.created_by_name;
  END IF;

  IF trim(p_nama_akta) = '' THEN
    RAISE EXCEPTION 'Nama / Judul Akta tidak boleh kosong.';
  END IF;

  IF trim(p_para_pihak) = '' THEN
    RAISE EXCEPTION 'Kolom Para Pihak tidak boleh kosong (BR-14).';
  END IF;

  IF p_bentuk_dokumen NOT IN ('Minuta', 'Grosse', 'Salinan') THEN
    RAISE EXCEPTION 'Bentuk dokumen tidak valid: %. Harus Minuta, Grosse, atau Salinan.', p_bentuk_dokumen;
  END IF;

  v_new_status := COALESCE(p_status, v_old.status);
  IF v_new_status NOT IN ('AKTIF', 'BATAL') THEN
    v_new_status := v_old.status;
  END IF;

  UPDATE public.akta
  SET
    nama_akta = trim(p_nama_akta),
    jenis_akta = trim(p_jenis_akta),
    para_pihak = trim(p_para_pihak),
    sifat_akta = trim(p_sifat_akta),
    bentuk_dokumen = p_bentuk_dokumen,
    status = v_new_status,
    updated_at = now()
  WHERE id = p_id;

  UPDATE public.repertorium
  SET
    nama_akta = trim(p_nama_akta),
    para_pihak = trim(p_para_pihak),
    status = v_new_status
  WHERE akta_id = p_id;

  INSERT INTO public.audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
  ) VALUES (
    v_jwt_name, v_jwt_role, 'UPDATE', 'akta', p_id,
    'Akta No. ' || v_old.nomor_akta || ' / R-' || v_old.nomor_repertorium,
    jsonb_build_object('nama_akta', v_old.nama_akta, 'para_pihak', v_old.para_pihak, 'status', v_old.status),
    jsonb_build_object('nama_akta', trim(p_nama_akta), 'para_pihak', trim(p_para_pihak), 'status', v_new_status),
    '127.0.0.1', now()
  );

  RETURN jsonb_build_object('success', true, 'message', 'Akta berhasil diperbarui', 'id', p_id);
END;
$$;

-- Alias update_akta
CREATE OR REPLACE FUNCTION public.update_akta(
  p_id UUID,
  p_nama_akta TEXT,
  p_jenis_akta VARCHAR,
  p_para_pihak TEXT,
  p_sifat_akta TEXT,
  p_bentuk_dokumen VARCHAR,
  p_status VARCHAR DEFAULT NULL
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  RETURN public.koreksi_akta(p_id, p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, p_status);
END;
$$;

-- ==============================================================================
-- 19. FUNGSI PEMBATALAN AKTA & ALIAS
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.batalkan_akta(p_id UUID, p_alasan TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
DECLARE
  v_old RECORD;
  v_jwt_role TEXT;
  v_jwt_name TEXT;
BEGIN
  v_jwt_role := COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'STAF_INPUT');
  v_jwt_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Notaris');

  IF v_jwt_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Pejabat Notaris atau Administrator yang berwenang membatalkan akta resmi (FR-10).';
  END IF;

  IF p_alasan IS NULL OR trim(p_alasan) = '' THEN
    RAISE EXCEPTION 'Alasan pembatalan akta wajib diisi secara lengkap (FR-10, BR-11).';
  END IF;

  SELECT * INTO v_old FROM public.akta WHERE id = p_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akta dengan ID % tidak ditemukan pada basis data.', p_id;
  END IF;

  IF v_old.status = 'BATAL' THEN
    RAISE EXCEPTION 'Akta No. % (R-%) sudah berstatus BATAL sebelumnya.', v_old.nomor_akta, v_old.nomor_repertorium;
  END IF;

  UPDATE public.akta
  SET status = 'BATAL', alasan_pembatalan = trim(p_alasan), cancelled_by_name = v_jwt_name, updated_at = now()
  WHERE id = p_id;

  UPDATE public.repertorium SET status = 'BATAL' WHERE akta_id = p_id;

  INSERT INTO public.audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
  ) VALUES (
    v_jwt_name, v_jwt_role, 'CANCEL', 'akta', p_id,
    'Akta No. ' || v_old.nomor_akta || ' / R-' || v_old.nomor_repertorium,
    jsonb_build_object('status', v_old.status),
    jsonb_build_object('status', 'BATAL', 'alasan_pembatalan', trim(p_alasan)),
    '127.0.0.1', now()
  );

  RETURN jsonb_build_object('success', true, 'message', 'Akta berhasil dibatalkan', 'id', p_id);
END;
$$;

-- Alias cancel_akta
CREATE OR REPLACE FUNCTION public.cancel_akta(p_id UUID, p_alasan TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_catalog AS $$
BEGIN
  RETURN public.batalkan_akta(p_id, p_alasan);
END;
$$;

-- ==============================================================================
-- 20. FUNGSI RESET TOTAL KE 0 & SET BASELINE (DENGAN AUDIT TRAIL LENGKAP)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.reset_database_to_zero()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
BEGIN
  RETURN public.reset_database_clean_slate(0, NULL, NULL);
END;
$$;

CREATE OR REPLACE FUNCTION public.set_repertorium_baseline(
  p_last_number BIGINT,
  p_last_waktu_akta TIMESTAMP,
  p_monthly_period DATE,
  p_monthly_last_number BIGINT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
DECLARE
  v_caller_uid UUID;
  v_role VARCHAR(20);
  v_actor_name VARCHAR(100);
  v_akta_count INT;
BEGIN
  -- 1. Validasi otorisasi ketat (Pencegahan Privilege Escalation)
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'E-AUTH-01: Operasi penyetelan baseline membutuhkan sesi login resmi.';
  END IF;

  SELECT role INTO v_role FROM public.user_profiles WHERE id = v_caller_uid;
  IF v_role IS NULL THEN
    v_role := auth.jwt() -> 'user_metadata' ->> 'role';
  END IF;

  IF v_role IS NULL OR v_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'E-AUTH-03: Akses ditolak: Hanya Administrator atau Notaris yang berwenang menyetel baseline.';
  END IF;

  v_actor_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Administrator');

  -- 2. Cek apakah ada data akta aktif
  SELECT COUNT(*) INTO v_akta_count FROM public.akta;
  IF v_akta_count > 0 THEN
    RAISE EXCEPTION 'Gagal menyetel baseline: Basis data masih memuat % data akta. Lakukan reset database terlebih dahulu.', v_akta_count;
  END IF;

  -- 3. Set counter
  UPDATE public.counter_repertorium
  SET last_number = p_last_number,
      last_waktu_akta = p_last_waktu_akta,
      updated_at = now()
  WHERE id = 1;

  INSERT INTO public.counter_akta_bulanan (periode, last_number, updated_at)
  VALUES (p_monthly_period, p_monthly_last_number, now())
  ON CONFLICT (periode) DO UPDATE
  SET last_number = p_monthly_last_number,
      updated_at = now();

  -- 4. Catat audit trail
  INSERT INTO public.audit_logs (
    actor_id,
    actor_name,
    actor_role,
    action,
    table_name,
    record_id,
    record_identifier,
    after_state,
    ip_address,
    created_at
  ) VALUES (
    v_caller_uid,
    v_actor_name,
    v_role,
    'UPDATE',
    'counter_repertorium',
    gen_random_uuid(),
    'Set Repertorium Baseline (R-' || p_last_number || ')',
    jsonb_build_object(
      'last_number', p_last_number,
      'last_waktu_akta', p_last_waktu_akta,
      'monthly_period', to_char(p_monthly_period, 'YYYY-MM-DD'),
      'monthly_last_number', p_monthly_last_number
    ),
    '127.0.0.1',
    now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Baseline berhasil disetel',
    'counter', jsonb_build_object(
      'last_number', p_last_number,
      'last_waktu_akta', p_last_waktu_akta
    ),
    'monthly_counter', jsonb_build_object(
      'periode', to_char(p_monthly_period, 'YYYY-MM-DD'),
      'last_number', p_monthly_last_number
    )
  );
END;
$$;

-- Grant hak eksekusi & reload schema cache PostgREST
GRANT EXECUTE ON FUNCTION public.koreksi_akta TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.update_akta TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.batalkan_akta TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.cancel_akta TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_database_to_zero() TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, BIGINT) TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR, UUID) TO anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';`;

const SQL_RESET_ZERO_SCRIPT = `-- ==============================================================================
-- E-LEDGER REKAPTA — SKRIP SQL RESET TOTAL BERSIH KE 0 (CLEAN SLATE DARI AWAL)
-- Kantor Notaris & PPAT Lia Amalia, S.H. (Kota Cirebon)
-- Menghapus seluruh akta dan mengembalikan counter ke 0 tanpa dummy / data tiruan
-- ==============================================================================

-- 1. KOSONGKAN SELURUH DATA TRANSAKSI
TRUNCATE TABLE repertorium CASCADE;
TRUNCATE TABLE akta CASCADE;
TRUNCATE TABLE batch_staging CASCADE;
TRUNCATE TABLE batch_logs CASCADE;
TRUNCATE TABLE audit_logs CASCADE;

-- 2. RESET COUNTER REPERTORIUM KE 0 (Murni Clean Slate)
-- Akta pertama yang dicatat nanti akan otomatis bernomor R-1
UPDATE counter_repertorium
SET last_number = 0,
    last_waktu_akta = NULL,
    updated_at = now()
WHERE id = 1;

-- 3. KOSONGKAN COUNTER AKTA BULANAN
-- Akta pertama tiap bulan nanti akan otomatis bernomor No. 1
DELETE FROM counter_akta_bulanan;

-- 4. VERIFIKASI HASIL RESET
SELECT id, last_number, last_waktu_akta, updated_at FROM counter_repertorium;
SELECT COUNT(*) AS total_akta_tersimpan FROM akta;
SELECT COUNT(*) AS total_repertorium FROM repertorium;
`;

const SQL_SET_BASELINE_1850_SCRIPT = `-- ==============================================================================
-- E-LEDGER REKAPTA — SKRIP SET COUNTER KE TITIK MIGRASI FISIK (R-1850 / NO. 84)
-- Menyetel titik counter tanpa menyisipkan data akta mock dummy
-- Cocok jika Anda telah memiliki buku fisik sampai R-1850 di akhir September 2026
-- ==============================================================================

-- 1. SET COUNTER REPERTORIUM KE NOMOR FISIK TERAKHIR (R-1850)
UPDATE counter_repertorium
SET last_number = 1850,
    last_waktu_akta = '2026-09-30 16:30:00',
    updated_at = now()
WHERE id = 1;

-- 2. SET COUNTER AKTA BULANAN SEPTEMBER 2026 KE NO. 84
INSERT INTO counter_akta_bulanan (periode, last_number, updated_at)
VALUES ('2026-09-01', 84, now())
ON CONFLICT (periode) DO UPDATE
SET last_number = 84, updated_at = now();

-- 3. VERIFIKASI HASIL
SELECT * FROM counter_repertorium WHERE id = 1;
SELECT * FROM counter_akta_bulanan WHERE periode = '2026-09-01';
`;

export const SqlScriptModal: React.FC<SqlScriptModalProps> = ({ isOpen, onClose }) => {
  const [activeTab, setActiveTab] = useState<'FULL' | 'RESET_ZERO' | 'SET_1850'>('FULL');
  const [copied, setCopied] = useState(false);
  const [resetMessage, setResetMessage] = useState<string | null>(null);

  const activeScript =
    activeTab === 'FULL'
      ? SQL_MIGRATION_SCRIPT
      : activeTab === 'RESET_ZERO'
      ? SQL_RESET_ZERO_SCRIPT
      : SQL_SET_BASELINE_1850_SCRIPT;

  const handleCopy = () => {
    navigator.clipboard.writeText(activeScript);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleResetLocalCache = () => {
    resetLocalMirrorToZero();
    setResetMessage('Cache lokal berhasil dibersihkan ke 0! Silakan muat ulang halaman untuk sinkronisasi penuh.');
    setTimeout(() => setResetMessage(null), 4000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Manajemen Skrip SQL Basis Data Supabase (PostgreSQL SOT)"
      description="Pilih skrip SQL yang dibutuhkan untuk setup skema awal, reset database total dari 0, atau penyelarasan counter migrasi fisik."
      maxWidth="4xl"
    >
      <div className="space-y-4">
        {/* Tab selection */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
          <button
            onClick={() => setActiveTab('FULL')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'FULL'
                ? 'border-sky-600 text-sky-600 dark:text-sky-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            1. Setup Skema Lengkap (7 Tabel, Core SP &amp; RLS)
          </button>
          <button
            onClick={() => setActiveTab('RESET_ZERO')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'RESET_ZERO'
                ? 'border-rose-600 text-rose-600 dark:text-rose-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            2. Reset Bersih Total ke 0 (Clean Slate)
          </button>
          <button
            onClick={() => setActiveTab('SET_1850')}
            className={`pb-2.5 px-3 text-xs font-semibold border-b-2 transition-colors cursor-pointer ${
              activeTab === 'SET_1850'
                ? 'border-emerald-600 text-emerald-600 dark:text-emerald-400'
                : 'border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200'
            }`}
          >
            3. Set Counter Fisik R-1850 (Tanpa Mock)
          </button>
        </div>

        {resetMessage && (
          <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl text-xs text-emerald-800 dark:text-emerald-300 flex items-center justify-between">
            <span>{resetMessage}</span>
          </div>
        )}

        {/* Notice Info */}
        <div className="p-3.5 bg-sky-50/80 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-xl text-xs space-y-2 text-slate-700 dark:text-slate-300">
          <p className="font-semibold text-sky-950 dark:text-sky-200 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            {activeTab === 'FULL' && 'Panduan Setup Skema Baru di Supabase:'}
            {activeTab === 'RESET_ZERO' && 'Panduan Reset Database Total ke 0:'}
            {activeTab === 'SET_1850' && 'Panduan Menyelaraskan Counter ke R-1850:'}
          </p>
          <ol className="list-decimal pl-4 space-y-1 text-slate-600 dark:text-slate-400">
            <li>Buka dashboard Supabase Anda, pilih menu <strong>SQL Editor</strong> di bilah navigasi kiri.</li>
            <li>Klik tombol <strong>New Query</strong>.</li>
            <li>Salin skrip di bawah dengan tombol <strong>Salin Skrip SQL</strong>, tempelkan, lalu klik <strong>RUN</strong>.</li>
            {activeTab === 'RESET_ZERO' && (
              <li className="text-rose-600 dark:text-rose-400 font-semibold">
                Setelah mengeksekusi TRUNCATE di Supabase, klik tombol "Bersihkan Cache Lokal ke 0" di bawah agar tampilan dashboard segera bersih seketika.
              </li>
            )}
          </ol>
        </div>

        {/* Code Viewer Container */}
        <div className="relative">
          <div className="flex items-center justify-between px-4 py-2 bg-slate-900 text-slate-300 rounded-t-xl text-xs font-mono border-b border-slate-800">
            <span className="flex items-center gap-1.5 text-slate-400">
              <FileCode className="w-4 h-4 text-sky-400" />
              {activeTab === 'FULL' && 'supabase_migration_full.sql'}
              {activeTab === 'RESET_ZERO' && 'reset_database_clean_slate.sql'}
              {activeTab === 'SET_1850' && 'set_counter_r1850.sql'}
            </span>
            <Button
              size="sm"
              variant="outline"
              onClick={handleCopy}
              className="text-xs py-1 h-7 text-white border-slate-700 bg-slate-800 hover:bg-slate-700"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                  Tersalin!
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Salin Skrip SQL
                </>
              )}
            </Button>
          </div>

          <pre className="max-h-[45vh] overflow-y-auto p-4 bg-slate-950 text-slate-200 text-xs font-mono rounded-b-xl border border-t-0 border-slate-800 leading-relaxed selection:bg-sky-500/30">
            <code>{activeScript}</code>
          </pre>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleResetLocalCache}
            className="text-xs text-rose-600 dark:text-rose-400 border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950"
          >
            Bersihkan Cache Lokal ke 0
          </Button>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={onClose}>
              Tutup
            </Button>
            <Button variant="primary" size="sm" onClick={handleCopy}>
              {copied ? 'Tersalin ke Clipboard' : 'Salin Skrip Aktif'}
            </Button>
          </div>
        </div>
      </div>
    </Modal>
  );
};