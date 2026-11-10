import React, { useState, useRef, useEffect } from 'react';
import { formatDateIndoFull, getTodayDateString, parseDateIdToIso } from '../../utils/dateFormatter';
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react';

interface DatePickerInputProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  minDate?: string;
  maxDate?: string;
}

const NAMA_BULAN = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const NAMA_HARI = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'];

export const DateMaskInput: React.FC<DatePickerInputProps> = ({
  label = 'Tanggal Akta',
  value = getTodayDateString(),
  onChange,
  helperText,
  required = false,
  disabled = false,
  className = '',
  minDate,
  maxDate = getTodayDateString()
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const nativeInputRef = useRef<HTMLInputElement>(null);

  const isoValue = parseDateIdToIso(value) || getTodayDateString();

  // Parse initial year, month, day from value
  const initialDate = isoValue ? new Date(isoValue + 'T00:00:00') : new Date();
  const [viewYear, setViewYear] = useState<number>(
    isNaN(initialDate.getFullYear()) ? new Date().getFullYear() : initialDate.getFullYear()
  );
  const [viewMonth, setViewMonth] = useState<number>(
    isNaN(initialDate.getMonth()) ? new Date().getMonth() : initialDate.getMonth()
  );

  // When value changes from outside, update view month and year
  useEffect(() => {
    if (value) {
      const parts = value.split('-');
      if (parts.length === 3) {
        const y = parseInt(parts[0], 10);
        const m = parseInt(parts[1], 10) - 1;
        if (!isNaN(y) && !isNaN(m)) {
          setViewYear(y);
          setViewMonth(m);
        }
      }
    }
  }, [value]);

  // Click outside listener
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

  const displayFormatted = formatDateIndoFull(value) || formatDateIndoFull(getTodayDateString());

  const isDateDisabled = (date: string): boolean => {
    return (
      (minDate !== undefined && date < minDate) ||
      (maxDate !== undefined && date > maxDate)
    );
  };

  // Calculate days in month and starting day offset
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const rawFirstDay = new Date(viewYear, viewMonth, 1).getDay(); // 0 is Sunday
  const firstDayOffset = (rawFirstDay + 6) % 7; // Convert to 0 = Monday, ..., 6 = Sunday

  const handlePrevMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear(viewYear - 1);
    } else {
      setViewMonth(viewMonth - 1);
    }
  };

  const handleNextMonth = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear(viewYear + 1);
    } else {
      setViewMonth(viewMonth + 1);
    }
  };

  const handleSelectDay = (day: number, e: React.MouseEvent) => {
    e.stopPropagation();
    const formattedDate = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    if (isDateDisabled(formattedDate)) return;
    onChange(formattedDate);
    setIsOpen(false);
  };

  const handleSelectToday = (e: React.MouseEvent) => {
    e.stopPropagation();
    const today = getTodayDateString();
    if (isDateDisabled(today)) return;
    onChange(today);
    const parts = today.split('-');
    setViewYear(parseInt(parts[0], 10));
    setViewMonth(parseInt(parts[1], 10) - 1);
    setIsOpen(false);
  };

  // Trigger native browser date picker dialog if supported
  const openNativePicker = (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      if (nativeInputRef.current) {
        if (typeof (nativeInputRef.current as any).showPicker === 'function') {
          (nativeInputRef.current as any).showPicker();
          return;
        }
        nativeInputRef.current.focus();
      }
    } catch {
      setIsOpen(!isOpen);
    }
  };

  // Determine if a day is currently selected
  const isDaySelected = (day: number) => {
    if (!value) return false;
    const [y, m, d] = value.split('-').map(Number);
    return y === viewYear && m === viewMonth + 1 && d === day;
  };

  // Determine if a day is today
  const isDayToday = (day: number) => {
    const todayStr = getTodayDateString();
    const [y, m, d] = todayStr.split('-').map(Number);
    return y === viewYear && m === viewMonth + 1 && d === day;
  };



  const minMonthKey = minDate ? minDate.slice(0, 7) : undefined;
  const maxMonthKey = maxDate ? maxDate.slice(0, 7) : undefined;
  // const currentMonthKey =
  //   `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}`;

  const prevMonthDate = new Date(viewYear, viewMonth - 1, 1);
  const prevMonthKey =
    `${prevMonthDate.getFullYear()}-${String(prevMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const nextMonthDate = new Date(viewYear, viewMonth + 1, 1);
  const nextMonthKey =
    `${nextMonthDate.getFullYear()}-${String(nextMonthDate.getMonth() + 1).padStart(2, '0')}`;

  const canGoPrev = !minMonthKey || prevMonthKey >= minMonthKey;
  const canGoNext = !maxMonthKey || nextMonthKey <= maxMonthKey;

  return (
    <div className={`space-y-1.5 ${className}`} ref={containerRef}>
      {label && (
        <div className="flex items-center justify-between">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
            Format ID
          </span>
        </div>
      )}

      <div className="relative">
        {/* Hidden native input for form compatibility & showPicker */}
        <input
          ref={nativeInputRef}
          type="date"
          value={value}
          min={minDate}
          max={maxDate}
          disabled={disabled}
          onChange={(e) => {
            const selectedDate = e.target.value;

            if (selectedDate && !isDateDisabled(selectedDate)) {
              onChange(selectedDate);
            }
          }}
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
        />

        {/* Main Trigger Button */}
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          onClick={() => {
            if (!disabled) setIsOpen(!isOpen);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              if (!disabled) setIsOpen(!isOpen);
            }
          }}
          className={`flex items-center justify-between w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-1.5 sm:py-2 text-xs sm:text-sm shadow-2xs transition-all cursor-pointer hover:border-sky-400 dark:hover:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15 focus:border-sky-500 select-none ${disabled ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''
            }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/60">
              <CalendarIcon className="w-3.5 h-3.5" />
            </div>
            <p className="font-semibold text-slate-900 dark:text-slate-100 font-display tracking-tight text-xs sm:text-sm truncate">
              {displayFormatted}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={openNativePicker}
              className="text-[11px] font-medium text-sky-700 dark:text-sky-300 px-2 py-0.5 rounded-md bg-sky-50 dark:bg-sky-950/60 border border-sky-200/80 dark:border-sky-800/80 cursor-pointer"
              title="Buka pemilih tanggal sistem"
            >
              Ubah
            </button>
          </div>
        </div>

        {/* Interactive Calendar Popover */}
        {isOpen && (
          <div className="absolute left-0 z-50 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
            {/* Calendar Header: Month, Year, and Navigation Arrows */}
            <div className="flex items-center justify-between pb-3 mb-2 border-b border-slate-100 dark:border-slate-800">
              <button
                type="button"
                onClick={handlePrevMonth}
                disabled={!canGoPrev}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                title="Bulan sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              <div className="text-center">
                <span className="font-bold text-xs sm:text-sm text-slate-900 dark:text-slate-100 font-display">
                  {NAMA_BULAN[viewMonth]} {viewYear}
                </span>
              </div>

              <button
                type="button"
                onClick={handleNextMonth}
                disabled={!canGoNext}
                className="p-1.5 rounded-lg text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                title="Bulan berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Days of week header */}
            <div className="grid grid-cols-7 gap-1 text-center mb-1">
              {NAMA_HARI.map((dayName) => (
                <div
                  key={dayName}
                  className="text-[10px] font-bold text-slate-400 dark:text-slate-500 py-1"
                >
                  {dayName}
                </div>
              ))}
            </div>

            {/* Calendar Grid of Days */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {/* Empty leading slots */}
              {Array.from({ length: firstDayOffset }).map((_, idx) => (
                <div key={`empty-${idx}`} className="h-8" />
              ))}

              {/* Days of month */}
              {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((day) => {
                const dateString =
                  `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;

                const selected = isDaySelected(day);
                const today = isDayToday(day);
                const dateDisabled = disabled || isDateDisabled(dateString);

                return (
                  <button
                    key={day}
                    type="button"
                    disabled={dateDisabled}
                    onClick={(e) => handleSelectDay(day, e)}
                    className={`h-8 w-8 mx-auto rounded-lg text-xs font-mono flex items-center justify-center transition-all ${dateDisabled
                      ? 'text-slate-300 dark:text-slate-700 cursor-not-allowed opacity-50'
                      : 'cursor-pointer'
                      } ${selected
                        ? 'bg-sky-600 text-white font-bold shadow-xs'
                        : today
                          ? 'border border-sky-400 text-sky-600 dark:text-sky-400 font-semibold hover:bg-sky-50 dark:hover:bg-sky-950/50'
                          : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>

            {/* Bottom Footer: Quick Today Button & Close */}
            <div className="mt-3 pt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <button
                type="button"
                disabled={isDateDisabled(getTodayDateString())}
                onClick={handleSelectToday}
                className="text-[11px] font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
              >
                Pilih Hari Ini
              </button>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setIsOpen(false);
                }}
                className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </div>

      {helperText && (
        <p className="text-[10px] text-slate-400 dark:text-slate-500">
          {helperText}
        </p>
      )}
    </div>
  );
};