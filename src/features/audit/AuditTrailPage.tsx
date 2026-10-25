import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { fetchAuditLogs } from '../../services/auditService';
import { AuditLog, AuditAction } from '../../types';
import { formatDateTimeId } from '../../utils/dateFormatter';
import {
  ShieldAlert,
  Search,
  Eye,
  CheckCircle2,
  XCircle,
  FileText,
  Lock,
  ArrowRight,
  ShieldCheck,
  X
} from 'lucide-react';

export const AuditTrailPage: React.FC = () => {
  const { activeRole } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const loadLogs = async () => {
    setIsLoading(true);
    const data = await fetchAuditLogs(activeRole);
    let filtered = [...data];

    if (actionFilter !== 'ALL') {
      filtered = filtered.filter(l => l.action === actionFilter);
    }

    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      filtered = filtered.filter(l =>
        l.actor_name.toLowerCase().includes(q) ||
        (l.record_identifier && l.record_identifier.toLowerCase().includes(q)) ||
        l.action.toLowerCase().includes(q)
      );
    }

    setLogs(filtered);
    setIsLoading(false);
  };

  useEffect(() => {
    loadLogs();
  }, [activeRole, actionFilter, searchQuery]);

  const actionBadgeColors: Record<AuditAction, string> = {
    INSERT: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800',
    UPDATE: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800',
    CANCEL: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800',
    DELETE: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200/80 dark:border-red-800',
    BATCH_COMMIT: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800',
    BATCH_REJECT: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800',
    ROLE_CHANGE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Title & Privacy Policy Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2 tracking-tight">
            <span>Log Audit Imutabel (Immutable Audit Trail)</span>
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Merekam seluruh mutasi data secara permanen (append-only). Dilarang UPDATE, DELETE, atau TRUNCATE (NFR-08).
          </p>
        </div>

        {activeRole === 'ADMIN' && (
          <div className="px-3.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-1.5 shadow-2xs">
            <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Kerahasiaan BR-16: Nilai para pihak pada snapshot before/after disamarkan secara otomatis.</span>
          </div>
        )}
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[220px]">
          <Input
            placeholder="Cari aktor, nomor akta, atau aksi..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
            rightElement={
              searchQuery ? (
                <button onClick={() => setSearchQuery('')} className="p-1 text-slate-400 hover:text-slate-600">
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>

        <div className="w-56">
          <Select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            options={[
              { value: 'ALL', label: 'Semua Jenis Aksi' },
              { value: 'INSERT', label: 'INSERT (Akta Baru)' },
              { value: 'CANCEL', label: 'CANCEL (Pembatalan)' },
              { value: 'UPDATE', label: 'UPDATE (Koreksi Non-Nomor)' },
              { value: 'DELETE', label: 'DELETE (Penghapusan Akta)' },
              { value: 'BATCH_COMMIT', label: 'BATCH_COMMIT' },
              { value: 'BATCH_REJECT', label: 'BATCH_REJECT' }
            ]}
          />
        </div>
      </div>

      {/* Audit Log Table */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-3 px-4 w-52">Waktu (WIB)</th>
                <th className="py-3 px-4 w-36">Aksi</th>
                <th className="py-3 px-4 w-44">Aktor & Peran</th>
                <th className="py-3 px-4">Identitas Record</th>
                <th className="py-3 px-4 w-28">Alamat IP</th>
                <th className="py-3 px-4 w-24 text-right">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-400 font-sans">
                    Belum ada riwayat audit event tercatat.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap font-sans font-medium text-[11px]">
                      {formatDateTimeId(log.created_at, false)}
                    </td>
                    <td className="py-3 px-4 font-sans font-bold">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] inline-block font-bold tracking-wide ${actionBadgeColors[log.action]}`}>
                        {log.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-sans">
                      <div className="font-semibold text-slate-900 dark:text-slate-100">
                        {log.actor_name}
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                        {log.actor_role}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-sans font-semibold text-slate-800 dark:text-slate-200">
                      {log.record_identifier || log.table_name}
                    </td>
                    <td className="py-3 px-4 text-slate-400 text-[11px]">
                      {log.ip_address}
                    </td>
                    <td className="py-3 px-4 text-right font-sans">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setSelectedLog(log)}
                        icon={<Eye className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />}
                        className="h-7 text-[11px]"
                      >
                        State
                      </Button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* State Diff Modal */}
      {selectedLog && (
        <Modal
          isOpen={Boolean(selectedLog)}
          onClose={() => setSelectedLog(null)}
          title={`Snapshot State Audit: ${selectedLog.action} · ${selectedLog.record_identifier || selectedLog.table_name}`}
          description={`Direkam pada ${formatDateTimeId(selectedLog.created_at, true)} oleh ${selectedLog.actor_name} (${selectedLog.actor_role})`}
          maxWidth="2xl"
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Before State */}
              <div className="space-y-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-500" />
                  Before State (Sebelum Perubahan)
                </span>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-64 shadow-inner">
                  <pre className="whitespace-pre-wrap leading-relaxed">
                    {selectedLog.before_state
                      ? JSON.stringify(selectedLog.before_state, null, 2)
                      : 'null (Record Baru)'}
                  </pre>
                </div>
              </div>

              {/* After State */}
              <div className="space-y-1.5">
                <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  After State (Setelah Perubahan)
                </span>
                <div className="p-3.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-950 text-slate-200 font-mono text-[11px] overflow-x-auto max-h-64 shadow-inner">
                  <pre className="whitespace-pre-wrap leading-relaxed">
                    {selectedLog.after_state
                      ? JSON.stringify(selectedLog.after_state, null, 2)
                      : 'null'}
                  </pre>
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <Button size="sm" variant="outline" onClick={() => setSelectedLog(null)}>
                Tutup
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};