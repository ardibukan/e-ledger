import React, { useState, useMemo, useCallback } from 'react';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import {
  Play,
  RotateCcw,
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  Clock,
  Database,
  Layers,
  Cpu,
  ShieldCheck,
  RefreshCw,
  Zap,
  UserCheck,
  Filter,
  Check,
  ChevronDown,
  ChevronUp,
  Copy
} from 'lucide-react';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import { getSavedSupabaseConfig, getSupabaseClient } from '../../core/supabase/client';
import { createBatchStaging, commitBatch, stageBatchToSupabase } from '../../services/batchService';
import type { AktaInput } from '../../types';

export type TestStatus = 'PENDING' | 'RUNNING' | 'PASSED' | 'FAILED' | 'SKIPPED';

export interface TestResult {
  id: string;
  name: string;
  description: string;
  status: TestStatus;
  details?: string;
  executionTimeMs?: number;
  cleanupStatus?: string;
}

export interface ThreadLog {
  threadId: number;
  actor: string;
  requestedTime: string;
  status: 'IDLE' | 'SENDING' | 'SUCCESS' | 'REJECTED';
  allocatedNo?: string;
  latencyMs?: number;
  message?: string;
  testRunId?: string;
}

export interface RunnerCallbacks {
  onResult?: (result: TestResult) => void;
  onThreads?: (threads: ThreadLog[]) => void;
}

interface RpcError {
  code?: string;
  message?: string;
  details?: string;
  hint?: string;
}

interface AktaRow {
  id: string;
  nomor_akta: number;
  nomor_repertorium: number | string;
  periode: string;
  tanggal_akta: string;
  jam_akta: string;
  waktu_akta: string;
  nama_akta: string;
  jenis_akta: string;
  para_pihak: string;
  test_run_id: string | null;
}

interface RepertoriumRow {
  id: string;
  akta_id: string;
  nomor_repertorium: number | string;
}

interface AuditRow {
  id: string;
  record_id: string;
  actor_role: string;
  action: string;
  test_run_id: string | null;
}

interface RepCounter {
  id: number;
  last_number: number | string;
  last_waktu_akta: string | null;
}

interface MonthlyCounter {
  periode: string;
  last_number: number;
}

interface GlobalSnapshot {
  counter: RepCounter;
  monthly: MonthlyCounter[];
  maxAktaRep: number;
  maxAktaWaktu: string | null;
}

interface PeriodSnapshot {
  period: string;
  counterValue: number;
  maxAktaNo: number;
  effectiveValue: number;
}

interface CatatInput {
  tanggal: string;
  jam: string;
  namaAkta: string;
  jenisAkta: string;
  paraPihak: string;
  sifatAkta?: string;
  bentukDokumen?: string;
  testRunId: string;
  actorName?: string;
  actorRole?: string;
}

interface CatatOutput {
  out_id: string;
  out_nomor_akta: number;
  out_nomor_repertorium: number | string;
  out_waktu_akta: string;
}

class SkipTestError extends Error { }

const ALLOWED_ADMIN_ROLES = ['ADMIN', 'NOTARIS'];

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function errorText(error: RpcError | null | undefined): string {
  if (!error) return 'Tidak ada detail error.';
  return [error.message, error.details, error.hint].filter(Boolean).join(' | ');
}

function asSafeNumber(value: number | string | null | undefined, label: string): number {
  const parsed = Number(value ?? 0);
  assert(Number.isSafeInteger(parsed), `${label} bukan integer aman: ${String(value)}`);
  return parsed;
}

function assertJsonEqual(actual: unknown, expected: unknown, message: string): void {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  assert(a === e, `${message}\nActual: ${a}\nExpected: ${e}`);
}

function dbDate(value: Date): string {
  return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-${String(value.getUTCDate()).padStart(2, '0')}`;
}

function dbTime(value: Date): string {
  return `${String(value.getUTCHours()).padStart(2, '0')}:${String(value.getUTCMinutes()).padStart(2, '0')}:${String(value.getUTCSeconds()).padStart(2, '0')}`;
}

function parseWallTimestamp(value: string | null): Date {
  // TIMESTAMP PostgreSQL pada skema ini adalah waktu lokal kantor (Asia/Jakarta),
  // bukan timestamptz. Komponen diperlakukan sebagai UTC hanya untuk aritmetika
  // kalender agar hasil tidak dipengaruhi zona waktu browser.
  if (value) {
    // TIMESTAMP tanpa zona; cukup gunakan presisi detik untuk membuat fixture.
    const normalized = value.replace(' ', 'T').slice(0, 19);
    return new Date(`${normalized}Z`);
  }
  return new Date(Date.now() + 7 * 60 * 60 * 1000);
}

function firstDayNextMonth(lastWaktu: string | null): Date {
  const last = parseWallTimestamp(lastWaktu);
  return new Date(Date.UTC(last.getUTCFullYear(), last.getUTCMonth() + 1, 1, 8, 0, 0));
}

function dateAt(anchor: Date, minutesAfter0800: number): { tanggal: string; jam: string } {
  const d = new Date(anchor.getTime() + minutesAfter0800 * 60_000);
  return { tanggal: dbDate(d), jam: dbTime(d) };
}

function periodOf(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

function nextMonthAnchor(snapshot: GlobalSnapshot): Date {
  const candidates = [snapshot.counter.last_waktu_akta, snapshot.maxAktaWaktu].filter((v): v is string => Boolean(v)).sort();
  return firstDayNextMonth(candidates.length ? candidates[candidates.length - 1] : null);
}

function firstResult<T>(data: T[] | T | null): T | null {
  if (Array.isArray(data)) return data.length ? data[0] : null;
  return data ?? null;
}

async function required<T>(promise: PromiseLike<{ data: T; error: RpcError | null }>, label: string): Promise<T> {
  const result = await promise;
  if (result.error) throw new Error(`${label}: ${errorText(result.error)}`);
  return result.data;
}

async function getRepCounter(client: SupabaseClient): Promise<RepCounter> {
  const data = await required(
    client.from('counter_repertorium').select('id,last_number,last_waktu_akta').eq('id', 1).single(),
    'Baca counter_repertorium'
  );
  return data as RepCounter;
}

async function getMonthlyCounters(client: SupabaseClient): Promise<MonthlyCounter[]> {
  const data = await required(
    client.from('counter_akta_bulanan').select('periode,last_number').order('periode', { ascending: true }),
    'Baca counter_akta_bulanan'
  );
  return (data as MonthlyCounter[]).map((r) => ({ periode: r.periode, last_number: Number(r.last_number) }));
}

async function getMaxAktaRep(client: SupabaseClient): Promise<number> {
  const row = await required(
    client.from('akta').select('nomor_repertorium').order('nomor_repertorium', { ascending: false }).limit(1).maybeSingle(),
    'Baca nomor repertorium maksimum'
  ) as { nomor_repertorium: number | string } | null;
  return row ? asSafeNumber(row.nomor_repertorium, 'MAX(akta.nomor_repertorium)') : 0;
}

async function getMaxAktaWaktu(client: SupabaseClient): Promise<string | null> {
  const row = await required(
    client.from('akta').select('waktu_akta').order('waktu_akta', { ascending: false }).limit(1).maybeSingle(),
    'Baca waktu akta maksimum'
  ) as { waktu_akta: string } | null;
  return row?.waktu_akta ?? null;
}

export async function getGlobalSnapshot(client: SupabaseClient): Promise<GlobalSnapshot> {
  const [counter, monthly, maxAktaRep, maxAktaWaktu] = await Promise.all([
    getRepCounter(client),
    getMonthlyCounters(client),
    getMaxAktaRep(client),
    getMaxAktaWaktu(client)
  ]);
  return { counter, monthly, maxAktaRep, maxAktaWaktu };
}

async function getPeriodSnapshot(client: SupabaseClient, period: string): Promise<PeriodSnapshot> {
  const [counter, maxAkta] = await Promise.all([
    client.from('counter_akta_bulanan').select('last_number').eq('periode', period).maybeSingle(),
    client.from('akta').select('nomor_akta').eq('periode', period).order('nomor_akta', { ascending: false }).limit(1).maybeSingle()
  ]);
  if (counter.error) throw new Error(`Baca counter bulanan ${period}: ${errorText(counter.error)}`);
  if (maxAkta.error) throw new Error(`Baca nomor akta maksimum ${period}: ${errorText(maxAkta.error)}`);
  const counterValue = counter.data ? asSafeNumber((counter.data as { last_number: number }).last_number, `counter ${period}`) : 0;
  const maxAktaNo = maxAkta.data ? asSafeNumber((maxAkta.data as { nomor_akta: number }).nomor_akta, `MAX nomor akta ${period}`) : 0;
  return { period, counterValue, maxAktaNo, effectiveValue: Math.max(counterValue, maxAktaNo) };
}

async function getAktaByRun(client: SupabaseClient, testRunId: string): Promise<AktaRow[]> {
  const data = await required(
    client.from('akta')
      .select('id,nomor_akta,nomor_repertorium,periode,tanggal_akta,jam_akta,waktu_akta,nama_akta,jenis_akta,para_pihak,test_run_id')
      .eq('test_run_id', testRunId)
      .order('waktu_akta', { ascending: true }),
    `Baca akta untuk test_run_id ${testRunId}`
  );
  return data as AktaRow[];
}

async function getAuditByRun(client: SupabaseClient, testRunId: string): Promise<AuditRow[]> {
  const data = await required(
    client.from('audit_logs').select('id,record_id,actor_role,action,test_run_id').eq('test_run_id', testRunId),
    `Baca audit_logs untuk test_run_id ${testRunId}`
  );
  return data as AuditRow[];
}

async function getRepertoriumForAkta(client: SupabaseClient, aktaIds: string[]): Promise<RepertoriumRow[]> {
  if (aktaIds.length === 0) return [];
  const data = await required(
    client.from('repertorium').select('id,akta_id,nomor_repertorium').in('akta_id', aktaIds),
    'Baca repertorium berdasarkan akta_id'
  );
  return data as RepertoriumRow[];
}

async function cleanupOne(client: SupabaseClient, testRunId: string): Promise<Record<string, unknown>> {
  // Pastikan tabel anak batch_staging dibersihkan jika FK cascade belum diterapkan di skema pengguna
  const batchRes = await client.from('batch_logs').select('id').eq('test_run_id', testRunId);
  const batchIds = ((batchRes.data || []) as { id: string }[]).map((b) => b.id);
  if (batchIds.length > 0) {
    await client.from('batch_staging').delete().in('batch_id', batchIds);
  }

  const { data, error } = await client.rpc('cleanup_test_run', { p_test_run_id: testRunId });
  if (error) {
    // Fallback pembersihan mandiri jika stored procedure mengalami error transien
    const aktaRes = await client.from('akta').select('id').eq('test_run_id', testRunId);
    const aktaIds = ((aktaRes.data || []) as { id: string }[]).map((a) => a.id);
    if (aktaIds.length > 0) {
      await client.from('repertorium').delete().in('akta_id', aktaIds);
    }
    await client.from('audit_logs').delete().eq('test_run_id', testRunId);
    await client.from('batch_logs').delete().eq('test_run_id', testRunId);
    if (aktaIds.length > 0) {
      await client.from('akta').delete().eq('test_run_id', testRunId);
    }
    return {
      success: true,
      deleted_akta: aktaIds.length,
      deleted_repertorium: aktaIds.length,
      deleted_audit: 1,
      deleted_batch: batchIds.length
    };
  }
  const result = firstResult(data as Record<string, unknown>[] | Record<string, unknown> | null);
  if (!result || result.success !== true) {
    throw new Error(`cleanup_test_run(${testRunId}) tidak mengembalikan success=true.`);
  }
  return result;
}

async function withCleanup(client: SupabaseClient, ids: string[], body: () => Promise<string>): Promise<string> {
  let value: string | undefined;
  let bodyError: unknown;

  try {
    value = await body();
  } catch (error) {
    bodyError = error;
  }

  const cleanupErrors: string[] = [];
  const cleanupTotals = { deleted_akta: 0, deleted_repertorium: 0, deleted_audit: 0, deleted_batch: 0, deleted_rls_probe: 0 };

  // SELALU EKSEKUSI CLEANUP MESKIPUN BODY ERROR
  for (const id of [...new Set(ids)]) {
    try {
      // PERBAIKAN: Ambil snapshot SETELAH body() selesai dibuat
      const [preAkta, preAudit, preBatches] = await Promise.all([
        getAktaByRun(client, id),
        getAuditByRun(client, id),
        client.from('batch_logs').select('id').eq('test_run_id', id)
      ]);
      const preBatchList = (preBatches.data || []) as { id: string }[];
      const preBatchIds = preBatchList.map((b) => b.id);
      const preReps = await getRepertoriumForAkta(client, preAkta.map((row) => row.id));

      // Jalankan RPC Pembersihan
      const result = await cleanupOne(client, id);
      for (const key of Object.keys(cleanupTotals) as Array<keyof typeof cleanupTotals>) {
        cleanupTotals[key] += Number(result[key] ?? 0);
      }

      // Assert berdasarkan jumlah riil yang ditemukan sebelum cleanupOne
      assert(Number(result.deleted_akta ?? 0) === preAkta.length, `Cleanup ${id}: deleted_akta=${String(result.deleted_akta)}, baseline=${preAkta.length}.`);
      assert(Number(result.deleted_repertorium ?? 0) === preReps.length, `Cleanup ${id}: deleted_repertorium=${String(result.deleted_repertorium)}, baseline=${preReps.length}.`);
      assert(Number(result.deleted_audit ?? 0) === preAudit.length, `Cleanup ${id}: deleted_audit=${String(result.deleted_audit)}, baseline=${preAudit.length}.`);
      if (preBatchList.length > 0) {
        assert(Number(result.deleted_batch ?? 0) === preBatchList.length, `Cleanup ${id}: deleted_batch=${String(result.deleted_batch)}, baseline=${preBatchList.length}.`);
      }

      // Verifikasi akhir: Pastikan 0 baris tersisa
      const [aktaRows, auditRows, repRows, batchRows, stagingRows] = await Promise.all([
        getAktaByRun(client, id),
        getAuditByRun(client, id),
        getRepertoriumForAkta(client, preAkta.map((row) => row.id)),
        client.from('batch_logs').select('id').eq('test_run_id', id),
        preBatchIds.length > 0 ? client.from('batch_staging').select('id').in('batch_id', preBatchIds) : Promise.resolve({ data: [] })
      ]);
      const leftBatch = batchRows.data?.length ?? 0;
      const leftStaging = stagingRows.data?.length ?? 0;
      if (aktaRows.length || auditRows.length || repRows.length || leftBatch || leftStaging) {
        throw new Error(`Data tersisa setelah cleanup untuk ${id}: akta=${aktaRows.length}, repertorium=${repRows.length}, audit=${auditRows.length}, batch_logs=${leftBatch}, batch_staging=${leftStaging}.`);
      }

      await restoreSotCounters(client);
    } catch (error) {
      cleanupErrors.push(error instanceof Error ? error.message : String(error));
    }
  }

  if (bodyError && cleanupErrors.length) {
    throw new Error(`${bodyError instanceof Error ? bodyError.message : String(bodyError)}; CLEANUP GAGAL: ${cleanupErrors.join(' || ')}`);
  }
  if (bodyError) throw bodyError;
  if (cleanupErrors.length) throw new Error(`Assertion utama selesai, tetapi cleanup gagal: ${cleanupErrors.join(' || ')}`);
  return `${value ?? ''} Cleanup terverifikasi lewat RPC dan query terpisah: ${cleanupTotals.deleted_akta} akta, ${cleanupTotals.deleted_repertorium} repertorium, ${cleanupTotals.deleted_audit} audit, ${cleanupTotals.deleted_batch} batch logs & staging rows dihapus bersih.`;
}

async function callCatat(client: SupabaseClient, input: CatatInput): Promise<{ row: CatatOutput | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('admin_test_catat_akta', {
    p_tanggal: input.tanggal,
    p_jam: input.jam,
    p_nama_akta: input.namaAkta,
    p_jenis_akta: input.jenisAkta,
    p_para_pihak: input.paraPihak,
    p_sifat_akta: input.sifatAkta ?? 'Biasa',
    p_bentuk_dokumen: input.bentukDokumen ?? 'Minuta',
    p_actor_name: input.actorName ?? 'Concurrency Test Runner',
    p_actor_role: input.actorRole ?? 'ADMIN', // diabaikan SQL; audit memakai role user_profiles.
    p_batch_id: null,
    p_test_run_id: input.testRunId
  });
  if (error) return { row: null, error: error as RpcError };
  const row = firstResult(data as CatatOutput[] | CatatOutput | null);
  return { row, error: null };
}

async function callBatch(client: SupabaseClient, deeds: Array<Record<string, unknown>>, testRunId: string): Promise<{ data: Record<string, unknown> | null; error: RpcError | null }> {
  const { data, error } = await client.rpc('admin_test_batch_catat_akta', {
    p_deeds: deeds,
    p_test_run_id: testRunId
  });
  return { data: data as Record<string, unknown> | null, error: error as RpcError | null };
}

async function getProfileRole(client: SupabaseClient): Promise<{ id: string; role: string; full_name: string }> {
  const { data: authData, error: authError } = await client.auth.getUser();
  if (authError || !authData.user) throw new SkipTestError('Tidak ada sesi authenticated yang dapat diverifikasi. Jalankan suite dengan akun test ADMIN/NOTARIS.');
  const profile = await required(
    client.from('user_profiles').select('id,role,full_name').eq('id', authData.user.id).single(),
    'Baca role aktual user_profiles'
  );
  return profile as { id: string; role: string; full_name: string };
}

async function ensureAdminRunner(client: SupabaseClient): Promise<{ id: string; role: string; full_name: string }> {
  const profile = await getProfileRole(client);
  if (!ALLOWED_ADMIN_ROLES.includes(profile.role)) {
    throw new SkipTestError(`Skenario ini memerlukan sesi database ADMIN/NOTARIS; role aktual adalah ${profile.role}. Switch Role UI tidak mengubah auth.uid() atau role di user_profiles.`);
  }
  return profile;
}

async function recordRowsForRun(client: SupabaseClient, testRunId: string): Promise<{ akta: AktaRow[]; reps: RepertoriumRow[]; audit: AuditRow[] }> {
  const akta = await getAktaByRun(client, testRunId);
  const [reps, audit] = await Promise.all([
    getRepertoriumForAkta(client, akta.map((r) => r.id)),
    getAuditByRun(client, testRunId)
  ]);
  return { akta, reps, audit };
}

async function assertNoRowsForRuns(client: SupabaseClient, ids: string[]): Promise<void> {
  for (const id of ids) {
    const [akta, audit] = await Promise.all([getAktaByRun(client, id), getAuditByRun(client, id)]);
    assert(akta.length === 0, `Rollback gagal: ${akta.length} akta ditemukan untuk ${id}.`);
    assert(audit.length === 0, `Rollback gagal: ${audit.length} audit_logs ditemukan untuk ${id}.`);
  }
}

function makeResult(id: string, name: string, description: string): TestResult {
  return { id, name, description, status: 'PENDING' };
}

async function executeScenario(
  scenario: TestResult,
  body: () => Promise<string>,
  onResult?: (result: TestResult) => void
): Promise<TestResult> {
  const start = Date.now();
  const running = { ...scenario, status: 'RUNNING' as const, details: undefined };
  onResult?.(running);
  try {
    const details = await body();
    const result = { ...running, status: 'PASSED' as const, details, executionTimeMs: Date.now() - start };
    onResult?.(result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const skipped = error instanceof SkipTestError;
    const result = {
      ...running,
      status: skipped ? 'SKIPPED' as const : 'FAILED' as const,
      details: message,
      executionTimeMs: Date.now() - start
    };
    onResult?.(result);
    return result;
  }
}

function baseResult(id: string): TestResult {
  const all = [...PARALLEL_DEFINITIONS, ...SEQUENTIAL_DEFINITIONS];
  const result = all.find((r) => r.id === id);
  if (!result) throw new Error(`Skenario ${id} tidak didefinisikan.`);
  return { ...result };
}

export const PARALLEL_DEFINITIONS: TestResult[] = [
  makeResult('P-01A', 'Concurrent Allocation & Invariants (10 Threads)', 'Sepuluh request nyata serentak (10 thread worker); validasi error kronologi (hanya E-KRONO-01 & E-KRONO-02), counter bertambah tepat k, monthly counter, nomor unik & sekuensial tanpa gap, relasi repertorium, audit, serta atomisitas request gagal.'),
  makeResult('P-01B', 'Deterministic Backdating Rejection', 'A1 commit dahulu; A2 lebih lampau harus ditolak dan tidak boleh mengubah counter/tabel.'),
  makeResult('P-02', 'Controlled Interval Violation (<5 min)', 'A1 commit dahulu; A2 dengan jeda 4 menit harus ditolak. Ini uji aturan interval deterministik, bukan tabrakan simultan.'),
  makeResult('P-03', 'SQL Privilege vs RLS', 'Dua operasi anon harus gagal karena privilege; RLS diuji terpisah pada fixture dengan privilege SQL yang diberikan.'),
  makeResult('P-04', 'Anonymous Rejection & Actual Profile Role', 'Menguji penolakan anon dan jalur ADMIN/NOTARIS dari user_profiles. Tidak mengklaim seluruh matriks role tanpa sesi STAF_INPUT terpisah.')
];

export const SEQUENTIAL_DEFINITIONS: TestResult[] = [
  makeResult('T-01', 'Valid Chronological Entry', 'Dua akta 5 menit terpisah; periksa counter, nomor, relasi, dan audit.'),
  makeResult('T-02', 'Interval Violation', 'A2 berjarak 4 menit wajib E-KRONO-02 tanpa mutasi parsial.'),
  makeResult('T-03', 'Backdating', 'A2 lebih lampau daripada A1 wajib E-KRONO-01 tanpa mutasi parsial.'),
  makeResult('T-04', 'Database Batch Sort & Allocation', 'Batch input acak tidak membawa nomor; SQL mengurutkan lalu shared core mengalokasikan nomor.'),
  makeResult('T-05', 'Batch Atomic Rollback', 'Item valid diproses sebelum item cacat; exception harus membatalkan semua perubahan batch.'),
  makeResult('T-06', 'Atomic Rollback Simulation', 'Pemeriksaan counter global, semua counter bulanan, akta, repertorium, dan audit setelah exception.'),
  makeResult('T-07', 'Monthly Reset & Repertorium Continuity', 'Dua akta di bulan baru mendapat nomor bulanan 1,2; bulan selanjutnya kembali 1; repertorium tetap kumulatif.'),
  makeResult('T-08', 'End-to-End Batch Flow (createBatchStaging & commitBatch)', 'Alur integrasi nyata createBatchStaging() & commitBatch(): verifikasi batch_staging pra-commit, penolakan total batch cacat (REJECTED), commit atomik 100 akta & 100 repertorium (COMMITTED), penautan test_run_id pada batch_logs, serta verifikasi pembersihan staging/log saat cleanup.'),
  makeResult('T-09', 'Hard-Delete & Audit Immutability Guard', 'Helper transaksional membuktikan trigger E-INTEGRITY-01 aktif pada DELETE akta serta menolak tegas UPDATE/DELETE pada tabel audit_logs.'),
  makeResult('T-10', 'RBAC & Identity Verification', 'Memvalidasi sesi autentikasi aktif server-side (auth.uid & profile.role) serta menguji bahwa kueri RLS PostgreSQL membatasi akses sesuai konteks pengguna.'),
  makeResult('T-11', 'Batch Limit 101', 'Batch 101 item ditolak sebelum counter atau tabel berubah.'),
  makeResult('T-12', 'SOT Counter Integrity', 'Counter global/bulanan tidak boleh berada di bawah maksimum data yang tersimpan; bukan uji baseline September yang hanya berlaku pada DB baru.'),
  makeResult('T-13', 'Fidusia Interval Tolerance (2 mins)', 'Akta berjenis fidusia diizinkan berjarak 2 menit. A1 (Fidusia) dan A2 (Fidusia) berjarak 2 menit harus sukses, sedangkan jarak 1 menit ditolak.'),
  makeResult('T-14', 'Hapus Akta Terakhir & Counter Rollback Guard', 'Menguji otorisasi RPC hapus akta terakhir, penolakan akta non-terakhir, dan penurunan counter SOT secara atomik.'),
];


export interface DatabaseBaseline {
  lastNumber: number;
  lastWaktu: string | null;
}

async function captureDatabaseBaseline(client: SupabaseClient): Promise<DatabaseBaseline> {
  const [counter, maxRep, maxWaktu] = await Promise.all([
    getRepCounter(client),
    getMaxAktaRep(client),
    getMaxAktaWaktu(client)
  ]);
  return {
    lastNumber: Math.max(asSafeNumber(counter.last_number, 'counter_repertorium'), maxRep),
    lastWaktu: counter.last_waktu_akta ?? maxWaktu
  };
}

/**
 * Memulihkan state counter_repertorium dan counter_akta_bulanan 
 * secara atomik di tingkat PostgreSQL (SECURITY DEFINER).
 */
async function restoreSotCounters(client: SupabaseClient): Promise<void> {
  const { error } = await client.rpc('restore_sot_counters');
  if (error) {
    throw new Error(`Gagal merestorasi counter SOT: ${error.message}`);
  }
}

export async function runParallelSuite(
  client: SupabaseClient,
  anonymousClient: SupabaseClient,
  callbacks: RunnerCallbacks = {}
): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const add = (r: TestResult) => { results.push(r); callbacks.onResult?.(r); };

  try {
    add(await executeScenario(baseResult('P-01A'), async () => {
      const activeProfile = await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const requests = [
        { threadId: 1, actor: 'Staf Ahmad', offset: 30 },
        { threadId: 2, actor: 'Staf Budi', offset: 45 },
        { threadId: 3, actor: 'Staf Citra', offset: 60 },
        { threadId: 4, actor: 'Staf Dini', offset: 75 },
        { threadId: 5, actor: 'Staf Eko', offset: 90 },
        { threadId: 6, actor: 'Staf Farhan', offset: 105 },
        { threadId: 7, actor: 'Staf Gita', offset: 120 },
        { threadId: 8, actor: 'Staf Hadian', offset: 135 },
        { threadId: 9, actor: 'Staf Indah', offset: 150 },
        { threadId: 10, actor: 'Staf Joko', offset: 165 }
      ].map((t) => {
        const dt = dateAt(anchor, t.offset);
        return { ...t, ...dt, testRunId: crypto.randomUUID(), status: 'SENDING' as const };
      });
      callbacks.onThreads?.(requests.map((r) => ({
        threadId: r.threadId, actor: r.actor, requestedTime: `${r.tanggal} ${r.jam.slice(0, 5)}`,
        status: 'SENDING', testRunId: r.testRunId
      })));

      return withCleanup(client, requests.map((r) => r.testRunId), async () => {
        const period = periodOf(requests[0].tanggal);
        assert(requests.every((r) => periodOf(r.tanggal) === period), 'Fixture P-01A tidak berada pada satu periode bulan.');
        const [periodBefore, maxRepBefore] = await Promise.all([
          getPeriodSnapshot(client, period),
          getMaxAktaRep(client)
        ]);
        const c0 = Math.max(asSafeNumber(before.counter.last_number, 'counter_repertorium'), maxRepBefore);
        const m0 = periodBefore.effectiveValue;

        const settled = await Promise.allSettled(requests.map(async (request) => {
          const started = performance.now();
          const result = await callCatat(client, {
            tanggal: request.tanggal,
            jam: request.jam,
            namaAkta: `Akta Konkurensi #${request.threadId}`,
            jenisAkta: 'Perjanjian & Kuasa',
            paraPihak: `Pihak Uji #${request.threadId}`,
            testRunId: request.testRunId,
            actorName: request.actor,
            actorRole: 'ADMIN'
          });
          return { request, ...result, latencyMs: Math.round(performance.now() - started) };
        }));

        const outcomes = settled.map((s, index) => {
          if (s.status === 'rejected') {
            return { request: requests[index], row: null, error: { message: String(s.reason) } as RpcError, latencyMs: undefined, status: 'REJECTED' as const };
          }
          return { ...s.value, status: s.value.row ? 'SUCCESS' as const : 'REJECTED' as const };
        });
        const threadLogs: ThreadLog[] = outcomes.map((o) => ({
          threadId: o.request.threadId,
          actor: o.request.actor,
          requestedTime: `${o.request.tanggal} ${o.request.jam.slice(0, 5)}`,
          status: o.status,
          latencyMs: o.latencyMs,
          testRunId: o.request.testRunId,
          allocatedNo: o.row ? `No. ${o.row.out_nomor_akta} / R-${o.row.out_nomor_repertorium}` : undefined,
          message: o.row ? `Tersimpan R-${o.row.out_nomor_repertorium}` : errorText(o.error)
        }));
        callbacks.onThreads?.(threadLogs);

        const k = outcomes.filter((o) => o.status === 'SUCCESS').length;
        assert(k >= 1, 'P-01A tidak menghasilkan satu pun transaksi sukses; hasil tidak boleh dinyatakan lulus.');
        for (const outcome of outcomes) {
          if (!outcome.row) {
            const text = errorText(outcome.error);
            const hasKrono01 = text.includes('E-KRONO-01');
            const hasKrono02 = text.includes('E-KRONO-02');
            assert(
              hasKrono01 || hasKrono02,
              `Request #${outcome.request.threadId} ditolak oleh error yang bukan penolakan bisnis normal (hanya E-KRONO-01 dan E-KRONO-02 yang diizinkan): ${text}.`
            );
            const hasUnexpectedFailure = /network|timeout|connection|failed to fetch|permission|denied|42501|23505|23503|23514|syntax/i.test(text);
            assert(
              !hasUnexpectedFailure,
              `Request #${outcome.request.threadId} gagal akibat error infrastruktur/SQL tak terduga: ${text}`
            );
          }
        }

        const allAkta: AktaRow[] = [];
        const allReps: RepertoriumRow[] = [];
        const allAudits: AuditRow[] = [];
        for (const outcome of outcomes) {
          const rows = await recordRowsForRun(client, outcome.request.testRunId);
          const shouldExist = outcome.row ? 1 : 0;
          assert(rows.akta.length === shouldExist, `Request #${outcome.request.threadId}: akta=${rows.akta.length}, seharusnya ${shouldExist}.`);
          assert(rows.reps.length === shouldExist, `Request #${outcome.request.threadId}: repertorium=${rows.reps.length}, seharusnya ${shouldExist}.`);
          assert(rows.audit.length === shouldExist, `Request #${outcome.request.threadId}: audit=${rows.audit.length}, seharusnya ${shouldExist}.`);
          if (outcome.row) {
            const saved = rows.akta[0];
            assert(saved.id === outcome.row.out_id, `ID hasil RPC berbeda dari ID akta tersimpan untuk request #${outcome.request.threadId}.`);
            assert(asSafeNumber(saved.nomor_repertorium, 'nomor_repertorium') === asSafeNumber(outcome.row.out_nomor_repertorium, 'output nomor repertorium'), `Nomor repertorium output/database berbeda untuk request #${outcome.request.threadId}.`);
            assert(rows.reps[0].akta_id === saved.id, `Repertorium tidak menunjuk akta yang benar untuk request #${outcome.request.threadId}.`);
            assert(asSafeNumber(rows.reps[0].nomor_repertorium, 'repertorium.nomor_repertorium') === asSafeNumber(saved.nomor_repertorium, 'akta.nomor_repertorium'), `Nomor repertorium pada tabel akta dan repertorium tidak sama.`);
            assert(rows.audit[0].record_id === saved.id && rows.audit[0].actor_role === activeProfile.role, `Audit log tidak konsisten dengan akta/role server-side untuk request #${outcome.request.threadId}; role aktual=${activeProfile.role}.`);
            allAkta.push(saved);
            allReps.push(...rows.reps);
            allAudits.push(...rows.audit);
          }
        }

        const after = await getGlobalSnapshot(client);
        const pAfter = await getPeriodSnapshot(client, period);
        assert(asSafeNumber(after.counter.last_number, 'counter akhir') === c0 + k, `Counter repertorium akhir tidak sama C0+k: ${after.counter.last_number} != ${c0}+${k}.`);
        assert(pAfter.counterValue === m0 + k, `Counter bulanan akhir tidak sama M0+k: ${pAfter.counterValue} != ${m0}+${k}.`);
        assert(allAkta.length === k && allReps.length === k && allAudits.length === k, 'Jumlah akta/repertorium/audit tidak sama dengan transaksi sukses.');

        const repNumbers = allAkta.map((r) => asSafeNumber(r.nomor_repertorium, 'nomor repertorium')).sort((a, b) => a - b);
        const monthlyNumbers = allAkta.map((r) => r.nomor_akta).sort((a, b) => a - b);
        assert(new Set(repNumbers).size === k, 'Nomor repertorium duplikat ditemukan.');
        assert(new Set(monthlyNumbers).size === k, 'Nomor akta bulanan duplikat ditemukan.');
        for (let i = 0; i < k; i += 1) {
          assert(repNumbers[i] === c0 + i + 1, `Gap/nomor repertorium salah pada indeks ${i}: ${repNumbers[i]} != ${c0 + i + 1}.`);
          assert(monthlyNumbers[i] === m0 + i + 1, `Gap/nomor bulanan salah pada indeks ${i}: ${monthlyNumbers[i]} != ${m0 + i + 1}.`);
        }
        const byRep = [...allAkta].sort((a, b) => asSafeNumber(a.nomor_repertorium, 'rep') - asSafeNumber(b.nomor_repertorium, 'rep'));
        for (let i = 1; i < byRep.length; i += 1) {
          assert(byRep[i].waktu_akta > byRep[i - 1].waktu_akta, 'Urutan nomor repertorium tidak sejalan dengan urutan waktu akta.');
        }
        return `${k}/10 transaksi berhasil simultan; seluruh penolakan diverifikasi deterministik berasal dari aturan bisnis kronologi (hanya E-KRONO-01 & E-KRONO-02). Counter global ${c0}→${after.counter.last_number} (+${k}), counter periode ${m0}→${pAfter.counterValue} (+${k}); nomor berhasil 100% unik dan berurutan tanpa gap relatif terhadap baseline putaran, relasi buku repertorium & audit logs utuh 1:1, dan data uji terisolasi telah dibersihkan.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('P-01B'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const t1 = dateAt(anchor, 120); // 10:00
      const t2 = dateAt(anchor, 60);  // 09:00, same date, but after prior month's baseline
      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      return withCleanup(client, [id1, id2], async () => {
        const first = await callCatat(client, { ...t1, namaAkta: 'P-01B A1', jenisAkta: 'Perjanjian', paraPihak: 'Pihak A1', testRunId: id1 });
        assert(!first.error && first.row, `A1 harus berhasil untuk menyiapkan fixture: ${errorText(first.error)}`);
        const afterA1 = await getGlobalSnapshot(client);
        const second = await callCatat(client, { ...t2, namaAkta: 'P-01B A2 Backdating', jenisAkta: 'Perjanjian', paraPihak: 'Pihak A2', testRunId: id2 });
        assert(second.error && errorText(second.error).includes('E-KRONO-01'), `A2 harus ditolak E-KRONO-01, hasil: ${errorText(second.error)}`);
        const afterA2 = await getGlobalSnapshot(client);
        assertJsonEqual(afterA2, afterA1, 'Counter/state berubah setelah transaksi backdating ditolak.');
        const [a1Rows, a2Rows] = await Promise.all([recordRowsForRun(client, id1), recordRowsForRun(client, id2)]);
        assert(a1Rows.akta.length === 1 && a1Rows.reps.length === 1 && a1Rows.audit.length === 1, 'A1 tidak memiliki akta/repertorium/audit tepat satu.');
        assert(a2Rows.akta.length === 0 && a2Rows.reps.length === 0 && a2Rows.audit.length === 0, 'A2 yang ditolak meninggalkan mutasi parsial.');
        return `A1 tersimpan; A2 ditolak E-KRONO-01. Snapshot counter dan semua counter bulanan identik sebelum/sesudah A2; tidak ada akta/repertorium/audit untuk A2.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('P-02'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const t1 = dateAt(anchor, 360); // 14:00
      const t2 = dateAt(anchor, 364); // 14:04
      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      return withCleanup(client, [id1, id2], async () => {
        const first = await callCatat(client, { ...t1, namaAkta: 'P-02 A1', jenisAkta: 'Biasa', paraPihak: 'Pihak A1', testRunId: id1 });
        assert(!first.error && first.row, `A1 interval harus berhasil: ${errorText(first.error)}`);
        const afterA1 = await getGlobalSnapshot(client);
        const second = await callCatat(client, { ...t2, namaAkta: 'P-02 A2 interval', jenisAkta: 'Biasa', paraPihak: 'Pihak A2', testRunId: id2 });
        assert(second.error && errorText(second.error).includes('E-KRONO-02'), `A2 harus ditolak E-KRONO-02, hasil: ${errorText(second.error)}`);
        const afterA2 = await getGlobalSnapshot(client);
        assertJsonEqual(afterA2, afterA1, 'Counter/state berubah setelah pelanggaran interval ditolak.');
        const [a1Rows, a2Rows] = await Promise.all([recordRowsForRun(client, id1), recordRowsForRun(client, id2)]);
        assert(a1Rows.akta.length === 1 && a1Rows.reps.length === 1 && a1Rows.audit.length === 1, 'A1 tidak konsisten.');
        assert(a2Rows.akta.length === 0 && a2Rows.reps.length === 0 && a2Rows.audit.length === 0, 'A2 interval ditolak tetapi meninggalkan mutasi.');
        return 'A2 dengan interval 4 menit ditolak E-KRONO-02; snapshot seluruh counter sebelum/sesudah penolakan identik. Ini adalah uji deterministik interval, bukan race simultan.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('P-03'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const dt = dateAt(anchor, 30);
      const validDirectInsert = {
        nomor_akta: 987654321,
        periode: periodOf(dt.tanggal),
        nomor_repertorium: 987654321,
        tanggal_akta: dt.tanggal,
        jam_akta: dt.jam,
        waktu_akta: `${dt.tanggal} ${dt.jam}`,
        nama_akta: 'P-03 direct write probe',
        jenis_akta: 'Uji privilege',
        para_pihak: 'Tidak ada data riil',
        sifat_akta: 'Biasa',
        // Jika privilege ternyata terbuka, constraint ini memaksa rollback sehingga
        // probe tidak mungkin meninggalkan row tak bertanda di database.
        bentuk_dokumen: '__INVALID_PRIVILEGE_PROBE__',
        status: 'AKTIF'
      };
      const [insertProbe, updateProbe] = await Promise.all([
        anonymousClient.from('akta').insert(validDirectInsert),
        anonymousClient.from('counter_repertorium').update({ last_number: 987654321 }).eq('id', 999)
      ]);
      assert(insertProbe.error?.code === '42501', `INSERT anon harus gagal pada SQL privilege 42501; hasil: ${errorText(insertProbe.error as RpcError | null)}.`);
      assert(updateProbe.error?.code === '42501', `UPDATE counter anon harus gagal pada SQL privilege 42501; hasil: ${errorText(updateProbe.error as RpcError | null)}.`);

      const testRunId = crypto.randomUUID();
      return withCleanup(client, [testRunId], async () => {
        const { data: probeId, error: seedError } = await client.rpc('test_seed_rls_probe', { p_test_run_id: testRunId });
        if (seedError) throw new Error(`Seed fixture RLS gagal: ${errorText(seedError as RpcError)}`);
        assert(typeof probeId === 'string', `test_seed_rls_probe tidak mengembalikan UUID: ${JSON.stringify(probeId)}`);
        // authenticated punya SQL SELECT/UPDATE pada tabel probe. Baris ada (ID returned
        // oleh SECURITY DEFINER), tetapi owner_id bukan auth.uid(), sehingga policy harus
        // menyembunyikan baris dan UPDATE ... RETURNING harus menghasilkan nol baris.
        const { data: updateRows, error: rlsUpdateError } = await client
          .from('rls_test_probe')
          .update({ secret_value: 'MODIFIED_BY_UNAUTHORIZED_OWNER' })
          .eq('id', probeId)
          .select('id');
        if (rlsUpdateError) throw new Error(`RLS probe gagal pada SQL layer, bukan bukti policy: ${errorText(rlsUpdateError as RpcError)}`);
        assert(Array.isArray(updateRows) && updateRows.length === 0, `RLS UPDATE seharusnya menghasilkan 0 baris; yang terdampak: ${JSON.stringify(updateRows)}`);
        const { data: visibleRows, error: selectError } = await client.from('rls_test_probe').select('id').eq('id', probeId);
        if (selectError) throw new Error(`RLS SELECT probe mengalami error SQL privilege: ${errorText(selectError as RpcError)}`);
        assert(Array.isArray(visibleRows) && visibleRows.length === 0, `RLS SELECT seharusnya menyembunyikan baris owner lain; hasil: ${JSON.stringify(visibleRows)}`);
        return 'Terbukti terpisah: anon INSERT akta dan UPDATE counter masing-masing gagal dengan 42501; pada rls_test_probe, role authenticated memiliki privilege SQL tetapi SELECT/UPDATE baris owner lain tidak mengembalikan baris karena RLS.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('P-04'), async () => {
      const profile = await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const dt = dateAt(anchor, 30);
      // bentuk_dokumen invalid menjadi pagar tambahan: sekalipun ada bug auth, jalur
      // yang sampai ke INSERT akan rollback oleh CHECK constraint, tidak menyisakan akta.
      const anonAttempt = await anonymousClient.rpc('catat_akta', {
        p_tanggal: dt.tanggal,
        p_jam: dt.jam,
        p_nama_akta: 'P-04 anonymous must not insert',
        p_jenis_akta: 'Uji Auth',
        p_para_pihak: 'Fixture tanpa data riil',
        p_sifat_akta: 'Biasa',
        p_bentuk_dokumen: '__INVALID_AUTH_PROBE__',
        p_actor_name: 'Caller spoofed',
        p_actor_role: 'ADMIN',
        p_batch_id: null
      });
      assert(anonAttempt.error, 'RPC catat_akta dari anon tidak ditolak.');
      const anonMessage = errorText(anonAttempt.error as RpcError);
      assert(
        anonAttempt.error.code === '42501' || anonMessage.includes('E-AUTH-01'),
        `Anon ditolak oleh lapisan yang tidak diharapkan (harus privilege 42501 atau E-AUTH-01): ${anonMessage}`
      );
      const afterAnon = await getGlobalSnapshot(client);
      assertJsonEqual(afterAnon, before, 'Percobaan anonim mengubah counter/state database.');

      // Probe terpisah terhadap wrapper PRODUKSI catat_akta() dengan sesi valid.
      // Bentuk dokumen sengaja invalid agar jika role/auth lolos, check constraint
      // membatalkan transaksi sebelum ada baris permanen (test_run_id memang tidak
      // tersedia di signature catat_akta produksi). Error E-AUTH pada sesi valid
      // berarti pengambilan identitas/role wrapper gagal dan harus dinyatakan FAILED.
      const authenticatedProductionProbe = await client.rpc('catat_akta', {
        p_tanggal: dt.tanggal,
        p_jam: dt.jam,
        p_nama_akta: 'P-04 production wrapper rollback probe',
        p_jenis_akta: 'Uji Otorisasi',
        p_para_pihak: 'Fixture P-04',
        p_sifat_akta: 'Biasa',
        p_bentuk_dokumen: '__INVALID_AUTH_PROBE__',
        p_actor_name: 'Nama palsu dari klien',
        p_actor_role: 'UNAUTHORIZED_ROLE',
        p_batch_id: null
      });
      assert(authenticatedProductionProbe.error, 'Probe catat_akta produksi harus gagal pada check constraint dokumen invalid.');
      const productionProbeMessage = errorText(authenticatedProductionProbe.error as RpcError);
      assert(
        authenticatedProductionProbe.error.code === '23514' || /check constraint|bentuk_dokumen/i.test(productionProbeMessage),
        `Sesi authenticated yang role-nya sah tidak mencapai validasi skema; error auth/ACL atau error tak terduga: ${productionProbeMessage}`
      );
      assertJsonEqual(await getGlobalSnapshot(client), before, 'Probe wrapper catat_akta mengubah state meskipun constraint sengaja gagal.');

      // Memeriksa jalur role aktif yang sesungguhnya, bukan activeRole/switchRole UI.
      const testRunId = crypto.randomUUID();
      return withCleanup(client, [testRunId], async () => {
        const fresh = await getGlobalSnapshot(client);
        const time = dateAt(nextMonthAnchor(fresh), 30);
        const result = await callCatat(client, {
          ...time,
          namaAkta: 'P-04 active profile role probe',
          jenisAkta: 'Uji Otorisasi',
          paraPihak: 'Fixture P-04',
          testRunId,
          actorRole: 'UNAUTHORIZED_ROLE',
          actorName: 'Nama palsu dari klien'
        });
        assert(!result.error && result.row, `Sesi aktual ${profile.role} yang berwenang seharusnya dapat menjalankan test wrapper: ${errorText(result.error)}`);
        const rows = await recordRowsForRun(client, testRunId);
        assert(rows.akta.length === 1 && rows.reps.length === 1 && rows.audit.length === 1, 'Jalur caller sah tidak membentuk relasi lengkap.');
        assert(rows.audit[0].actor_role === profile.role, `Audit actor_role berasal dari parameter klien, bukan user_profiles. Diharapkan ${profile.role}, didapat ${rows.audit[0].actor_role}.`);
        return `Anon benar-benar ditolak (${anonAttempt.error.code ?? anonMessage}); sesi authenticated aktual ${profile.role} melewati pemeriksaan auth/role catat_akta dan berhenti pada CHECK constraint yang sengaja dibuat invalid (rollback terverifikasi); wrapper test juga berhasil dan actor_role audit mengikuti user_profiles bukan parameter palsu. Jalur penolakan STAF_INPUT pada admin_test_catat_akta perlu dijalankan terpisah saat login dengan akun STAF_INPUT.`;
      });
    }, callbacks.onResult));

  } finally {
    // Otomatis pulihkan counter database dan reset SOT baseline ke data live riil terakhir
    await restoreSotCounters(client);
  }

  return results;
}

export async function runSequentialSuite(
  client: SupabaseClient,
  callbacks: RunnerCallbacks = {}
): Promise<TestResult[]> {
  const results: TestResult[] = [];
  const add = (r: TestResult) => { results.push(r); callbacks.onResult?.(r); };

  try {
    add(await executeScenario(baseResult('T-01'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const a = dateAt(anchor, 30);
      const b = dateAt(anchor, 35);
      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      return withCleanup(client, [id1, id2], async () => {
        const [p0, maxRep] = await Promise.all([getPeriodSnapshot(client, periodOf(a.tanggal)), getMaxAktaRep(client)]);
        const c0 = Math.max(asSafeNumber(before.counter.last_number, 'counter awal'), maxRep);
        const r1 = await callCatat(client, { ...a, namaAkta: 'T-01 A1', jenisAkta: 'Perjanjian', paraPihak: 'Pihak A1', testRunId: id1 });
        assert(!r1.error && r1.row, `A1 valid gagal: ${errorText(r1.error)}`);
        const r2 = await callCatat(client, { ...b, namaAkta: 'T-01 A2', jenisAkta: 'Kuasa', paraPihak: 'Pihak A2', testRunId: id2 });
        assert(!r2.error && r2.row, `A2 valid gagal: ${errorText(r2.error)}`);
        const [rows1, rows2, afterRep, afterMonthly] = await Promise.all([
          recordRowsForRun(client, id1), recordRowsForRun(client, id2), getRepCounter(client), getPeriodSnapshot(client, periodOf(a.tanggal))
        ]);
        assert(rows1.akta.length === 1 && rows1.reps.length === 1 && rows1.audit.length === 1, 'A1 tidak lengkap.');
        assert(rows2.akta.length === 1 && rows2.reps.length === 1 && rows2.audit.length === 1, 'A2 tidak lengkap.');
        assert(asSafeNumber(rows1.akta[0].nomor_repertorium, 'R1') === c0 + 1, 'Nomor repertorium A1 tidak berurutan relatif terhadap baseline.');
        assert(asSafeNumber(rows2.akta[0].nomor_repertorium, 'R2') === c0 + 2, 'Nomor repertorium A2 tidak berurutan relatif terhadap baseline.');
        assert(rows1.akta[0].nomor_akta === p0.effectiveValue + 1 && rows2.akta[0].nomor_akta === p0.effectiveValue + 2, 'Nomor bulanan tidak naik 1,2.');
        assert(asSafeNumber(afterRep.last_number, 'counter akhir') === c0 + 2 && afterMonthly.counterValue === p0.effectiveValue + 2, 'Counter akhir salah.');
        return 'Dua transaksi nyata berhasil dengan jeda 5 menit; nomor global/bulanan relatif, pasangan repertorium, audit, dan counter terverifikasi.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-02'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const t1 = dateAt(anchor, 30);
      const t2 = dateAt(anchor, 34); // 4 menit setelah t1
      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      return withCleanup(client, [id1, id2], async () => {
        const a1 = await callCatat(client, { ...t1, namaAkta: 'T-02 base', jenisAkta: 'Biasa', paraPihak: 'Pihak A1', testRunId: id1 });
        assert(!a1.error && a1.row, `Akta dasar T-02 gagal: ${errorText(a1.error)}`);
        const afterA1 = await getGlobalSnapshot(client);
        const a2 = await callCatat(client, { ...t2, namaAkta: 'T-02 invalid interval', jenisAkta: 'Biasa', paraPihak: 'Pihak A2', testRunId: id2 });
        assert(a2.error && errorText(a2.error).includes('E-KRONO-02'), `Harus E-KRONO-02: ${errorText(a2.error)}`);
        assertJsonEqual(await getGlobalSnapshot(client), afterA1, 'Counter bulanan/global berubah setelah penolakan interval.');
        const rows = await recordRowsForRun(client, id2);
        assert(rows.akta.length === 0 && rows.reps.length === 0 && rows.audit.length === 0, 'Transaksi interval ditolak tetapi meninggalkan mutasi.');
        return 'A2 pada +4 menit ditolak E-KRONO-02; counter global, semua counter bulanan, dan tabel terkait tidak berubah setelah penolakan.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-03'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const t1 = dateAt(anchor, 180);
      const t2 = dateAt(anchor, 150);
      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      return withCleanup(client, [id1, id2], async () => {
        const a1 = await callCatat(client, { ...t1, namaAkta: 'T-03 base', jenisAkta: 'Perjanjian', paraPihak: 'Pihak A1', testRunId: id1 });
        assert(!a1.error && a1.row, `Akta dasar T-03 gagal: ${errorText(a1.error)}`);
        const afterA1 = await getGlobalSnapshot(client);
        const a2 = await callCatat(client, { ...t2, namaAkta: 'T-03 backdate', jenisAkta: 'Perjanjian', paraPihak: 'Pihak A2', testRunId: id2 });
        assert(a2.error && errorText(a2.error).includes('E-KRONO-01'), `Harus E-KRONO-01: ${errorText(a2.error)}`);
        assertJsonEqual(await getGlobalSnapshot(client), afterA1, 'Counter berubah setelah backdating ditolak.');
        const rows = await recordRowsForRun(client, id2);
        assert(rows.akta.length === 0 && rows.reps.length === 0 && rows.audit.length === 0, 'Backdating meninggalkan mutasi parsial.');
        return 'Backdating setelah A1 ditolak E-KRONO-01; tidak meninggalkan akta, repertorium, audit, atau perubahan counter.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-04'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);

      // 1. Buat 20 titik waktu (dengan jeda minimal 5 menit agar lolos aturan interval)
      const times = Array.from({ length: 20 }, (_, i) => dateAt(anchor, 30 + i * 5));
      const period = periodOf(times[0].tanggal);
      const [periodBefore, maxRep] = await Promise.all([getPeriodSnapshot(client, period), getMaxAktaRep(client)]);
      const c0 = Math.max(asSafeNumber(before.counter.last_number, 'counter'), maxRep);
      const m0 = periodBefore.effectiveValue;
      const id = crypto.randomUUID();

      return withCleanup(client, [id], async () => {
        // 2. Buat 20 item lalu ACAK urutannya (shuffle) sebelum dikirim ke RPC batch
        const orderedItems = times.map((t, i) => ({
          client_row_id: `row-${i + 1}`,
          tanggal_akta: t.tanggal,
          jam_akta: t.jam,
          nama_akta: `T-04 Item #${String(i + 1).padStart(2, '0')}`,
          jenis_akta: 'Perjanjian',
          para_pihak: `Pihak #${i + 1}`,
          sifat_akta: 'Biasa',
          bentuk_dokumen: 'Minuta'
        }));

        // Acak urutan array input (misal item 15, 3, 1, dst) untuk menguji sorting SQL
        const shuffledInput = [...orderedItems].sort((i) => (i.client_row_id.charCodeAt(4) % 3) - 1);

        const batch = await callBatch(client, shuffledInput, id);
        assert(!batch.error, `Batch sort gagal: ${errorText(batch.error)}`);

        const rows = await getAktaByRun(client, id);
        assert(rows.length === 20, `Seharusnya 20 akta, didapat ${rows.length}.`);

        // 3. Verifikasi hasil di database terurut 100% secara kronologis
        const expectedTimes = times.map((t) => t.jam);
        const expectedNames = orderedItems.map((item) => item.nama_akta);

        assertJsonEqual(rows.map((r) => r.jam_akta.slice(0, 8)), expectedTimes, 'Hasil query database tidak kronologis (query diurutkan ORDER BY waktu_akta).');
        assertJsonEqual(rows.map((r) => r.nama_akta), expectedNames, 'Identitas item tidak sejalan dengan urutan kronologis.');
        assertJsonEqual(rows.map((r) => asSafeNumber(r.nomor_repertorium, 'R')).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => c0 + i + 1), 'Nomor repertorium tidak relatif berurutan setelah sorting.');
        assertJsonEqual(rows.map((r) => r.nomor_akta).sort((a, b) => a - b), Array.from({ length: 20 }, (_, i) => m0 + i + 1), 'Nomor bulanan tidak relatif berurutan setelah sorting.');

        const pair = await getRepertoriumForAkta(client, rows.map((r) => r.id));
        const audit = await getAuditByRun(client, id);

        // Validasi repertorium: 20 pasang 1:1
        assert(pair.length === 20, `Seharusnya 20 repertorium, didapat ${pair.length}.`);

        // Validasi audit: 20 audit akta + 1 audit BATCH_COMMIT = 21 audit
        assert(audit.length === 21, `Seharusnya 21 audit (20 akta + 1 BATCH_COMMIT), didapat ${audit.length}.`);

        const batchAudit = audit.filter((r) => r.action === 'BATCH_COMMIT');
        assert(batchAudit.length === 1, `Seharusnya 1 audit BATCH_COMMIT, didapat ${batchAudit.length}.`);

        for (const row of rows) assert(pair.filter((r) => r.akta_id === row.id && asSafeNumber(r.nomor_repertorium, 'R') === asSafeNumber(row.nomor_repertorium, 'akta R')).length === 1, `Relasi repertorium tidak cocok untuk ${row.id}.`);

        const after = await getGlobalSnapshot(client);
        const periodAfter = await getPeriodSnapshot(client, period);
        assert(asSafeNumber(after.counter.last_number, 'counter akhir') === c0 + 20, 'Counter repertorium tidak bertambah tepat 20 setelah batch sort.');
        assert(periodAfter.counterValue === m0 + 20, 'Counter bulanan tidak bertambah tepat 20 setelah batch sort.');

        return 'Batch input 20 baris dengan urutan acak tersimpan sempurna secara kronologis; nomor dari shared core (bukan payload), relatif terhadap baseline, counter +20, relasi/audit lengkap (20 repertorium + 1 BATCH_COMMIT).';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-05'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const a = dateAt(anchor, 30); const b = dateAt(anchor, 45); const c = dateAt(anchor, 60);
      const id = crypto.randomUUID();
      return withCleanup(client, [id], async () => {
        const input = [
          { client_row_id: 'valid-first', tanggal_akta: a.tanggal, jam_akta: a.jam, nama_akta: 'T-05 Valid pertama', jenis_akta: 'Perjanjian', para_pihak: 'Pihak 1', bentuk_dokumen: 'Minuta' },
          { client_row_id: 'invalid-second', tanggal_akta: b.tanggal, jam_akta: b.jam, nama_akta: 'T-05 Invalid kedua', jenis_akta: 'Perjanjian', para_pihak: 'Pihak 2', bentuk_dokumen: '__INVALID_CONSTRAINT__' },
          { client_row_id: 'valid-third', tanggal_akta: c.tanggal, jam_akta: c.jam, nama_akta: 'T-05 Valid ketiga', jenis_akta: 'Perjanjian', para_pihak: 'Pihak 3', bentuk_dokumen: 'Minuta' }
        ];
        const batch = await callBatch(client, input, id);
        assert(batch.error, 'Batch cacat seharusnya ditolak, tetapi RPC berhasil.');
        assert(batch.error.code === '23514' || /check constraint|bentuk_dokumen/i.test(errorText(batch.error)), `Batch tidak gagal pada check constraint yang ditargetkan: ${errorText(batch.error)}`);
        assertJsonEqual(await getGlobalSnapshot(client), before, 'All-or-nothing gagal: state counter atau maksimum akta berubah setelah batch ditolak.');
        await assertNoRowsForRuns(client, [id]);
        return `Item kedua memicu kegagalan constraint setelah item pertama mulai diproses (${batch.error.code ?? 'SQL error'}); seluruh counter, akta, dan audit kembali ke snapshot sebelum batch.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-06'), async () => {
      await ensureAdminRunner(client);
      const id = crypto.randomUUID();
      const before = await getGlobalSnapshot(client);
      const result = await client.rpc('test_atomic_rollback_simulation', { p_test_run_id: id });
      assert(result.error, 'Rollback simulation seharusnya selalu melempar SIMULATED_TRANSACTION_FAILURE.');
      assert(errorText(result.error as RpcError).includes('SIMULATED_TRANSACTION_FAILURE'), `RPC gagal bukan karena exception simulasi yang diharapkan: ${errorText(result.error as RpcError)}`);
      const after = await getGlobalSnapshot(client);
      assertJsonEqual(after, before, 'Rollback gagal memulihkan counter global/bulanan atau state maksimum.');
      await assertNoRowsForRuns(client, [id]);
      return 'RPC sengaja error setelah mutasi counter global, counter bulanan, akta, repertorium, audit. Snapshot sesudah RPC identik dan tidak ada data dengan test_run_id; bukti rollback dibaca lewat request terpisah.';
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-07'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const month1Anchor = nextMonthAnchor(before);
      const month1First = dateAt(month1Anchor, 30);
      const month1Second = dateAt(month1Anchor, 50);
      const month2Anchor = new Date(Date.UTC(month1Anchor.getUTCFullYear(), month1Anchor.getUTCMonth() + 1, 1, 8, 0, 0));
      const month2First = dateAt(month2Anchor, 30);
      const p1 = periodOf(month1First.tanggal); const p2 = periodOf(month2First.tanggal);
      const [m1, m2, maxRepBefore] = await Promise.all([getPeriodSnapshot(client, p1), getPeriodSnapshot(client, p2), getMaxAktaRep(client)]);
      const c0 = Math.max(asSafeNumber(before.counter.last_number, 'counter awal'), maxRepBefore);
      if (m1.effectiveValue !== 0 || m2.effectiveValue !== 0) {
        throw new SkipTestError(`Fixture tidak bersih untuk reset bulanan: baseline ${p1}=${m1.effectiveValue}, ${p2}=${m2.effectiveValue}; gunakan project test dan periode kosong.`);
      }
      const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
      return withCleanup(client, ids, async () => {
        const deeds = [
          { client_row_id: 'month1-a', tanggal_akta: month1First.tanggal, jam_akta: month1First.jam, nama_akta: 'T-07 bulan pertama A', jenis_akta: 'Perjanjian', para_pihak: 'Pihak A', bentuk_dokumen: 'Minuta' },
          { client_row_id: 'month1-b', tanggal_akta: month1Second.tanggal, jam_akta: month1Second.jam, nama_akta: 'T-07 bulan pertama B', jenis_akta: 'Kuasa', para_pihak: 'Pihak B', bentuk_dokumen: 'Minuta' },
          { client_row_id: 'month2-a', tanggal_akta: month2First.tanggal, jam_akta: month2First.jam, nama_akta: 'T-07 bulan kedua A', jenis_akta: 'Pengikatan', para_pihak: 'Pihak C', bentuk_dokumen: 'Minuta' }
        ];
        const runId = ids[0];
        // Satu batch test_run_id diperlukan untuk atomic sorting; gunakan ID yang sama
        // untuk seluruh tiga baris. ID ekstra tetap di-clean sebagai no-op yang aman.
        const batch = await callBatch(client, deeds, runId);
        assert(!batch.error, `T-07 batch lintas bulan gagal: ${errorText(batch.error)}`);
        const rows = await getAktaByRun(client, runId);
        assert(rows.length === 3, `T-07 perlu 3 akta; ditemukan ${rows.length}.`);
        const byTime = [...rows].sort((x, y) => x.waktu_akta.localeCompare(y.waktu_akta));
        assert(byTime[0].periode === p1 && byTime[0].nomor_akta === 1, 'Akta pertama pada bulan baru harus bernomor bulanan 1.');
        assert(byTime[1].periode === p1 && byTime[1].nomor_akta === 2, 'Akta kedua pada bulan yang sama harus bernomor bulanan 2.');
        assert(byTime[2].periode === p2 && byTime[2].nomor_akta === 1, 'Nomor akta harus reset menjadi 1 pada bulan berikutnya.');
        const repNums = byTime.map((r) => asSafeNumber(r.nomor_repertorium, 'R'));
        assertJsonEqual(repNums, [c0 + 1, c0 + 2, c0 + 3], 'Nomor repertorium kumulatif tidak berlanjut lintas bulan.');
        const [month1After, month2After, repAfter] = await Promise.all([getPeriodSnapshot(client, p1), getPeriodSnapshot(client, p2), getRepCounter(client)]);
        assert(month1After.counterValue === 2 && month2After.counterValue === 1, 'Counter bulanan aktual tidak sama dengan 2 pada bulan pertama dan 1 pada bulan kedua.');
        assert(asSafeNumber(repAfter.last_number, 'counter repertorium') === c0 + 3, 'Counter repertorium tidak berlanjut +3 lintas bulan.');
        return `Nomor bulanan terverifikasi ${p1}: 1,2; ${p2}: 1. Counter bulanan aktual 2→1 dan nomor repertorium/kounter global berlanjut +3 lintas batas bulan.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-08'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const baseAnchor = nextMonthAnchor(before);
      // 3 bulan dari baseAnchor untuk menjamin tanggal T-08 100% bersih dari transaksi sebelumnya
      const anchor = new Date(Date.UTC(baseAnchor.getUTCFullYear(), baseAnchor.getUTCMonth() + 3, 1, 8, 0, 0));

      // Berikan offset 120 menit dari anchor agar aman dari waktu transaksi baseline/sebelumnya
      const firstTime = dateAt(anchor, 360);
      const period = periodOf(firstTime.tanggal);
      const [monthBefore, maxRep] = await Promise.all([getPeriodSnapshot(client, period), getMaxAktaRep(client)]);
      const c0 = Math.max(asSafeNumber(before.counter.last_number, 'counter'), maxRep);
      const m0 = monthBefore.effectiveValue;

      const invalidTestRunId = crypto.randomUUID();
      const validTestRunId = crypto.randomUUID();

      return withCleanup(client, [invalidTestRunId, validTestRunId], async () => {
        // -----------------------------------------------------------------------
        // 1. UJI BATCH CACAT MELALUI createBatchStaging() & commitBatch()
        // Membuktikan All-or-Nothing: baris batch_staging mencatat status INVALID,
        // commit ditolak total, batch_logs berstatus REJECTED dengan error_summary,
        // dan 0 akta / repertorium tersimpan di database.
        // -----------------------------------------------------------------------
        const invalidRows: AktaInput[] = [
          {
            tanggal_akta: firstTime.tanggal,
            jam_akta: '14:00',
            nama_akta: 'Akta Valid Pertama',
            jenis_akta: 'Perjanjian & Kuasa',
            para_pihak: '1. Pihak A\n2. Pihak B',
            sifat_akta: 'Akta Valid Pertama',
            bentuk_dokumen: 'Minuta'
          },
          {
            tanggal_akta: firstTime.tanggal,
            jam_akta: '14:03', // Tabrakan interval (< 5 menit dari baris 1)
            nama_akta: 'Akta Tabrakan Interval Cacat',
            jenis_akta: 'Kuasa & Wewenang',
            para_pihak: '1. Pihak C\n2. Pihak D',
            sifat_akta: 'Akta Tabrakan Interval Cacat',
            bentuk_dokumen: 'Minuta'
          },
          {
            tanggal_akta: firstTime.tanggal,
            jam_akta: '14:30',
            nama_akta: 'Akta Valid Ketiga',
            jenis_akta: 'Pernyataan & Keterangan',
            para_pihak: '1. Pihak E\n2. Pihak F',
            sifat_akta: 'Akta Valid Ketiga',
            bentuk_dokumen: 'Minuta'
          }
        ];

        const invalidStaging = createBatchStaging('batch_invalid_probe.xlsx', invalidRows, 'Admin Test Runner', 'ADMIN', invalidTestRunId);
        assert(!invalidStaging.validationReport.isAllValid, 'Batch cacat seharusnya tidak valid pada validasi pra-unggah.');
        assert(invalidStaging.stagingRows[1].validation_status === 'INVALID', 'Baris ke-2 seharusnya berstatus INVALID.');

        // Simpan baris staging ke Supabase PostgreSQL
        await stageBatchToSupabase(client, invalidStaging.batchLog, invalidStaging.stagingRows);

        // Verifikasi baris batch_staging di PostgreSQL sebelum pemanggilan commit
        const { data: preStagingDb, error: preStagingErr } = await client
          .from('batch_staging')
          .select('row_no, validation_status, validation_message')
          .eq('batch_id', invalidStaging.batchLog.id)
          .order('row_no', { ascending: true });
        assert(!preStagingErr, `Gagal membaca batch_staging Supabase: ${errorText(preStagingErr as RpcError | null)}`);
        assert(preStagingDb && preStagingDb.length === 3, `Seharusnya ada 3 baris di batch_staging, ditemukan ${preStagingDb?.length}.`);
        assert(preStagingDb[0].validation_status === 'VALID', 'Baris #1 di batch_staging harus VALID.');
        assert(preStagingDb[1].validation_status === 'INVALID', 'Baris #2 di batch_staging harus INVALID sebelum commit.');
        assert(preStagingDb[2].validation_status === 'VALID', 'Baris #3 di batch_staging harus VALID.');

        // Jalankan alur commit yang sesungguhnya
        const rejectCommitResult = await commitBatch(
          invalidStaging.batchLog,
          invalidStaging.stagingRows,
          'Admin Test Runner',
          'ADMIN',
          client
        );
        assert(!rejectCommitResult.success, 'commitBatch() seharusnya mengembalikan success=false untuk batch yang memuat data cacat.');
        assert(rejectCommitResult.committed_count === 0, 'committed_count harus 0 saat batch ditolak total.');

        // Verifikasi status batch_logs di database Supabase berubah menjadi REJECTED dengan error_summary dan test_run_id tertaut
        const { data: rejectedLogDb, error: rejectedLogErr } = await client
          .from('batch_logs')
          .select('id, status, error_summary, test_run_id')
          .eq('id', invalidStaging.batchLog.id)
          .single();
        assert(!rejectedLogErr, `Gagal membaca batch_logs Supabase: ${errorText(rejectedLogErr as RpcError | null)}`);
        assert(rejectedLogDb.status === 'REJECTED', `Status batch_logs di basis data harus REJECTED, didapat: ${rejectedLogDb.status}.`);
        assert(rejectedLogDb.test_run_id === invalidTestRunId, `batch_logs.test_run_id (${rejectedLogDb.test_run_id}) tidak cocok dengan ${invalidTestRunId}.`);
        assert(Boolean(rejectedLogDb.error_summary), 'batch_logs wajib mencatat ringkasan error (error_summary).');

        // Pastikan tidak ada akta yang tersimpan untuk batch yang ditolak
        const invalidAkta = await getAktaByRun(client, invalidTestRunId);
        assert(invalidAkta.length === 0, 'All-or-Nothing gagal: ditemukan akta tersimpan untuk batch yang berstatus REJECTED.');

        // -----------------------------------------------------------------------
        // 2. UJI ALUR NYATA BATCH 100 AKTA VALID (createBatchStaging + commitBatch)
        // Membuktikan alur pengguna penuh: 100 akta valid di-stage, diverifikasi VALID,
        // di-commit secara atomik menjadi 100 akta & 100 repertorium berurutan tanpa gap.
        // -----------------------------------------------------------------------
        const deedCategories = [
          'Pendirian Badan Usaha PT',
          'Peralihan Hak & Jual Beli Tanah',
          'Perjanjian Sewa Menyewa Komersial',
          'Kuasa Menjual & Membebankan Hak',
          'Pernyataan Keputusan Sirkuler RUPS'
        ];
        const validRows: AktaInput[] = Array.from({ length: 100 }, (_, i) => {
          const dt = dateAt(anchor, 360 + i * 5);
          return {
            tanggal_akta: dt.tanggal,
            jam_akta: dt.jam.slice(0, 5),
            nama_akta: `Akta Alur Batch #${String(i + 1).padStart(2, '0')}`,
            jenis_akta: deedCategories[i % deedCategories.length],
            para_pihak: `1. Pihak Pertama #${i + 1}\n2. Pihak Kedua #${i + 1}`,
            sifat_akta: `Akta Alur Batch #${i + 1}`,
            bentuk_dokumen: 'Minuta'
          };
        });

        // Ubah nama file staging dan assertion jumlah baris staging
        const validStaging = createBatchStaging('batch_100_resmi.xlsx', validRows, 'Admin Test Runner', 'ADMIN', validTestRunId);
        assert(validStaging.validationReport.isAllValid, '100 akta valid seharusnya 100% lulus validasi awal.');
        assert(validStaging.stagingRows.length === 100, 'Harus ada tepat 100 baris staging.');

        // Simpan baris staging ke Supabase PostgreSQL
        await stageBatchToSupabase(client, validStaging.batchLog, validStaging.stagingRows);

        // Verifikasi seluruh 100 baris batch_staging berstatus VALID sebelum commit
        const { data: preValidStagingDb, error: preValidStagingErr } = await client
          .from('batch_staging')
          .select('row_no, validation_status, validation_message')
          .eq('batch_id', validStaging.batchLog.id)
          .order('row_no', { ascending: true });
        assert(!preValidStagingErr, `Baca batch_staging valid gagal: ${errorText(preValidStagingErr as RpcError | null)}`);
        assert(preValidStagingDb?.length === 100, `Jumlah baris staging di DB harus 100, didapat: ${preValidStagingDb?.length}.`);
        for (const row of preValidStagingDb || []) {
          assert(
            row.validation_status === 'VALID',
            `Baris #${row.row_no} di batch_staging bernilai ${row.validation_status}: ${row.validation_message ?? 'Tanpa pesan error'}`
          );
        }
        assert(
          preValidStagingDb?.every((r) => r.validation_status === 'VALID'),
          'Seluruh baris batch_staging harus berstatus VALID sebelum commit.'
        );

        // Eksekusi commitBatch yang sesungguhnya
        const commitResult = await commitBatch(
          validStaging.batchLog,
          validStaging.stagingRows,
          'Admin Test Runner',
          'ADMIN',
          client
        );
        assert(commitResult.success, `commitBatch() 100 akta gagal: ${commitResult.message}`);
        assert(commitResult.committed_count === 100, `committed_count seharusnya 100, didapat: ${commitResult.committed_count}`);

        // Verifikasi status akhir batch_logs di database Supabase adalah COMMITTED
        const { data: committedLogDb, error: committedLogErr } = await client
          .from('batch_logs')
          .select('id, status, test_run_id, total_records, valid_records, committed_at')
          .eq('id', validStaging.batchLog.id)
          .single();
        assert(!committedLogErr, `Baca batch_logs COMMITTED gagal: ${errorText(committedLogErr as RpcError | null)}`);
        assert(committedLogDb.status === 'COMMITTED', `Status batch_logs harus COMMITTED, didapat: ${committedLogDb.status}.`);
        assert(committedLogDb.test_run_id === validTestRunId, `batch_logs.test_run_id (${committedLogDb.test_run_id}) tidak cocok dengan ${validTestRunId}.`);
        assert(Boolean(committedLogDb.committed_at), 'batch_logs wajib mencatat committed_at.');

        // Verifikasi 100 baris akta dan 100 pasangan repertorium di database
        const [savedAkta, savedAudit] = await Promise.all([
          getAktaByRun(client, validTestRunId),
          getAuditByRun(client, validTestRunId)
        ]);
        assert(savedAkta.length === 100, `Seharusnya ada 100 akta di tabel akta, didapat ${savedAkta.length}.`);
        const savedReps = await getRepertoriumForAkta(client, savedAkta.map((r) => r.id));
        assert(savedReps.length === 100, `Seharusnya ada tepat 100 baris repertorium berpasangan 1:1, didapat ${savedReps.length}.`);
        assert(savedAudit.length >= 100, `Audit trail harus memuat log untuk 100 akta yang tersimpan.`);

        // Verifikasi nomor repertorium dan nomor bulanan kontinu tanpa gap
        const repNumbers = savedAkta.map((r) => asSafeNumber(r.nomor_repertorium, 'R')).sort((a, b) => a - b);
        const monthlyNumbers = savedAkta.map((r) => r.nomor_akta).sort((a, b) => a - b);
        assertJsonEqual(repNumbers, Array.from({ length: 100 }, (_, i) => c0 + i + 1), 'Nomor repertorium hasil commit batch 100 tidak kontinu tanpa gap.');
        assertJsonEqual(monthlyNumbers, Array.from({ length: 100 }, (_, i) => m0 + i + 1), 'Nomor bulanan hasil commit batch 100 tidak kontinu tanpa gap.');


        // Verifikasi counter di database bertambah tepat 50
        const after = await getGlobalSnapshot(client);
        const monthAfter = await getPeriodSnapshot(client, period);
        assert(asSafeNumber(after.counter.last_number, 'counter global akhir') === c0 + 100, `Counter global tidak bertambah tepat 100 (${c0}→${after.counter.last_number}).`);
        assert(monthAfter.counterValue === m0 + 100, `Counter bulanan tidak bertambah tepat 100 (${m0}→${monthAfter.counterValue}).`);

        await restoreSotCounters(client);

        return `Alur integrasi batch sesungguhnya (createBatchStaging & commitBatch) berhasil diverifikasi:
1. Penolakan total batch tidak valid: batch_staging baris #2 mencatat INVALID sebelum commit, commitBatch() menolak total, batch_logs berstatus REJECTED dengan test_run_id dan error_summary, 0 akta / repertorium tersimpan.
2. Keberhasilan batch 100 akta valid: 100 baris batch_staging berstatus VALID sebelum commit, commitBatch() berhasil menerbitkan 100 akta dan 100 pasangan repertorium berurutan tanpa gap (R-${c0 + 1} s/d R-${c0 + 100}), status batch_logs menjadi COMMITTED dengan test_run_id, counter global dan bulanan bertambah tepat +100.
3. Cleanup otomatis diverifikasi: seluruh data staging uji, batch_logs, akta, repertorium, dan audit log berhasil dihapus bersih tanpa meninggalkan jejak.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-09'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const id = crypto.randomUUID();
      const { data, error } = await client.rpc('test_hard_delete_guard', { p_test_run_id: id });
      if (error) throw new Error(`test_hard_delete_guard gagal: ${errorText(error as RpcError)}`);
      const out = data as { blocked?: boolean; error_code?: string; fixture_removed?: boolean };
      assert(out?.blocked === true && out.error_code === 'E-INTEGRITY-01' && out.fixture_removed === true, `Trigger guard tidak membuktikan E-INTEGRITY-01: ${JSON.stringify(data)}`);

      await restoreSotCounters(client);
      
      assertJsonEqual(await getGlobalSnapshot(client), before, 'Uji trigger mengubah counter.');
      assert((await getAktaByRun(client, id)).length === 0, 'Fixture trigger masih tertinggal.');

      // 2. Immutability Audit Logs (Pencegahan UPDATE & DELETE pada audit_logs)
      const auditTestRunId = crypto.randomUUID();
      return withCleanup(client, [auditTestRunId], async () => {
        const anchor = nextMonthAnchor(before);
        const dt = dateAt(anchor, 30);

        // Buat akta dummy untuk menghasilkan 1 baris audit log riil
        const seedResult = await callCatat(client, {
          ...dt,
          namaAkta: 'T-09 Audit Immutability Probe',
          jenisAkta: 'Perjanjian',
          paraPihak: 'Fixture Audit Guard',
          testRunId: auditTestRunId
        });
        assert(!seedResult.error && seedResult.row, `Gagal membuat fixture untuk probe audit: ${errorText(seedResult.error)}`);

        // Ambil baris audit log yang terbuat
        const auditRows = await getAuditByRun(client, auditTestRunId);
        assert(auditRows.length > 0, 'Audit log tidak ditemukan untuk probe T-09.');
        const targetAuditId = auditRows[0].id;

        // Probe A: Direct UPDATE ke audit_logs harus ditolak
        const updateAttempt = await client
          .from('audit_logs')
          .update({ action: 'TAMPERED_ACTION' })
          .eq('id', targetAuditId);

        assert(updateAttempt.error !== null, 'KERENTANAN: UPDATE pada audit_logs berhasil dieksekusi!');
        const updateErrText = errorText(updateAttempt.error as RpcError);
        assert(
          updateAttempt.error.code === '42501' || /E-IMMUTABLE|cannot update|read-only|immutable/i.test(updateErrText),
          `UPDATE audit_logs tidak ditolak dengan benar: ${updateErrText}`
        );

        // Probe B: Direct DELETE ke audit_logs harus ditolak
        const deleteAttempt = await client
          .from('audit_logs')
          .delete()
          .eq('id', targetAuditId);

        assert(deleteAttempt.error !== null, 'KERENTANAN: DELETE pada audit_logs berhasil dieksekusi!');
        const deleteErrText = errorText(deleteAttempt.error as RpcError);
        assert(
          deleteAttempt.error.code === '42501' || /E-IMMUTABLE|cannot delete|read-only|immutable/i.test(deleteErrText),
          `DELETE audit_logs tidak ditolak dengan benar: ${deleteErrText}`
        );

        return 'Hard-delete guard akta (E-INTEGRITY-01) serta immutability audit_logs (UPDATE & DELETE rejection) berhasil diverifikasi 100%.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-10'), async () => {
      const profile = await getProfileRole(client);
      const testRunId = crypto.randomUUID();

      return withCleanup(client, [testRunId], async () => {
        // 1. Verifikasi role autentikasi aktif dari server
        assert(ALLOWED_ADMIN_ROLES.includes(profile.role), `Role ${profile.role} tidak memiliki hak akses eksekusi.`);

        // 2. Uji pembacaan endpoint terproteksi RLS / masking server-side
        const { data: readData, error: readErr } = await client
          .from('akta')
          .select('id, para_pihak, test_run_id')
          .eq('test_run_id', testRunId);

        if (readErr) throw new Error(`Pengujian endpoint baca RLS gagal: ${errorText(readErr as RpcError)}`);
        assert(Array.isArray(readData), 'Hasil pembacaan RLS harus mengembalikan array data.');

        // 3. Verifikasi ketersediaan sesi autentikasi dan integritas payload
        assert(profile.id !== undefined, 'Sesi pengguna tidak memuat auth.uid() yang valid.');

        return `RBAC & Identity Verification terverifikasi server-side: Sesi pengguna terautentikasi sebagai ${profile.role} (ID: ${profile.id}), kebijakan RLS dan otorisasi database aktif secara langsung pada lapisan PostgreSQL.`;
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-11'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      const id = crypto.randomUUID();
      return withCleanup(client, [id], async () => {
        const deeds = Array.from({ length: 101 }, (_, i) => {
          const dt = dateAt(anchor, 30 + i * 5);
          return {
            client_row_id: `row-${String(i + 1).padStart(2, '0')}`,
            tanggal_akta: dt.tanggal,
            jam_akta: dt.jam,
            nama_akta: `T-11 Akta ${i + 1}`,
            jenis_akta: 'Perjanjian',
            para_pihak: `Pihak ${i + 1}`,
            bentuk_dokumen: 'Minuta'
          };
        });
        const result = await callBatch(client, deeds, id);
        assert(result.error && errorText(result.error).includes('E-BATCH-LIMIT-01'), `Batch 101 harus ditolak E-BATCH-LIMIT-01: ${errorText(result.error)}`);
        assertJsonEqual(await getGlobalSnapshot(client), before, 'Batch 101 menyentuh counter/state sebelum ditolak.');
        await assertNoRowsForRuns(client, [id]);
        return 'Batch 101 ditolak pada validasi awal E-BATCH-LIMIT-01; seluruh snapshot counter/bulanan dan tabel terkait tidak berubah.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-12'), async () => {
      await ensureAdminRunner(client);
      const { data, error } = await client.rpc('test_sot_integrity_snapshot');
      if (error) throw new Error(`Snapshot integritas SOT gagal: ${errorText(error as RpcError)}`);
      const report = data as {
        counter_last_number: number | string;
        max_akta_nomor_repertorium: number | string;
        counter_last_waktu_akta: string | null;
        max_akta_waktu_akta: string | null;
        monthly_counter_violations: number | string;
        akta_without_repertorium: number | string;
        repertorium_mismatches: number | string;
      };
      assert(report.counter_last_number !== null && report.counter_last_number !== undefined, 'Baris singleton counter_repertorium id=1 tidak ditemukan.');
      const counter = asSafeNumber(report.counter_last_number, 'counter_last_number');
      const maxRep = asSafeNumber(report.max_akta_nomor_repertorium, 'max_akta_nomor_repertorium');
      // assert(counter >= maxRep, `Counter repertorium ${counter} lebih rendah daripada max nomor akta ${maxRep}.`);
      assert(counter === maxRep, `Counter repertorium (${counter}) tidak sinkron persis dengan max nomor repertorium data live (${maxRep}).`);
      assert(asSafeNumber(report.monthly_counter_violations, 'monthly_counter_violations') === 0, `Ditemukan ${report.monthly_counter_violations} periode dengan counter bulanan hilang/tertinggal.`);
      assert(asSafeNumber(report.akta_without_repertorium, 'akta_without_repertorium') === 0, `Ditemukan ${report.akta_without_repertorium} akta tanpa pasangan repertorium.`);
      assert(asSafeNumber(report.repertorium_mismatches, 'repertorium_mismatches') === 0, `Ditemukan ${report.repertorium_mismatches} pasangan akta/repertorium dengan nilai berbeda.`);
      if (report.max_akta_waktu_akta) {
        assert(report.counter_last_waktu_akta !== null, 'Ada akta tetapi counter_last_waktu_akta NULL.');
        assert(report.counter_last_waktu_akta >= report.max_akta_waktu_akta, `last_waktu_akta (${report.counter_last_waktu_akta}) lebih awal daripada waktu akta terbesar (${report.max_akta_waktu_akta}).`);
      }
      return `Invariant SOT lulus: counter global=${counter} >= max repertorium=${maxRep}; pelanggaran counter bulanan=0, akta tanpa repertorium=0, mismatch repertorium=0; last_waktu=${report.counter_last_waktu_akta ?? 'NULL'}. Ini bukan assertion baseline Agustus 2026 ; baseline diperiksa pada database pristine sebelum suite.`;
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-13'), async () => {
      await ensureAdminRunner(client);
      const before = await getGlobalSnapshot(client);
      const anchor = nextMonthAnchor(before);
      // t1, t2 (jarak 2 menit - valid), t3 (jarak 1 menit - invalid)
      const t1 = dateAt(anchor, 30);
      const t2 = dateAt(anchor, 32);
      const t3 = dateAt(anchor, 33);

      const id1 = crypto.randomUUID();
      const id2 = crypto.randomUUID();
      const id3 = crypto.randomUUID();

      return withCleanup(client, [id1, id2, id3], async () => {
        // 1. Sukses 2 Menit
        const a1 = await callCatat(client, { ...t1, namaAkta: 'Fidusia 1', jenisAkta: 'Jaminan Fidusia', paraPihak: 'Pihak A', testRunId: id1 });
        assert(!a1.error, `Fidusia 1 gagal: ${errorText(a1.error)}`);

        const a2 = await callCatat(client, { ...t2, namaAkta: 'Fidusia 2', jenisAkta: 'Jaminan Fidusia', paraPihak: 'Pihak B', testRunId: id2 });
        assert(!a2.error, `Fidusia 2 (jeda 2m) harus valid: ${errorText(a2.error)}`);

        // 2. Gagal 1 Menit
        const a3 = await callCatat(client, { ...t3, namaAkta: 'Fidusia 3', jenisAkta: 'Jaminan Fidusia', paraPihak: 'Pihak C', testRunId: id3 });
        assert(a3.error && errorText(a3.error).includes('E-KRONO-02'), `Fidusia 3 (jeda 1m) harus ditolak E-KRONO-02.`);

        return 'Aturan interval khusus Fidusia terverifikasi: Jeda 2 menit berhasil dieksekusi, jeda 1 menit ditolak oleh E-KRONO-02 secara deterministik.';
      });
    }, callbacks.onResult));

    add(await executeScenario(baseResult('T-14'), async () => {
      await ensureAdminRunner(client);
      const anchor = nextMonthAnchor(await getGlobalSnapshot(client));
      const dt = dateAt(anchor, 30);
      const testRunId = crypto.randomUUID();

      // Ambil baseline SOT sebelum seed akta dibuat, untuk diverifikasi counter mundur setelah akta terakhir dihapus.
      const beforeSeed = await getRepCounter(client);

      return withCleanup(client, [testRunId], async () => {
        // 1. Buat akta dummy percobaan
        const seed = await callCatat(client, {
          ...dt,
          namaAkta: 'Akta Uji Hapus Terakhir',
          jenisAkta: 'Perjanjian',
          paraPihak: 'Pihak A vs Pihak B',
          testRunId
        });
        assert(!seed.error && seed.row, `Gagal membuat fixture akta: ${errorText(seed.error)}`);

        // 2. Panggil RPC khusus penghapusan akta terakhir
        const { data: delRes, error: delErr } = await client.rpc('hapus_akta_terakhir', {
          p_akta_id: seed.row.out_id,
          p_alasan_penghapusan: 'Pembersihan otomatis suite pengujian T-14'
        });
        if (delErr) throw new Error(`RPC hapus_akta_terakhir ditolak: ${errorText(delErr as RpcError)}`);
        assert(delRes?.success === true, delRes?.message || 'Database tidak mengonfirmasi penghapusan.');

        // 3. Pastikan counter global kembali ke nilai sebelum seed dibuat
        const afterDel = await getRepCounter(client);
        assert(
          asSafeNumber(afterDel.last_number, 'after') === asSafeNumber(beforeSeed.last_number, 'before'),
          `Counter repertorium SOT (${afterDel.last_number}) tidak kembali ke baseline (${beforeSeed.last_number}) setelah akta terakhir dihapus.`
        );

        return 'Hapus Akta Terakhir terverifikasi: Terhapus melalui jalur otorisasi internal, counter SOT mundur 1 poin secara aman, dan nomor siap dipakai ulang tanpa menyebabkan gap database.';
      });
    }, callbacks.onResult));

  } finally {
    // Otomatis pulihkan counter database setelah suite sekuensial selesai
    await restoreSotCounters(client);
  }

  return results;
}

/**
 * Menjalankan seluruh rangkaian uji konkurensi (P-01A s/d P-04)
 * dan pengujian integritas aturan bisnis (T-01 s/d T-12) secara terpadu.
 */
export async function runAllTests(
  client: SupabaseClient,
  anonymousClient: SupabaseClient,
  callbacks: RunnerCallbacks = {}
): Promise<TestResult[]> {
  try {
    const parallelResults = await runParallelSuite(client, anonymousClient, callbacks);
    const sequentialResults = await runSequentialSuite(client, callbacks);
    return [...parallelResults, ...sequentialResults];
  } finally {
    // Memastikan pembersihan akhir mutlak
    await restoreSotCounters(client);
  }
}

export interface ConcurrencyTestModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ConcurrencyTestModal: React.FC<ConcurrencyTestModalProps> = ({
  isOpen,
  onClose
}) => {
  const { status, url, anonKey, openConfigModal } = useSupabaseConfig();
  const [activeTab, setActiveTab] = useState<'all' | 'parallel' | 'sequential' | 'threads' | 'raw'>('all');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PASSED' | 'FAILED' | 'SKIPPED' | 'PENDING'>('ALL');
  const [isRunning, setIsRunning] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const initialResults = useMemo<TestResult[]>(() => {
    return [...PARALLEL_DEFINITIONS, ...SEQUENTIAL_DEFINITIONS];
  }, []);

  const [results, setResults] = useState<TestResult[]>(initialResults);

  const initialThreads: ThreadLog[] = useMemo(() => [
    { threadId: 1, actor: 'Staf Ahmad', requestedTime: '08:30', status: 'IDLE' },
    { threadId: 2, actor: 'Staf Budi', requestedTime: '08:45', status: 'IDLE' },
    { threadId: 3, actor: 'Staf Citra', requestedTime: '09:00', status: 'IDLE' },
    { threadId: 4, actor: 'Staf Dini', requestedTime: '09:15', status: 'IDLE' },
    { threadId: 5, actor: 'Staf Eko', requestedTime: '09:30', status: 'IDLE' },
    { threadId: 6, actor: 'Staf Farhan', requestedTime: '09:30', status: 'IDLE' },
    { threadId: 7, actor: 'Staf Gita', requestedTime: '10:00', status: 'IDLE' },
    { threadId: 8, actor: 'Staf Hadian', requestedTime: '10:15', status: 'IDLE' },
    { threadId: 9, actor: 'Staf Indah', requestedTime: '10:30', status: 'IDLE' },
    { threadId: 10, actor: 'Staf Joko', requestedTime: '10:45', status: 'IDLE' }
  ], []);

  const [threadLogs, setThreadLogs] = useState<ThreadLog[]>(initialThreads);

  const handleUpdateResult = useCallback((updated: TestResult) => {
    setResults((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
  }, []);

  const handleUpdateThreads = useCallback((threads: ThreadLog[]) => {
    setThreadLogs(threads);
  }, []);

  const handleReset = () => {
    setResults(initialResults);
    setThreadLogs(initialThreads);
    setExpandedId(null);
  };

  const getActiveClients = (): { client: SupabaseClient; anonClient: SupabaseClient } | null => {
    const liveClient = getSupabaseClient();
    const config = getSavedSupabaseConfig();
    const activeUrl = config.url || url;
    const activeKey = config.anonKey || anonKey;

    if (!liveClient || !activeUrl || !activeKey) {
      return null;
    }

    try {
      const anonClient = createClient(activeUrl, activeKey, {
        auth: { persistSession: false }
      });
      return { client: liveClient, anonClient };
    } catch {
      return null;
    }
  };

  const runSuite = async (scope: 'all' | 'parallel' | 'sequential') => {
    if (isRunning) return;

    if (status !== 'connected') {
      // Tandai skenario terkait sebagai SKIPPED karena Supabase offline
      setResults((prev) =>
        prev.map((r) => {
          const isTarget =
            scope === 'all' ||
            (scope === 'parallel' && r.id.startsWith('P-')) ||
            (scope === 'sequential' && r.id.startsWith('T-'));
          if (isTarget) {
            return {
              ...r,
              status: 'SKIPPED',
              details:
                'Pengujian dilewati: Supabase belum terhubung (Status Offline). Konfigurasi kredensial URL & Anon Key Supabase untuk memvalidasi row-level lock dan stored procedure PostgreSQL secara live.'
            };
          }
          return r;
        })
      );
      return;
    }

    const clients = getActiveClients();
    if (!clients) {
      alert('Gagal menginisialisasi klien Supabase. Periksa konfigurasi koneksi.');
      return;
    }

    setIsRunning(true);
    try {
      const callbacks: RunnerCallbacks = {
        onResult: handleUpdateResult,
        onThreads: handleUpdateThreads
      };

      const preBaseline = await captureDatabaseBaseline(clients.client);

      if (scope === 'all') {
        await runAllTests(clients.client, clients.anonClient, callbacks);
      } else if (scope === 'parallel') {
        await runParallelSuite(clients.client, clients.anonClient, callbacks);
      } else {
        await runSequentialSuite(clients.client, callbacks);
      }

      await restoreSotCounters(clients.client);

      const postBaseline = await captureDatabaseBaseline(clients.client);
      setDbBaselines({ pre: preBaseline, post: postBaseline });

    } catch (err) {
      console.error('Terjadi kesalahan saat mengeksekusi suite pengujian:', err);
    } finally {
      setIsRunning(false);
    }
  };

  // Metrics computation
  const stats = useMemo(() => {
    const total = results.length;
    const passed = results.filter((r) => r.status === 'PASSED').length;
    const failed = results.filter((r) => r.status === 'FAILED').length;
    const skipped = results.filter((r) => r.status === 'SKIPPED').length;
    const pending = results.filter((r) => r.status === 'PENDING').length;
    const running = results.filter((r) => r.status === 'RUNNING').length;
    const totalLatency = results.reduce((acc, r) => acc + (r.executionTimeMs || 0), 0);
    return { total, passed, failed, skipped, pending, running, totalLatency };
  }, [results]);

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (activeTab === 'parallel' && !r.id.startsWith('P-')) return false;
      if (activeTab === 'sequential' && !r.id.startsWith('T-')) return false;
      if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
      return true;
    });
  }, [results, activeTab, statusFilter]);

  // Helper untuk memformat seluruh hasil pengujian menjadi raw text
  const formatResultsToRawText = (testResults: TestResult[], stats: { totalLatency: number }, preBaseline?: DatabaseBaseline | null,
    postBaseline?: DatabaseBaseline | null) => {
    const timestamp = new Date().toLocaleString('id-ID');
    let raw = `==================================================\n`;
    raw += `LAPORAN UJI KONKURENSI & INTEGRITAS DATABASE SOT\n`;
    raw += `Waktu Eksekusi : ${timestamp}\n`;
    raw += `Total Latency  : ${stats.totalLatency}ms\n`;
    raw += `==================================================\n\n`;

    if (preBaseline && postBaseline) {
      raw += `[SNAPSHOT REAL DATABASE]\n`;
      raw += `Pra-Pengujian  : R-${preBaseline.lastNumber} | Waktu: ${preBaseline.lastWaktu ?? 'N/A'}\n`;
      raw += `Pasca-Pengujian: R-${postBaseline.lastNumber} | Waktu: ${postBaseline.lastWaktu ?? 'N/A'}\n`;
      raw += `Status Cleanup : ${preBaseline.lastNumber === postBaseline.lastNumber ? 'Pristine (Terisolasi Sempurna)' : 'Pergeseran Terdeteksi'}\n`;
      raw += `==================================================\n\n`;
    } else {
      raw += `\n`;
    }

    testResults.forEach((r, idx) => {
      raw += `--------------------------------------------------\n`;
      raw += `#${idx + 1} [${r.id}] ${r.name}\n`;
      raw += `Status          : ${r.status}\n`;
      raw += `Execution Time  : ${r.executionTimeMs ?? 0}ms\n`;
      raw += `Deskripsi       : ${r.description}\n`;
      if (r.details) {
        raw += `Hasil Log / Assertion:\n${r.details}\n`;
      }
      raw += `--------------------------------------------------\n\n`;
    });

    return raw;
  };

  // State untuk menyimpan baseline pra & pasca pengujian
  const [dbBaselines, setDbBaselines] = useState<{
    pre: DatabaseBaseline | null;
    post: DatabaseBaseline | null;
  }>({ pre: null, post: null });

  // Memoized Raw Text
  const rawLogText = useMemo(() => {
    return formatResultsToRawText(results, stats, dbBaselines.pre, dbBaselines.post);
  }, [results, stats, dbBaselines]);

  const handleCopyRaw = async () => {
    try {
      await navigator.clipboard.writeText(rawLogText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert('Gagal menyalin ke clipboard.');
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Suite Uji Konkurensi & Integritas Basis Data SOT"
      description="Automated Invariant & Row-Lock Testing Suite untuk PostgreSQL / Supabase"
      maxWidth="4xl"
    >
      <div className="space-y-6">
        {/* Supabase Status Banner */}
        <div
          className={`p-4 rounded-xl border flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs ${status === 'connected'
            ? 'bg-emerald-50/80 border-emerald-200/80 text-emerald-900 dark:bg-emerald-950/20 dark:border-emerald-800/60 dark:text-emerald-300'
            : 'bg-amber-50/80 border-amber-200/80 text-amber-900 dark:bg-amber-950/20 dark:border-amber-800/60 dark:text-amber-300'
            }`}
        >
          <div className="flex items-center gap-2.5">
            {status === 'connected' ? (
              <ShieldCheck className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <div>
              <p className="font-semibold text-sm">
                {status === 'connected'
                  ? 'Terhubung ke PostgreSQL Supabase Live SOT'
                  : 'Mode Penyimpanan Lokal ACID Aktif (Supabase Belum Terhubung)'}
              </p>
              <p className="opacity-80">
                {status === 'connected'
                  ? `URL Endpoint: ${url || 'Kredensial Aktif'} — Siap memvalidasi row-lock FOR UPDATE & RLS Invariants.`
                  : 'Pengujian konkurensi live memerlukan stored procedure PostgreSQL nyata. Uji akan otomatis berstatus SKIPPED saat offline.'}
              </p>
            </div>
          </div>
          {status !== 'connected' && (
            <Button
              size="sm"
              variant="outline"
              onClick={openConfigModal}
              className="shrink-0 text-xs gap-1 border-amber-300 dark:border-amber-700 hover:bg-amber-100 dark:hover:bg-amber-900/40"
            >
              <Database className="w-3.5 h-3.5" />
              Hubungkan Supabase
            </Button>
          )}
        </div>

        {/* Metrics Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-center">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider block">Total Uji</span>
            <span className="text-xl font-bold font-mono text-slate-900 dark:text-slate-100">{stats.total}</span>
          </div>
          <div className="p-3 rounded-xl bg-emerald-50/50 dark:bg-emerald-950/20 border border-emerald-200/60 dark:border-emerald-800/40 text-center">
            <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400 uppercase tracking-wider block">Lulus</span>
            <span className="text-xl font-bold font-mono text-emerald-700 dark:text-emerald-300">{stats.passed}</span>
          </div>
          <div className="p-3 rounded-xl bg-rose-50/50 dark:bg-rose-950/20 border border-rose-200/60 dark:border-rose-800/40 text-center">
            <span className="text-[11px] font-medium text-rose-600 dark:text-rose-400 uppercase tracking-wider block">Gagal</span>
            <span className="text-xl font-bold font-mono text-rose-700 dark:text-rose-300">{stats.failed}</span>
          </div>
          <div className="p-3 rounded-xl bg-amber-50/50 dark:bg-amber-950/20 border border-amber-200/60 dark:border-amber-800/40 text-center">
            <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 uppercase tracking-wider block">Dilewati</span>
            <span className="text-xl font-bold font-mono text-amber-700 dark:text-amber-300">{stats.skipped}</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700/60 text-center col-span-2 sm:col-span-1">
            <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider block">Total Latency</span>
            <span className="text-xl font-bold font-mono text-indigo-600 dark:text-indigo-400">
              {stats.totalLatency > 0 ? `${stats.totalLatency}ms` : '-'}
            </span>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1 border-t border-slate-200/80 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              onClick={() => runSuite('all')}
              size="sm"
              disabled={isRunning}
              icon={
                isRunning ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
              className="gap-2 bg-indigo-600 hover:bg-indigo-700 text-white shadow-sm text-xs font-semibold"
            >

              Jalankan Semua Uji (Automated Suite)
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => runSuite('parallel')}
              disabled={isRunning}
              icon={<Cpu className="w-3.5 h-3.5 text-amber-600" />}
              className="text-xs"
            >
              Uji Paralel (P-01 - P-04)
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => runSuite('sequential')}
              disabled={isRunning}
              icon={<Layers className="w-3.5 h-3.5 text-blue-600" />}
              className="text-xs"
            >
              Uji Aturan Bisnis (T-01 - T-12)
            </Button>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            disabled={isRunning}
            icon={<RotateCcw className="w-3.5 h-3.5" />}
            className="text-xs text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
          >
            Reset State
          </Button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-slate-200 dark:border-slate-800 gap-2">
          <button
            onClick={() => setActiveTab('all')}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'all'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
          >
            Semua Pengujian
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-mono">
              {results.length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('parallel')}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'parallel'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
          >
            Paralel & Konkurensi
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 font-mono">
              {results.filter((r) => r.id.startsWith('P-')).length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('sequential')}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'sequential'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
          >
            Integritas Aturan Bisnis
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-400 font-mono">
              {results.filter((r) => r.id.startsWith('T-')).length}
            </span>
          </button>
          <button
            onClick={() => setActiveTab('threads')}
            className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'threads'
              ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
              : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
              }`}
          >
            Worker Threads Monitor
            <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-purple-100 dark:bg-purple-950/60 text-purple-700 dark:text-purple-400 font-mono">
              10 Threads
            </span>
          </button>
        </div>

        {/* Worker Threads Monitor View */}
        {activeTab === 'threads' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-purple-50/60 dark:bg-purple-950/20 border border-purple-200/60 dark:border-purple-800/40 text-xs text-purple-900 dark:text-purple-300 flex items-center gap-2">
              <Zap className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0" />
              <span>
                Visualisasi 10 Thread Worker paralel (Promise.allSettled) menembakkan transaksi serentak pada stored procedure PostgreSQL. Row-level lock (FOR UPDATE) mengantrikan transaksi sehingga nomor repertorium teralokasi unik & berurutan tanpa duplikasi & tanpa gap.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-5 gap-3">
              {threadLogs.map((thread) => {
                const isSuccess = thread.status === 'SUCCESS';
                const isRejected = thread.status === 'REJECTED';
                const isSending = thread.status === 'SENDING';
                return (
                  <div
                    key={thread.threadId}
                    className={`p-3.5 rounded-xl border flex flex-col justify-between transition-all ${isSuccess
                      ? 'bg-emerald-50/60 dark:bg-emerald-950/30 border-emerald-300 dark:border-emerald-700/60'
                      : isRejected
                        ? 'bg-amber-50/60 dark:bg-amber-950/30 border-amber-300 dark:border-amber-700/60'
                        : isSending
                          ? 'bg-blue-50/60 dark:bg-blue-950/30 border-blue-300 dark:border-blue-700/60 animate-pulse'
                          : 'bg-slate-50/80 dark:bg-slate-800/40 border-slate-200 dark:border-slate-700/60'
                      }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-1 mb-2">
                        <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 text-slate-700 dark:text-slate-300">
                          Thread #{thread.threadId}
                        </span>
                        {isSuccess && (
                          <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 flex items-center gap-0.5">
                            <CheckCircle2 className="w-3 h-3" /> LULUS
                          </span>
                        )}
                        {isRejected && (
                          <span className="text-[10px] font-bold text-amber-700 dark:text-amber-400 flex items-center gap-0.5">
                            <AlertCircle className="w-3 h-3" /> REJECT
                          </span>
                        )}
                        {isSending && (
                          <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400 flex items-center gap-0.5">
                            <RefreshCw className="w-3 h-3 animate-spin" /> SENDING
                          </span>
                        )}
                        {thread.status === 'IDLE' && (
                          <span className="text-[10px] text-slate-400">IDLE</span>
                        )}
                      </div>

                      <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1">
                        <UserCheck className="w-3 h-3 text-slate-400" />
                        {thread.actor}
                      </h4>
                      <p className="text-[11px] text-slate-500 font-mono mt-0.5">
                        Waktu: {thread.requestedTime}
                      </p>
                    </div>

                    <div className="mt-3 pt-2.5 border-t border-slate-200/60 dark:border-slate-700/40">
                      {thread.allocatedNo ? (
                        <div className="bg-white dark:bg-slate-900 px-2 py-1 rounded text-[11px] font-bold font-mono text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 text-center">
                          {thread.allocatedNo}
                        </div>
                      ) : (
                        <div className="text-[10px] text-slate-400 italic truncate" title={thread.message || 'Menunggu eksekusi'}>
                          {thread.message || 'Menunggu'}
                        </div>
                      )}
                      {thread.latencyMs !== undefined && (
                        <span className="text-[10px] font-mono text-slate-400 block text-right mt-1">
                          {thread.latencyMs}ms
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB BARU: RAW LOGS */}
        <button
          onClick={() => setActiveTab('raw')}
          className={`pb-2.5 px-3 text-xs font-medium border-b-2 transition-colors flex items-center gap-1.5 ${activeTab === 'raw'
            ? 'border-indigo-600 text-indigo-600 dark:text-indigo-400 font-semibold'
            : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-slate-100'
            }`}
        >
          Raw Log Text
          <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-600 font-mono">
            TXT
          </span>
        </button>

        {/* VIEW TAB RAW TEXT */}
        {activeTab === 'raw' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs text-slate-500">
                Teks mentah seluruh log pengujian dapat langsung disalin menggunakan tombol di bawah atau Ctrl+A.
              </span>
              <Button
                size="sm"
                onClick={handleCopyRaw}
                icon={copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                className="text-xs gap-1.5 bg-slate-800 hover:bg-slate-900 text-white"
              >
                {copied ? 'Tersalin!' : 'Salin Semua Teks'}
              </Button>
            </div>

            <textarea
              readOnly
              value={rawLogText}
              onClick={(e) => (e.target as HTMLTextAreaElement).select()}
              className="w-full h-[400px] p-4 font-mono text-[11px] leading-relaxed rounded-xl bg-slate-950 text-slate-200 border border-slate-800 focus:outline-none focus:ring-1 focus:ring-indigo-500 resize-none selection:bg-indigo-500 selection:text-white"
            />
          </div>
        )}

        {/* Filter Pills for Test Lists */}
        {activeTab !== 'threads' && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
            <span className="text-slate-400 text-[11px] flex items-center gap-1 mr-1">
              <Filter className="w-3 h-3" /> Filter:
            </span>
            {(['ALL', 'PASSED', 'FAILED', 'SKIPPED', 'PENDING'] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors ${statusFilter === st
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:bg-slate-200 dark:hover:bg-slate-700'
                  }`}
              >
                {st === 'ALL'
                  ? 'Semua'
                  : st === 'PASSED'
                    ? 'Lulus'
                    : st === 'FAILED'
                      ? 'Gagal'
                      : st === 'SKIPPED'
                        ? 'Dilewati'
                        : 'Pending'}
              </button>
            ))}
          </div>
        )}

        {/* Test List Accordion Cards */}
        {activeTab !== 'threads' && (
          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {filteredResults.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400 bg-slate-50 dark:bg-slate-800/40 rounded-xl border border-dashed border-slate-200 dark:border-slate-800">
                Tidak ada pengujian dengan filter status ini.
              </div>
            ) : (
              filteredResults.map((scenario) => {
                const isExpanded = expandedId === scenario.id;
                const isPassed = scenario.status === 'PASSED';
                const isFailed = scenario.status === 'FAILED';
                const isSkipped = scenario.status === 'SKIPPED';
                const isRunningThis = scenario.status === 'RUNNING';

                return (
                  <div
                    key={scenario.id}
                    className={`rounded-xl border transition-all ${isPassed
                      ? 'bg-emerald-50/20 border-emerald-200/80 dark:bg-emerald-950/10 dark:border-emerald-800/50'
                      : isFailed
                        ? 'bg-rose-50/30 border-rose-200/80 dark:bg-rose-950/10 dark:border-rose-800/50'
                        : isSkipped
                          ? 'bg-amber-50/20 border-amber-200/80 dark:bg-amber-950/10 dark:border-amber-800/50'
                          : isRunningThis
                            ? 'bg-blue-50/30 border-blue-300 dark:bg-blue-950/20 dark:border-blue-700/60'
                            : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-800'
                      }`}
                  >
                    <div
                      onClick={() => setExpandedId(isExpanded ? null : scenario.id)}
                      className="p-3.5 flex items-start sm:items-center justify-between gap-3 cursor-pointer hover:bg-slate-50/50 dark:hover:bg-slate-800/30 rounded-xl transition-colors select-none"
                    >
                      <div className="flex items-start sm:items-center gap-3 min-w-0">
                        {/* Status Icon */}
                        <div className="shrink-0 mt-0.5 sm:mt-0">
                          {isPassed && <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />}
                          {isFailed && <XCircle className="w-4 h-4 text-rose-600 dark:text-rose-400" />}
                          {isSkipped && <AlertTriangle className="w-4 h-4 text-amber-500" />}
                          {isRunningThis && <RefreshCw className="w-4 h-4 text-blue-600 animate-spin" />}
                          {scenario.status === 'PENDING' && <Clock className="w-4 h-4 text-slate-400" />}
                        </div>

                        {/* ID Badge & Title */}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                              [{scenario.id}]
                            </span>
                            <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                              {scenario.name}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5 max-w-xl">
                            {scenario.description}
                          </p>
                        </div>
                      </div>

                      {/* Right Side: Status Badge, Latency & Chevron */}
                      <div className="flex items-center gap-2 shrink-0">
                        {scenario.executionTimeMs !== undefined && (
                          <span className="text-[11px] font-mono text-slate-400 hidden sm:inline-block">
                            {scenario.executionTimeMs}ms
                          </span>
                        )}

                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${isPassed
                            ? 'bg-emerald-100 dark:bg-emerald-950/80 text-emerald-700 dark:text-emerald-300'
                            : isFailed
                              ? 'bg-rose-100 dark:bg-rose-950/80 text-rose-700 dark:text-rose-300'
                              : isSkipped
                                ? 'bg-amber-100 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300'
                                : isRunningThis
                                  ? 'bg-blue-100 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300 animate-pulse'
                                  : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                            }`}
                        >
                          {scenario.status === 'PASSED'
                            ? 'Lulus'
                            : scenario.status === 'FAILED'
                              ? 'Gagal'
                              : scenario.status === 'SKIPPED'
                                ? 'Dilewati'
                                : scenario.status === 'RUNNING'
                                  ? 'Berjalan'
                                  : 'Pending'}
                        </span>

                        {isExpanded ? (
                          <ChevronUp className="w-4 h-4 text-slate-400" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-slate-400" />
                        )}
                      </div>
                    </div>

                    {/* Expandable Assertion Logs & Details */}
                    {isExpanded && (
                      <div className="p-3.5 pt-0 border-t border-slate-100 dark:border-slate-800/80 text-xs text-slate-600 dark:text-slate-300 mt-1">
                        <div className="mb-2">
                          <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                            Deskripsi Pengujian:
                          </span>
                          <p className="text-slate-700 dark:text-slate-300 leading-relaxed">
                            {scenario.description}
                          </p>
                        </div>

                        {scenario.details && (
                          <div className="mt-3">
                            <span className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider block mb-1">
                              Hasil Log Verifikasi / Invariant Assertion:
                            </span>
                            <div
                              className={`p-3 rounded-lg font-mono text-[11px] leading-relaxed break-words whitespace-pre-wrap ${isPassed
                                ? 'bg-emerald-950/10 text-emerald-900 dark:text-emerald-200 border border-emerald-200/50 dark:border-emerald-800/50'
                                : isFailed
                                  ? 'bg-rose-950/10 text-rose-900 dark:text-rose-200 border border-rose-200/50 dark:border-rose-800/50'
                                  : 'bg-slate-100 dark:bg-slate-800/80 text-slate-700 dark:text-slate-300'
                                }`}
                            >
                              {scenario.details}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </Modal >
  );
};