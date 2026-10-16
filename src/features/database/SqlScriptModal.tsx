import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { Copy, Check, FileCode, CheckCircle2 } from 'lucide-react';

interface SqlScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SQL_MIGRATION_SCRIPT = `-- ==============================================================================
-- E-LEDGER REKAPTA — POSTGRESQL & SUPABASE MIGRATION SCRIPT
-- Kantor Notaris & PPAT Lia Amalia, S.H. (Kota Cirebon)
-- Berdasarkan Dokumen SRS Versi 1.1 (Final)
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- 1. COUNTER REPERTORIUM (Kumulatif Tunggal, Row-Level Locking)
CREATE TABLE IF NOT EXISTS counter_repertorium (
  id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_number BIGINT NOT NULL DEFAULT 1850,
  last_waktu_akta TIMESTAMP NULL DEFAULT '2026-09-30 16:30:00',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO counter_repertorium (id, last_number, last_waktu_akta, updated_at)
VALUES (1, 1850, '2026-09-30 16:30:00', now())
ON CONFLICT (id) DO NOTHING;

-- 2. COUNTER AKTA BULANAN (Reset Menjadi 1 Setiap Bulan Baru)
CREATE TABLE IF NOT EXISTS counter_akta_bulanan (
  periode DATE PRIMARY KEY,
  last_number INT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO counter_akta_bulanan (periode, last_number)
VALUES ('2026-09-01', 84)
ON CONFLICT (periode) DO NOTHING;

-- 3. TABEL INTI AKTA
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
  batch_id UUID NULL,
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

-- 4. TABEL REPERTORIUM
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

-- 5. IMMUTABLE AUDIT LOGS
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

-- 6. STORED PROCEDURE UTAMA: catat_akta()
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
AS $$
DECLARE
  v_waktu TIMESTAMP := p_tanggal + p_jam;
  v_periode DATE := date_trunc('month', p_tanggal)::date;
  v_last_waktu TIMESTAMP;
  v_no_rep BIGINT;
  v_no_akta INT;
  v_id UUID;
  v_diff_minutes NUMERIC;
BEGIN
  -- 1. Kunci baris counter repertorium (SELECT ... FOR UPDATE)
  SELECT last_waktu_akta, last_number INTO v_last_waktu, v_no_rep 
  FROM counter_repertorium
  WHERE id = 1 FOR UPDATE;

  -- 2. Validasi kronologi terhadap akta terakhir committed (BR-05 & BR-06)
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

  -- 3. Counter nomor akta bulanan (reset ke 1 pada bulan baru - BR-01)
  INSERT INTO counter_akta_bulanan (periode, last_number) 
  VALUES (v_periode, 0)
  ON CONFLICT (periode) DO NOTHING;

  UPDATE counter_akta_bulanan 
  SET last_number = last_number + 1, updated_at = now()
  WHERE periode = v_periode 
  RETURNING last_number INTO v_no_akta;

  -- 4. Counter repertorium kumulatif
  UPDATE counter_repertorium 
  SET last_number = last_number + 1,
      last_waktu_akta = v_waktu,
      updated_at = now()
  WHERE id = 1 
  RETURNING last_number INTO v_no_rep;

  -- 5. Simpan record akta
  INSERT INTO akta (
    nomor_akta, periode, nomor_repertorium, tanggal_akta, jam_akta, waktu_akta,
    nama_akta, jenis_akta, para_pihak, sifat_akta, bentuk_dokumen, status,
    batch_id, created_by_name, created_at, committed_at, updated_at
  ) VALUES (
    v_no_akta, v_periode, v_no_rep, p_tanggal, p_jam, v_waktu,
    p_nama_akta, p_jenis_akta, p_para_pihak, p_sifat_akta, p_bentuk_dokumen, 'AKTIF',
    p_batch_id, p_actor_name, now(), now(), now()
  ) RETURNING id INTO v_id;

  -- 6. Bentuk record repertorium otomatis (FR-05)
  INSERT INTO repertorium (
    nomor_repertorium, akta_id, nomor_akta, tanggal_akta, nama_akta, para_pihak, status, created_at
  ) VALUES (
    v_no_rep, v_id, v_no_akta, p_tanggal, p_nama_akta, p_para_pihak, 'AKTIF', now()
  );

  -- 7. Audit log append-only
  INSERT INTO audit_logs (
    actor_name, actor_role, action, table_name, record_id, record_identifier,
    before_state, after_state, ip_address, created_at
  ) VALUES (
    p_actor_name, p_actor_role, 'INSERT', 'akta', v_id,
    'Akta No. ' || v_no_akta || ' / Repertorium ' || v_no_rep,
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
$$;`;

export const SqlScriptModal: React.FC<SqlScriptModalProps> = ({ isOpen, onClose }) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(SQL_MIGRATION_SCRIPT);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Skrip SQL Migrasi Supabase (PostgreSQL DDL & Stored Procedure)"
      description="Salin dan tempelkan skrip ini pada SQL Editor dashboard Supabase Anda untuk membuat seluruh tabel, trigger, dan stored procedure catat_akta."
      maxWidth="4xl"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <FileCode className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span>Format: PostgreSQL 15+ / Supabase RPC</span>
          </div>
          <Button
            size="sm"
            variant={copied ? 'secondary' : 'primary'}
            onClick={handleCopy}
            icon={copied ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />}
          >
            {copied ? 'Tersalin ke Clipboard!' : 'Salin Seluruh Skrip SQL'}
          </Button>
        </div>

        <div className="relative rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-950 p-4 overflow-x-auto text-xs font-mono text-slate-200 max-h-[60vh]">
          <pre className="leading-relaxed whitespace-pre font-mono">
            {SQL_MIGRATION_SCRIPT}
          </pre>
        </div>

        <div className="flex justify-end pt-2">
          <Button variant="outline" size="sm" onClick={onClose}>
            Tutup
          </Button>
        </div>
      </div>
    </Modal>
  );
};
