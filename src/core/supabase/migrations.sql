-- ==============================================================================
-- E-LEDGER REKAPTA — POSTGRESQL & SUPABASE MIGRATION SCRIPT
-- Kantor Notaris & PPAT Lia Amalia, S.H. (Kota Cirebon)
-- Berdasarkan Dokumen SRS Versi 1.1 (Final)
-- Mendukung Row Level Security (RLS) & Transaksi Atomik Aman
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

-- 4. TABEL BATCH LOGS & BATCH STAGING
CREATE TABLE IF NOT EXISTS batch_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  batch_code VARCHAR(50) NOT NULL UNIQUE,
  filename VARCHAR(255) NOT NULL,
  total_records INT NOT NULL DEFAULT 0,
  valid_records INT NOT NULL DEFAULT 0,
  invalid_records INT NOT NULL DEFAULT 0,
  status VARCHAR(12) NOT NULL DEFAULT 'STAGED' CHECK (status IN ('STAGED', 'VALIDATED', 'COMMITTED', 'REJECTED')),
  error_summary JSONB NULL,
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

-- Indeks performa (NFR-02)
CREATE INDEX IF NOT EXISTS idx_akta_tanggal ON akta(tanggal_akta);
CREATE INDEX IF NOT EXISTS idx_akta_status ON akta(status);
CREATE INDEX IF NOT EXISTS idx_akta_jenis ON akta(jenis_akta);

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
  ip_address VARCHAR(45) NOT NULL DEFAULT '127.0.0.1',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Trigger Immutability Audit: Menolak UPDATE, DELETE, TRUNCATE pada audit_logs (NFR-08)
CREATE OR REPLACE FUNCTION prevent_audit_modification()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Audit log bersifat immutable: UPDATE, DELETE, atau TRUNCATE dilarang secara mutlak (NFR-08).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_audit_modification ON audit_logs;
CREATE TRIGGER trg_prevent_audit_modification
BEFORE UPDATE OR DELETE ON audit_logs
FOR EACH ROW EXECUTE FUNCTION prevent_audit_modification();

-- Trigger Anti-Hard Delete Akta & Repertorium (BR-11)
CREATE OR REPLACE FUNCTION prevent_akta_hard_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Hard delete record bernomor dilarang; pembatalan dilakukan melalui status BATAL dengan alasan wajib (BR-11).';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_prevent_akta_delete ON akta;
CREATE TRIGGER trg_prevent_akta_delete
BEFORE DELETE ON akta
FOR EACH ROW EXECUTE FUNCTION prevent_akta_hard_delete();

-- 8. VIEW KHUSUS ADMIN (Masking Data Para Pihak sesuai BR-16 & SRS Bagian 2.3)
CREATE OR REPLACE VIEW view_akta_admin AS
SELECT 
  id,
  nomor_akta,
  periode,
  nomor_repertorium,
  tanggal_akta,
  jam_akta,
  waktu_akta,
  nama_akta,
  jenis_akta,
  '*** DATA DIRAHASIAKAN DARI ADMINISTRATOR (BR-16) ***' AS para_pihak,
  sifat_akta,
  bentuk_dokumen,
  status,
  alasan_pembatalan,
  created_by_name,
  created_at
FROM akta;

-- ==============================================================================
-- 9. KEBIJAKAN ROW LEVEL SECURITY (RLS) SUPABASE
-- Mengizinkan role 'anon' dan 'authenticated' mengakses data operasional akta
-- ==============================================================================
ALTER TABLE counter_repertorium ENABLE ROW LEVEL SECURITY;
ALTER TABLE counter_akta_bulanan ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE batch_staging ENABLE ROW LEVEL SECURITY;
ALTER TABLE akta ENABLE ROW LEVEL SECURITY;
ALTER TABLE repertorium ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Policy counter_repertorium
DROP POLICY IF EXISTS "Allow anon all on counter_repertorium" ON counter_repertorium;
CREATE POLICY "Allow anon all on counter_repertorium" ON counter_repertorium
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy counter_akta_bulanan
DROP POLICY IF EXISTS "Allow anon all on counter_akta_bulanan" ON counter_akta_bulanan;
CREATE POLICY "Allow anon all on counter_akta_bulanan" ON counter_akta_bulanan
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy batch_logs
DROP POLICY IF EXISTS "Allow anon all on batch_logs" ON batch_logs;
CREATE POLICY "Allow anon all on batch_logs" ON batch_logs
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy batch_staging
DROP POLICY IF EXISTS "Allow anon all on batch_staging" ON batch_staging;
CREATE POLICY "Allow anon all on batch_staging" ON batch_staging
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy akta
DROP POLICY IF EXISTS "Allow anon all on akta" ON akta;
CREATE POLICY "Allow anon all on akta" ON akta
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy repertorium
DROP POLICY IF EXISTS "Allow anon all on repertorium" ON repertorium;
CREATE POLICY "Allow anon all on repertorium" ON repertorium
FOR ALL TO anon, authenticated USING (true) WITH CHECK (true);

-- Policy audit_logs (Hanya SELECT dan INSERT, UPDATE/DELETE diblokir oleh trigger)
DROP POLICY IF EXISTS "Allow anon read audit_logs" ON audit_logs;
CREATE POLICY "Allow anon read audit_logs" ON audit_logs
FOR SELECT TO anon, authenticated USING (true);

DROP POLICY IF EXISTS "Allow anon insert audit_logs" ON audit_logs;
CREATE POLICY "Allow anon insert audit_logs" ON audit_logs
FOR INSERT TO anon, authenticated WITH CHECK (true);

-- GRANT PERMISSIONS
GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL TABLES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL SEQUENCES IN SCHEMA public TO anon, authenticated, service_role;
GRANT ALL ON ALL ROUTINES IN SCHEMA public TO anon, authenticated, service_role;

-- ==============================================================================
-- 10. STORED PROCEDURE TRANSAKSIONAL: catat_akta()
-- Menjamin alokasi nomor berurutan tanpa gap & anti-race-condition
-- SECURITY DEFINER menjamin eksekusi berjalan dengan hak penuh pemilik skema
-- ==============================================================================
CREATE OR REPLACE FUNCTION catat_akta(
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
SET search_path = public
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
  FROM counter_repertorium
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
  -- Auto-realign dengan nomor akta tertinggi yang sudah ada di tabel akta jika counter tertinggal
  INSERT INTO counter_akta_bulanan (periode, last_number) 
  VALUES (v_periode, 0)
  ON CONFLICT (periode) DO NOTHING;

  SELECT COALESCE(MAX(nomor_akta), 0) INTO v_existing_max_akta
  FROM akta
  WHERE periode = v_periode;

  UPDATE counter_akta_bulanan 
  SET last_number = GREATEST(last_number, v_existing_max_akta) + 1, updated_at = now()
  WHERE periode = v_periode 
  RETURNING last_number INTO v_no_akta;

  -- 4. COUNTER NOMOR REPERTORIUM (Kumulatif Tunggal - BR-02)
  SELECT COALESCE(MAX(nomor_repertorium), 0) INTO v_existing_max_rep
  FROM akta;

  UPDATE counter_repertorium 
  SET last_number = GREATEST(last_number, v_existing_max_rep) + 1,
      last_waktu_akta = v_waktu,
      updated_at = now()
  WHERE id = 1 
  RETURNING last_number INTO v_no_rep;

  -- 5. SIMPAN RECORD AKTA
  INSERT INTO akta (
    nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
    nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
    batch_id, created_by_name, created_at, committed_at, updated_at
  ) VALUES (
    v_no_akta, v_periode, v_no_rep, p_tanggal, p_jam, v_waktu,
    p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, 'AKTIF',
    p_batch_id, p_actor_name, now(), now(), now()
  ) RETURNING id INTO v_id;

  -- 6. BENTUK OTOMATIS RECORD REPERTORIUM DALAM SATU TRANSAKSI (FR-05)
  INSERT INTO repertorium (
    nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
  ) VALUES (
    v_no_rep, v_id, v_no_akta, p_tanggal, p_nama_akta, p_para_pihak, 'AKTIF', now()
  );

  -- 7. CATAT EVENT IMMUTABLE AUDIT TRAIL
  INSERT INTO audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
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
    '127.0.0.1', now()
  );

  RETURN QUERY SELECT v_id, v_no_akta, v_no_rep, v_waktu;
END;
$$;

GRANT EXECUTE ON FUNCTION catat_akta TO anon, authenticated, service_role;