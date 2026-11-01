import React, { useState, useRef, useEffect } from 'react';
import { formatDateIndoFull, getTodayDateString } from '../../utils/dateFormatter';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface DateRangeFilterInputProps {
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  onChange: (range: { startDate: string; endDate: string }) => void;
  placeholder?: string;
  className?: string;
}

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const NAMA_HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const DateRangeFilterInput: React.FC<DateRangeFilterInputProps> = ({
  startDate,
  endDate,
  onChange,
  placeholder = 'Pilih Rentang Tanggal',
  className = ''
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  // Inisialisasi tampilan bulan & tahun berdasarkan startDate atau tanggal hari ini
  const initialDateStr = startDate || getTodayDateString();
  const [viewYear, setViewYear] = useState<number>(() => {
    const parts = initialDateStr.split('-');
    return parseInt(parts[0], 10) || new Date().getFullYear();
  });
  const [viewMonth, setViewMonth] = useState<number>(() => {
    const parts = initialDateStr.split('-');
    return (parseInt(parts[1], 10) || 1) - 1;
  });

  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen]);

  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const rawFirstDay = new Date(viewYear, viewMonth, 1).getDay();
  const firstDayOffset = (rawFirstDay + 6) % 7;

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };

  // Logika Pemilihan Rentang Tanggal (Flight Booking Style)
  const handleSelectDay = (day: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const formattedDate = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

    if (!startDate || (startDate && endDate)) {
      // Klik Pertama: Set tanggal mulai & reset tanggal akhir
      onChange({ startDate: formattedDate, endDate: '' });
    } else if (startDate && !endDate) {
      // Klik Kedua: Set tanggal akhir
      if (formattedDate < startDate) {
        // Jika tanggal yang diklik lebih awal dari startDate, jadikan startDate baru
        onChange({ startDate: formattedDate, endDate: '' });
      } else {
        onChange({ startDate, endDate: formattedDate });
        setIsOpen(false);
      }
    }
  };

  const handleClear = (e: React.MouseEvent) => {
    e.stopPropagation();
    onChange({ startDate: '', endDate: '' });
    setHoverDate(null);
  };

  // Teks Tampilan Label
  const getDisplayText = () => {
    if (startDate && endDate) {
      return `${formatDateIndoFull(startDate)} - ${formatDateIndoFull(endDate)}`;
    }
    if (startDate) {
      return `${formatDateIndoFull(startDate)} - Pilih Tanggal Akhir`;
    }
    return placeholder;
  };

  return (
    <div className={`relative ${className}`} ref={containerRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setIsOpen(!isOpen)}
        className={`w-full flex items-center justify-between gap-2 rounded-xl border bg-slate-50/50 dark:bg-slate-900/60 px-3.5 py-2 text-xs sm:text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-all duration-150 cursor-pointer ${
          isOpen
            ? 'border-sky-500 ring-1 ring-sky-500'
            : 'border-slate-200 dark:border-slate-700/80 hover:border-slate-300 dark:hover:border-slate-600'
        }`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <CalendarIcon className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className={`truncate font-sans ${startDate ? 'text-slate-800 dark:text-slate-200 font-medium' : 'text-slate-400 dark:text-slate-500'}`}>
            {getDisplayText()}
          </span>
        </div>

        {(startDate || endDate) && (
          <span
            role="button"
            onClick={handleClear}
            className="p-0.5 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 shrink-0 transition-colors"
            title="Reset rentang tanggal"
          >
            <X className="w-3 h-3" />
          </span>
        )}
      </button>

      {/* Popover Kalender Rentang */}
      {isOpen && (
        <div className="absolute left-0 z-50 mt-1.5 w-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-xl animate-in fade-in zoom-in-95 duration-100">
          {/* Header Navigasi Bulan */}
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={handlePrevMonth}
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>

            <span className="font-bold text-xs text-slate-900 dark:text-slate-100 font-sans">
              {NAMA_BULAN[viewMonth]} {viewYear}
            </span>

            <button
              type="button"
              onClick={handleNextMonth}
              className="p-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          {/* Baris Nama Hari */}
          <div className="grid grid-cols-7 gap-1 text-center mb-1">
            {NAMA_HARI.map((dayName) => (
              <div key={dayName} className="text-[10px] font-bold text-slate-400 py-0.5">
                {dayName}
              </div>
            ))}
          </div>

          {/* Grid Hari Kalender */}
          <div className="grid grid-cols-7 gap-y-1 gap-x-0 text-center">
            {Array.from({ length: firstDayOffset }).map((_, idx) => (
              <div key={`empty-${idx}`} className="h-8" />
            ))}

            {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
              const dateString = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
              
              const isStart = dateString === startDate;
              const isEnd = dateString === endDate;

              // Tentukan apakah tanggal berada di dalam rentang terpilih atau hover
              const effectiveEnd = endDate || (startDate && hoverDate && hoverDate >= startDate ? hoverDate : '');
              const isInRange = startDate && effectiveEnd && dateString > startDate && dateString < effectiveEnd;

              return (
                <div
                  key={day}
                  onMouseEnter={() => startDate && !endDate && setHoverDate(dateString)}
                  className={`h-8 flex items-center justify-center relative ${
                    isInRange ? 'bg-sky-50 dark:bg-sky-950/60' : ''
                  } ${isStart && (endDate || hoverDate) ? 'rounded-l-lg bg-sky-50 dark:bg-sky-950/60' : ''} ${
                    isEnd ? 'rounded-r-lg bg-sky-50 dark:bg-sky-950/60' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => handleSelectDay(day, e)}
                    className={`h-8 w-8 rounded-lg text-xs font-mono flex items-center justify-center transition-all cursor-pointer ${
                      isStart || isEnd
                        ? 'bg-sky-600 text-white font-bold shadow-xs'
                        : isInRange
                        ? 'text-sky-900 dark:text-sky-200 font-semibold hover:bg-sky-200 dark:hover:bg-sky-900'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {day}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Status Keterangan Petunjuk */}
          <div className="mt-3 pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
            <span>
              {!startDate
                ? 'Pilih tanggal mulai'
                : !endDate
                ? 'Pilih tanggal akhir'
                : 'Rentang aktif'}
            </span>
            {(startDate || endDate) && (
              <button
                type="button"
                onClick={handleClear}
                className="text-sky-600 dark:text-sky-400 font-normal hover:underline cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};