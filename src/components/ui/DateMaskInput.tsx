import React, { useRef } from 'react';
import { formatDateIndoFull, getTodayDateString, getPeriodeMonth } from '../../utils/dateFormatter';
import { Calendar as CalendarIcon, Clock } from 'lucide-react';

interface DateMaskInputProps {
  label?: string;
  value: string; // YYYY-MM-DD
  onChange: (value: string) => void;
  helperText?: string;
  required?: boolean;
  disabled?: boolean;
  className?: string;
}

export const DateMaskInput: React.FC<DateMaskInputProps> = ({
  label = 'Tanggal Akta',
  value,
  onChange,
  helperText,
  required = false,
  disabled = false,
  className = ''
}) => {
  const hiddenInputRef = useRef<HTMLInputElement>(null);

  const displayFormatted = formatDateIndoFull(value) || 'Pilih Tanggal';

  const handleContainerClick = () => {
    if (disabled) return;
    if (hiddenInputRef.current) {
      if ('showPicker' in hiddenInputRef.current) {
        try {
          hiddenInputRef.current.showPicker();
          return;
        } catch {
          // fallback to focus
        }
      }
      hiddenInputRef.current.focus();
    }
  };

  const setQuickDate = (dateVal: string) => {
    if (disabled) return;
    onChange(dateVal);
  };

  return (
    <div className={`space-y-1.5 ${className}`}>
      {label && (
        <div className="flex items-center justify-between">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
            Mask: ID (DD MMMM YYYY)
          </span>
        </div>
      )}

      <div className="relative">
        {/* Hidden / Underlying Native Date Input */}
        <input
          ref={hiddenInputRef}
          type="date"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          required={required}
          disabled={disabled}
          className="absolute inset-0 opacity-0 pointer-events-auto cursor-pointer w-full h-full z-10"
          tabIndex={0}
          aria-label={label}
        />

        {/* Visible Stylized UI Mask Container */}
        <div
          onClick={handleContainerClick}
          className={`flex items-center justify-between w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs sm:text-sm shadow-2xs transition-all cursor-pointer hover:border-sky-400 dark:hover:border-sky-600 focus-within:ring-3 focus-within:ring-sky-500/15 focus-within:border-sky-500 ${
            disabled ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-7 h-7 rounded-lg bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0 border border-sky-100 dark:border-sky-900/60">
              <CalendarIcon className="w-3.5 h-3.5" />
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 dark:text-slate-100 font-display tracking-tight text-xs sm:text-sm truncate">
                {displayFormatted}
              </p>
              <p className="text-[10px] font-mono text-slate-400">
                Nilai Sistem: {value || '-'}
              </p>
            </div>
          </div>

          <span className="text-[11px] font-medium text-slate-400 shrink-0 px-2 py-1 rounded-md bg-slate-50 dark:bg-slate-800/80 border border-slate-200/60 dark:border-slate-700/60">
            Ganti...
          </span>
        </div>
      </div>

      {/* Quick shortcuts */}
      <div className="flex items-center justify-between gap-1 flex-wrap pt-0.5">
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setQuickDate(getTodayDateString())}
            className={`text-[10px] px-2 py-0.5 rounded-md font-medium border transition-colors cursor-pointer ${
              value === getTodayDateString()
                ? 'bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/60 dark:text-sky-300 dark:border-sky-800 font-semibold'
                : 'bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60 hover:bg-slate-100'
            }`}
          >
            Hari Ini ({formatDateIndoFull(getTodayDateString())})
          </button>
          <button
            type="button"
            onClick={() => setQuickDate(getPeriodeMonth(getTodayDateString()))}
            className="text-[10px] px-2 py-0.5 rounded-md font-medium border bg-slate-50 dark:bg-slate-800/60 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700/60 hover:bg-slate-100 transition-colors cursor-pointer"
          >
            Awal Bulan Ini
          </button>
        </div>

        {helperText && (
          <p className="text-[10px] text-slate-400 dark:text-slate-500">
            {helperText}
          </p>
        )}
      </div>
    </div>
  );
};