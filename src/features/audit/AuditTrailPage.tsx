import React, { useState, useEffect } from 'react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Select } from '../../components/ui/Select';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../context/AuthContext';
import { fetchPaginatedAuditLogs } from '../../services/auditService';
import { AuditLog, AuditAction } from '../../types';
import { formatDateTimeId, splitDateTimeId } from '../../utils/dateFormatter';
import {
  Search,
  Eye,
  FileText,
  Lock,
  ShieldCheck,
  X,
  RefreshCw,
  Loader2,
  ChevronsLeft,
  ChevronLeft,
  ChevronsRight,
  ChevronRight
} from 'lucide-react';
import { DateRangeFilterInput } from '../../components/ui/DateRangeFilter';

export const AuditTrailPage: React.FC = () => {
  const { activeRole } = useAuth();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('ALL');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [selectedLog, setSelectedLog] = useState<AuditLog | null>(null);
  const [isLoading, setIsLoading] = useState(false);


  // Pagination states
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  // Debounce search query to reduce database queries
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

const loadLogs = async () => {
  setIsLoading(true);
  try {
    let formattedStartDate: string | undefined = undefined;
    let formattedEndDate: string | undefined = undefined;

    if (startDate) {
      // Konversi awal hari (00:00:00.000) ke ISO String murni
      const start = new Date(`${startDate}T00:00:00`);
      formattedStartDate = start.toISOString();
    }

    if (endDate) {
      // Konversi akhir hari (23:59:59.999) ke ISO String murni
      const end = new Date(`${endDate}T23:59:59.999`);
      formattedEndDate = end.toISOString();
    }

    const result = await fetchPaginatedAuditLogs({
      page,
      pageSize,
      searchQuery: debouncedSearch,
      actionFilter,
      startDate: formattedStartDate,
      endDate: formattedEndDate,
      userRole: activeRole
    });

    setLogs(result.data);
    setTotalCount(result.totalCount);
    setTotalPages(result.totalPages);
  } catch (error) {
    console.error('Error fetching audit logs:', error);
  } finally {
    setIsLoading(false);
  }
};

  useEffect(() => {
    loadLogs();
  }, [page, pageSize, debouncedSearch, actionFilter, startDate, endDate, activeRole]);

  // Generate pagination page numbers with smart ellipsis
  const getPageNumbers = () => {
    const delta = 1;
    const range: (number | string)[] = [];
    const left = Math.max(2, page - delta);
    const right = Math.min(totalPages - 1, page + delta);

    range.push(1);
    if (left > 2) {
      range.push('...');
    }
    for (let i = left; i <= right; i++) {
      range.push(i);
    }
    if (right < totalPages - 1) {
      range.push('...');
    }
    if (totalPages > 1) {
      range.push(totalPages);
    }
    return range;
  };

  const actionBadgeColors: Record<AuditAction, string> = {
    INSERT: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300 border border-emerald-200/80 dark:border-emerald-800',
    UPDATE: 'bg-sky-50 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800',
    CANCEL: 'bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 border border-rose-200/80 dark:border-rose-800',
    DELETE: 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-300 border border-red-200/80 dark:border-red-800',
    BATCH_COMMIT: 'bg-purple-50 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300 border border-purple-200/80 dark:border-purple-800',
    BATCH_REJECT: 'bg-amber-50 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300 border border-amber-200/80 dark:border-amber-800',
    ROLE_CHANGE: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300 border border-slate-200 dark:border-slate-700'
  };


  const hasActiveFilters = Boolean(searchQuery || actionFilter !== 'ALL' || startDate || endDate);

  const resetFilters = () => {
    setSearchQuery('');
    setDebouncedSearch('');
    setActionFilter('ALL');
    setStartDate('');
    setEndDate('');
    setPage(1);
  };

  return (
    <div className="space-y-6 max-w-6xl">
      {/* Title & Privacy Policy Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <span>Jejak Audit</span>
            <Lock className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Merekam seluruh mutasi data secara permanen (append-only). Seluruh log terkunci dan tidak dapat dimodifikasi (NFR-08).
          </p>
        </div>

        <div className="flex items-center gap-2">
          {activeRole === 'ADMIN' && (
            <div className="px-3.5 py-1.5 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 text-[11px] text-amber-900 dark:text-amber-200 font-semibold flex items-center gap-1.5 shadow-2xs">
              <ShieldCheck className="w-4 h-4 text-amber-600 shrink-0" />
              <span>Kerahasiaan BR-16: Nilai para pihak pada snapshot disamarkan.</span>
            </div>
          )}

          <Button
            size="sm"
            variant="outline"
            onClick={loadLogs}
            disabled={isLoading}
            icon={isLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <RefreshCw className="w-3.5 h-3.5" />}
            className="h-9 px-3 text-xs"
            title="Muat Ulang Log Audit"
          >
            Segarkan
          </Button>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="p-4 sm:p-5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs flex flex-wrap items-center gap-3">
        {/* Search */}
        <div className="flex-1 min-w-[220px]">
          <Input
            placeholder="Cari aktor, nomor akta, aksi, atau IP..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="w-4 h-4" />}
            rightElement={
              searchQuery ? (
                <button
                  onClick={() => {
                    setSearchQuery('');
                    setPage(1);
                  }}
                  className="p-1 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              ) : undefined
            }
          />
        </div>

        {/* Action Filter */}
        <div className="w-52">
          <Select
            className="text-xs"
            value={actionFilter}
            onChange={(e) => {
              setActionFilter(e.target.value);
              setPage(1);
            }}
            options={[
              { value: 'ALL', label: 'Semua Jenis Aksi' },
              { value: 'INSERT', label: 'INSERT (Akta Baru)' },
              { value: 'CANCEL', label: 'CANCEL (Pembatalan)' },
              { value: 'UPDATE', label: 'UPDATE (Koreksi Non-Nomor)' },
              { value: 'DELETE', label: 'DELETE (Penghapusan Akta)' },
              { value: 'BATCH_COMMIT', label: 'BATCH_COMMIT' },
              { value: 'BATCH_REJECT', label: 'BATCH_REJECT' },
              { value: 'ROLE_CHANGE', label: 'ROLE_CHANGE' }
            ]}
          />
        </div>

        {/* Date Range Filter: Rentang Tanggal */}
        <div className="w-72">
          <DateRangeFilterInput
            startDate={startDate}
            endDate={endDate}
            placeholder="Pilih Rentang Tanggal Filter"
            onChange={({ startDate: newStart, endDate: newEnd }) => {
              setStartDate(newStart);
              setEndDate(newEnd);
              setPage(1);
            }}
          />
        </div>

        {/* Reset Filter Button */}
        {hasActiveFilters && (
          <Button
            size="sm"
            variant="ghost"
            onClick={resetFilters}
            className="h-9 text-xs text-slate-500 hover:text-rose-600 dark:hover:text-rose-400"
          >
            Reset Filter
          </Button>
        )}
      </div>

      {/* Audit Log Table Container */}
      <div className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xs overflow-hidden relative">
        {/* Loading Overlay */}
        {isLoading && (
          <div className="absolute inset-0 bg-white/50 dark:bg-slate-900/50 backdrop-blur-[1px] flex items-center justify-center z-10">
            <div className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300">
              <Loader2 className="w-4 h-4 animate-spin text-sky-600 dark:text-sky-400" />
              <span>Memuat data audit...</span>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-center text-xs">
            <thead className="bg-slate-50/80 dark:bg-slate-950/80 border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
              <tr>
                <th className="py-3 px-4 w-48">Waktu</th>
                <th className="py-3 px-4 w-36">Aksi</th>
                <th className="py-3 px-4 w-44">Aktor & Peran</th>
                <th className="py-3 px-4">Identitas Record</th>
                <th className="py-3 px-4 w-28">Alamat IP</th>
                <th className="py-3 px-4 w-24">Detail</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 font-mono">
              {logs.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-14 text-center text-slate-400 font-sans">
                    {isLoading ? 'Memuat riwayat audit...' : 'Belum ada riwayat audit event tercatat.'}
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr key={log.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition-colors">
                    <td className="py-3 px-4 text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap font-sans font-medium text-[11px]">
                      {(() => {
                        const { date, time } = splitDateTimeId(log.created_at, false);
                        return (
                          <div className="flex flex-col gap-0.5">
                            <span>{date}</span>
                            {time && (
                              <span className="text-slate-500 dark:text-slate-400 text-[10px]">
                                {time}
                              </span>
                            )}
                          </div>
                        );
                      })()}
                    </td>
                    <td className="py-3 px-4 font-sans font-bold">
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] inline-block font-bold tracking-wide ${actionBadgeColors[log.action] || 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}>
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
                    <td className="py-3 px-4 font-sans font-semibold text-slate-800 dark:text-slate-200 text-center">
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

        {/* Pagination Controls Bar */}
        <div className="px-4 py-3.5 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          {/* Left: Record Range Summary & Per Page Selector */}
          <div className="flex flex-wrap items-center gap-3 text-slate-600 dark:text-slate-400">
            <span>
              {totalCount === 0 ? (
                'Tidak ada log audit ditemukan'
              ) : (
                <>
                  Menampilkan{' '}
                  <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                    {(page - 1) * pageSize + 1}
                  </strong>{' '}
                  -{' '}
                  <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                    {Math.min(page * pageSize, totalCount)}
                  </strong>{' '}
                  dari{' '}
                  <strong className="text-slate-900 dark:text-slate-100 font-semibold">
                    {totalCount}
                  </strong>{' '}
                  log audit
                </>
              )}
            </span>

            <div className="flex items-center gap-1.5 pl-2 sm:border-l sm:border-slate-200 dark:sm:border-slate-800">
              <span className="text-slate-500">Per halaman:</span>
              <select
                value={pageSize}
                onChange={(e) => {
                  setPageSize(Number(e.target.value));
                  setPage(1);
                }}
                className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs text-slate-800 dark:text-slate-200 font-medium focus:outline-none focus:ring-1 focus:ring-sky-500 cursor-pointer"
              >
                <option value={10}>10</option>
                <option value={15}>15</option>
                <option value={25}>25</option>
                <option value={50}>50</option>
                <option value={100}>100</option>
              </select>
            </div>
          </div>

          {/* Right: Page Navigation Buttons */}
          {totalPages > 1 && (
            <div className="flex items-center gap-1">
              {/* First Page */}
              <button
                onClick={() => setPage(1)}
                disabled={page === 1 || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Pertama"
              >
                <ChevronsLeft className="w-4 h-4" />
              </button>

              {/* Prev Page */}
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1 || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Page Number Buttons with Ellipsis */}
              <div className="flex items-center gap-1 mx-1">
                {getPageNumbers().map((item, idx) => {
                  if (item === '...') {
                    return (
                      <span
                        key={`ellipsis-${idx}`}
                        className="w-7 h-7 flex items-center justify-center text-slate-400 text-xs select-none"
                      >
                        ...
                      </span>
                    );
                  }
                  const pageNum = item as number;
                  const isCurrent = pageNum === page;
                  return (
                    <button
                      key={pageNum}
                      onClick={() => setPage(pageNum)}
                      disabled={isLoading}
                      className={`w-7 h-7 rounded-lg text-xs font-semibold transition-all cursor-pointer ${isCurrent
                        ? 'bg-blue-600 text-white shadow-xs'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                        }`}
                    >
                      {pageNum}
                    </button>
                  );
                })}
              </div>

              {/* Next Page */}
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>

              {/* Last Page */}
              <button
                onClick={() => setPage(totalPages)}
                disabled={page === totalPages || isLoading}
                className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors"
                title="Halaman Terakhir"
              >
                <ChevronsRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* State Diff Modal */}
      {/* Helper Renderer untuk Format JSON ke Key-Value */}
      {selectedLog && (
        <Modal
          isOpen={Boolean(selectedLog)}
          onClose={() => setSelectedLog(null)}
          title={`Snapshot State Audit: ${selectedLog.action} · ${selectedLog.record_identifier || selectedLog.table_name}`}
          description={`Direkam pada ${formatDateTimeId(selectedLog.created_at, true)} oleh ${selectedLog.actor_name} (${selectedLog.actor_role})`}
          maxWidth="4xl"
        >
          <div className="space-y-5 text-xs">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">

              {/* BEFORE STATE */}
              <div className="space-y-2 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-rose-500" />
                    Before State (Sebelum)
                  </span>
                  {selectedLog.before_state && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      {Object.keys(selectedLog.before_state).length} field
                    </span>
                  )}
                </div>

                <div className="flex-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 max-h-80 overflow-y-auto">
                  {!selectedLog.before_state ? (
                    <div className="h-32 flex flex-col items-center justify-center text-slate-400 gap-1 font-sans">
                      <FileText className="w-5 h-5 opacity-40" />
                      <span className="italic text-[11px]">Tidak ada data awal (Record Baru)</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 font-mono text-[11px]">
                      {Object.entries(selectedLog.before_state).filter(([key]) => key !== 'test_run_id').map(([key, value]) => {
                        const afterVal = selectedLog.after_state?.[key];
                        const isChanged = selectedLog.after_state && JSON.stringify(value) !== JSON.stringify(afterVal);

                        return (
                          <div
                            key={key}
                            className={`p-2 rounded-lg border transition-colors ${isChanged
                              ? 'bg-rose-50/70 border-rose-200/80 dark:bg-rose-950/30 dark:border-rose-900/50'
                              : 'bg-white border-slate-200/60 dark:bg-slate-800/60 dark:border-slate-700/50'
                              }`}
                          >
                            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                              {key}
                            </div>
                            <div className="mt-0.5 text-slate-800 dark:text-slate-200 break-all font-medium">
                              {typeof value === 'object' && value !== null
                                ? JSON.stringify(value)
                                : String(value ?? 'null')}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

              {/* AFTER STATE */}
              <div className="space-y-2 flex flex-col">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-500" />
                    After State (Sesudah)
                  </span>
                  {selectedLog.after_state && (
                    <span className="text-[10px] text-slate-400 font-mono">
                      {Object.keys(selectedLog.after_state).length} field
                    </span>
                  )}
                </div>

                <div className="flex-1 p-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/50 max-h-80 overflow-y-auto">
                  {!selectedLog.after_state ? (
                    <div className="h-32 flex flex-col items-center justify-center text-slate-400 gap-1 font-sans">
                      <FileText className="w-5 h-5 opacity-40" />
                      <span className="italic text-[11px]">Data dihapus (State Kosong)</span>
                    </div>
                  ) : (
                    <div className="space-y-1.5 font-mono text-[11px]">
                      {Object.entries(selectedLog.after_state).filter(([key]) => key !== 'test_run_id').map(([key, value]) => {
                        const beforeVal = selectedLog.before_state?.[key];
                        const isChanged = selectedLog.before_state && JSON.stringify(value) !== JSON.stringify(beforeVal);

                        return (
                          <div
                            key={key}
                            className={`p-2 rounded-lg border transition-colors ${isChanged
                              ? 'bg-emerald-50/70 border-emerald-200/80 dark:bg-emerald-950/30 dark:border-emerald-900/50'
                              : 'bg-white border-slate-200/60 dark:bg-slate-800/60 dark:border-slate-700/50'
                              }`}
                          >
                            <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 truncate">
                              {key}
                            </div>
                            <div className="mt-0.5 text-slate-800 dark:text-slate-200 break-all font-medium">
                              {typeof value === 'object' && value !== null
                                ? JSON.stringify(value)
                                : String(value ?? 'null')}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>

            </div>

            <div className="pt-2 flex items-center justify-between border-t border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-[11px] text-slate-500">
                <span className="inline-block w-2.5 h-2.5 rounded bg-emerald-100 border border-emerald-300 dark:bg-emerald-950 dark:border-emerald-800" />
                <span>Perubahan Data</span>
              </div>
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