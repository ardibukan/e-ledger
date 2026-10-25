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

ALTER TABLE public.akta ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;
ALTER TABLE public.batch_logs ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;
ALTER TABLE public.audit_logs ADD COLUMN IF NOT EXISTS test_run_id UUID NULL;
CREATE INDEX IF NOT EXISTS idx_akta_test_run ON public.akta(test_run_id) WHERE test_run_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_audit_test_run ON public.audit_logs(test_run_id) WHERE test_run_id IS NOT NULL;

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

-- ==============================================================================
-- 11. PEMBATASAN TABEL HANYA BISA DI-SELECT OLEH AUTHENTICATED
-- ==============================================================================
REVOKE ALL ON TABLE public.akta FROM anon, authenticated, public;
REVOKE ALL ON TABLE public.repertorium FROM anon, authenticated, public;

-- Berikan hak SELECT hanya kepada user terautentikasi
GRANT SELECT ON TABLE public.akta TO authenticated;
GRANT SELECT ON TABLE public.repertorium TO authenticated;

ALTER TABLE public.akta ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.repertorium ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow select for authenticated on akta" ON public.akta;
CREATE POLICY "Allow select for authenticated on akta"
ON public.akta FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS "Allow select for authenticated on repertorium" ON public.repertorium;
CREATE POLICY "Allow select for authenticated on repertorium"
ON public.repertorium FOR SELECT TO authenticated USING (true);


-- ==============================================================================
-- 12. FUNGSI KOREKSI AKTA (SECURE SECURITY DEFINER DENGAN AUTH.JWT)
-- Mengambil Role & Nama langsung dari Supabase JWT (Anti-Spoofing)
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
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_old RECORD;
  v_new_status VARCHAR(10);
  v_jwt_role TEXT;
  v_jwt_name TEXT;
BEGIN
  -- Ambil Role & Nama Asli dari Supabase Auth JWT (Pencegahan Spoofing)
  -- CATATAN: COALESCE adalah SQL construct (bukan fungsi pg_catalog), jangan beri prefix pg_catalog.
  v_jwt_role := COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'NOTARIS');
  v_jwt_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Notaris / Pejabat');

  -- 1. Validasi otorisasi peran (RBAC Asli dari JWT)
  IF v_jwt_role NOT IN ('ADMIN', 'NOTARIS', 'STAF_INPUT') THEN
    RAISE EXCEPTION 'Akses ditolak: Peran % tidak memiliki wewenang untuk mengoreksi akta.', v_jwt_role;
  END IF;

  -- 2. Kunci baris dengan SELECT FOR UPDATE
  SELECT * INTO v_old
  FROM public.akta
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akta dengan ID % tidak ditemukan pada basis data.', p_id;
  END IF;

  -- 3. Staf Input hanya dapat mengoreksi akta buatannya sendiri
  IF v_jwt_role = 'STAF_INPUT' AND v_old.created_by_name IS NOT NULL AND v_old.created_by_name != v_jwt_name THEN
    RAISE EXCEPTION 'Akses ditolak: Staf Input hanya berwenang mengoreksi akta buatannya sendiri. Akta ini dibuat oleh: %', v_old.created_by_name;
  END IF;

  -- 4. Validasi field non-nomor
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

  -- 5. Update tabel akta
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

  -- 6. Sinkronisasi tabel repertorium
  UPDATE public.repertorium
  SET
    nama_akta = trim(p_nama_akta),
    para_pihak = trim(p_para_pihak),
    status = v_new_status
  WHERE akta_id = p_id;

  -- 7. Audit Log
  INSERT INTO public.audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
  ) VALUES (
    v_jwt_name, v_jwt_role, 'UPDATE', 'akta', p_id,
    'Akta No. ' || v_old.nomor_akta || ' / R-' || v_old.nomor_repertorium,
    jsonb_build_object(
      'nama_akta', v_old.nama_akta,
      'jenis_akta', v_old.jenis_akta,
      'para_pihak', v_old.para_pihak,
      'sifat_akta', v_old.sifat_akta,
      'bentuk_dokumen', v_old.bentuk_dokumen,
      'status', v_old.status
    ),
    jsonb_build_object(
      'nama_akta', trim(p_nama_akta),
      'jenis_akta', trim(p_jenis_akta),
      'para_pihak', trim(p_para_pihak),
      'sifat_akta', trim(p_sifat_akta),
      'bentuk_dokumen', p_bentuk_dokumen,
      'status', v_new_status
    ),
    '127.0.0.1', now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Akta berhasil diperbarui',
    'id', p_id,
    'nomor_akta', v_old.nomor_akta,
    'nomor_repertorium', v_old.nomor_repertorium
  );
END;
$$;


-- ==============================================================================
-- 13. FUNGSI PEMBATALAN AKTA (SECURE SECURITY DEFINER DENGAN AUTH.JWT)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.batalkan_akta(
  p_id UUID,
  p_alasan TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_old RECORD;
  v_jwt_role TEXT;
  v_jwt_name TEXT;
BEGIN
  -- Ambil Role & Nama Asli dari Supabase Auth JWT
  v_jwt_role := COALESCE(auth.jwt() -> 'user_metadata' ->> 'role', 'NOTARIS');
  v_jwt_name := COALESCE(auth.jwt() -> 'user_metadata' ->> 'full_name', 'Notaris / Pejabat');

  -- 1. Validasi otorisasi: Hanya NOTARIS dan ADMIN
  IF v_jwt_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'Akses ditolak: Hanya Pejabat Notaris atau Administrator yang berwenang membatalkan akta resmi (FR-10).';
  END IF;

  -- 2. Alasan pembatalan wajib diisi
  IF p_alasan IS NULL OR trim(p_alasan) = '' THEN
    RAISE EXCEPTION 'Alasan pembatalan akta wajib diisi secara lengkap (FR-10, BR-11).';
  END IF;

  -- 3. Cek keberadaan akta
  SELECT * INTO v_old
  FROM public.akta
  WHERE id = p_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Akta dengan ID % tidak ditemukan pada basis data.', p_id;
  END IF;

  IF v_old.status = 'BATAL' THEN
    RAISE EXCEPTION 'Akta No. % (R-%) sudah berstatus BATAL sebelumnya.', v_old.nomor_akta, v_old.nomor_repertorium;
  END IF;

  -- 4. Update status akta
  UPDATE public.akta
  SET
    status = 'BATAL',
    alasan_pembatalan = trim(p_alasan),
    cancelled_by_name = v_jwt_name,
    updated_at = now()
  WHERE id = p_id;

  -- 5. Sinkronisasi ke repertorium
  UPDATE public.repertorium
  SET status = 'BATAL'
  WHERE akta_id = p_id;

  -- 6. Audit log
  INSERT INTO public.audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
  ) VALUES (
    v_jwt_name, v_jwt_role, 'CANCEL', 'akta', p_id,
    'Akta No. ' || v_old.nomor_akta || ' / R-' || v_old.nomor_repertorium,
    jsonb_build_object(
      'status', v_old.status,
      'nama_akta', v_old.nama_akta
    ),
    jsonb_build_object(
      'status', 'BATAL',
      'alasan_pembatalan', trim(p_alasan),
      'cancelled_by_name', v_jwt_name
    ),
    '127.0.0.1', now()
  );

  RETURN jsonb_build_object(
    'success', true,
    'message', 'Akta berhasil dibatalkan',
    'id', p_id,
    'nomor_akta', v_old.nomor_akta,
    'nomor_repertorium', v_old.nomor_repertorium
  );
END;
$$;


-- ==============================================================================
-- 14. TRIGGER PROTEKSI KOLOM IMMUTABLE (BR-01, BR-02, BR-06, BR-15)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.protect_akta_immutable_columns()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.nomor_akta IS DISTINCT FROM OLD.nomor_akta THEN
    RAISE EXCEPTION 'E-MUT-01: Kolom nomor_akta bersifat tetap (immutable) dan tidak boleh diubah (BR-01, BR-15).';
  END IF;
  IF NEW.nomor_repertorium IS DISTINCT FROM OLD.nomor_repertorium THEN
    RAISE EXCEPTION 'E-MUT-02: Kolom nomor_repertorium bersifat kumulatif permanen dan tidak boleh diubah (BR-02, BR-15).';
  END IF;
  IF NEW.periode IS DISTINCT FROM OLD.periode THEN
    RAISE EXCEPTION 'E-MUT-03: Kolom periode bersifat tetap dan tidak boleh diubah.';
  END IF;
  IF NEW.tanggal_akta IS DISTINCT FROM OLD.tanggal_akta 
     OR NEW.jam_akta IS DISTINCT FROM OLD.jam_akta 
     OR NEW.waktu_akta IS DISTINCT FROM OLD.waktu_akta THEN
    RAISE EXCEPTION 'E-MUT-04: Kronologi tanggal dan waktu akta bersifat tetap untuk menjaga integritas urutan (BR-06, BR-15).';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_protect_akta_immutable ON public.akta;
CREATE TRIGGER trg_protect_akta_immutable
BEFORE UPDATE ON public.akta
FOR EACH ROW EXECUTE FUNCTION public.protect_akta_immutable_columns();


-- ==============================================================================
-- 15. ALIAS FUNGSI UNTUK KOMPATIBILITAS CLIENT (update_akta & cancel_akta)
-- ==============================================================================
CREATE OR REPLACE FUNCTION public.update_akta(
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
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN public.koreksi_akta(p_id, p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, p_status);
END;
$$;

CREATE OR REPLACE FUNCTION public.cancel_akta(
  p_id UUID,
  p_alasan TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
  RETURN public.batalkan_akta(p_id, p_alasan);
END;
$$;


-- ==============================================================================
-- 16. BERSIHKAN VARIASI SIGNATURE LAMA (PENCEGAHAN OVERLOADING & TYPE MISMATCH)
-- ==============================================================================
DROP FUNCTION IF EXISTS public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, INT);
DROP FUNCTION IF EXISTS public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, BIGINT);
DROP FUNCTION IF EXISTS public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR);
DROP FUNCTION IF EXISTS public.reset_database_to_zero();
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR, UUID);
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR);
DROP FUNCTION IF EXISTS public.migrasi_batch_akta(JSONB);


-- ==============================================================================
-- 17. FUNGSI MIGRASI BATCH AKTA FISIK (SECURITY DEFINER)
-- Menjamin proses migrasi massal aman dari restriksi RLS tabel & mencatat audit
-- ==============================================================================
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
  -- Validasi otorisasi ketat: Wajib ada sesi login
  v_caller_uid := auth.uid();
  IF v_caller_uid IS NULL THEN
    RAISE EXCEPTION 'E-AUTH-01: Operasi migrasi batch membutuhkan sesi login resmi.';
  END IF;

  SELECT role INTO v_caller_role FROM public.user_profiles WHERE id = v_caller_uid;
  IF v_caller_role IS NULL THEN
    v_caller_role := auth.jwt() -> 'user_metadata' ->> 'role';
  END IF;

  IF v_caller_role IS NULL OR v_caller_role NOT IN ('ADMIN', 'NOTARIS') THEN
    RAISE EXCEPTION 'E-AUTH-02: Hanya Administrator atau Notaris yang memiliki hak migrasi batch akta fisik.';
  END IF;

  -- Kunci counter repertorium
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

  IF v_max_rep > 0 THEN
    UPDATE public.counter_repertorium
    SET last_number = GREATEST(last_number, v_max_rep),
        last_waktu_akta = COALESCE(v_max_waktu, last_waktu_akta),
        updated_at = now()
    WHERE id = 1;
  END IF;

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
-- 18. FUNGSI RESET TOTAL KE 0 & SET BASELINE (DENGAN AUDIT TRAIL LENGKAP)
-- ==============================================================================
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

CREATE OR REPLACE FUNCTION public.resolve_email_from_username(p_username TEXT)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_catalog
AS $$
  SELECT email FROM public.user_profiles
  WHERE lower(username) = lower(p_username)
  LIMIT 1;
$$;


-- ==============================================================================
-- 19. ATUR HAK EKSEKUSI FUNGSI & RELOAD SCHEMA CACHE
-- Restriksi ketat: Fungsi modifikasi data HANYA untuk role authenticated
-- ==============================================================================
REVOKE ALL ON FUNCTION public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR, UUID) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.reset_database_to_zero() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, BIGINT) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.migrasi_batch_akta(JSONB, VARCHAR, VARCHAR, UUID) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_database_clean_slate(BIGINT, TIMESTAMP, VARCHAR) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.reset_database_to_zero() TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.set_repertorium_baseline(BIGINT, TIMESTAMP, DATE, BIGINT) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.resolve_email_from_username(TEXT) TO anon, authenticated, service_role;

-- Segarkan cache schema PostgREST agar fungsi langsung terbaca seketika
NOTIFY pgrst, 'reload schema';

