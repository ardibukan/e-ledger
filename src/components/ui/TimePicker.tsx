import React, { useState, useRef, useEffect } from 'react';
import { Clock } from 'lucide-react';

interface TimePicker24Props {
  value: string; // "HH:mm" e.g. "09:00", "14:30"
  onChange: (val: string) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
}

export function TimePicker24({
  value,
  onChange,
  label,
  helperText,
  disabled = false,
}: TimePicker24Props) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const [hours, minutes] = value && value.includes(':') ? value.split(':') : ['08', '00'];

  const hoursList = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  const minutesList = ['00', '15', '30', '45'];

  // Close dropdown on click outside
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

  return (
    <div className="space-y-1.5" ref={containerRef}>
      {label && (
        <div className="flex items-center justify-between">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label}
          </label>
          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
            24h WIB
          </span>
        </div>
      )}

      <div className="relative">
        <button
          type="button"
          disabled={disabled}
          onClick={() => setIsOpen(!isOpen)}
          className={`flex w-full items-center justify-between gap-2 text-left font-mono text-xs sm:text-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3.5 py-2.5 shadow-2xs transition-all hover:border-sky-400 dark:hover:border-sky-600 focus:outline-none focus:ring-3 focus:ring-sky-500/15 focus:border-sky-500 cursor-pointer ${
            disabled ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''
          }`}
        >
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-slate-400" />
            <span className="font-semibold text-slate-900 dark:text-slate-100">
              {value ? `${value} WIB` : 'Pilih Jam'}
            </span>
          </div>
          <span className="text-[11px] font-medium text-slate-400 px-2 py-0.5 rounded bg-slate-50 dark:bg-slate-800 border border-slate-200/60 dark:border-slate-700/60">
            Ubah
          </span>
        </button>

        {isOpen && (
          <div className="absolute left-0 z-50 mt-2 flex w-64 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
            {/* Scroll Column: Hours */}
            <div className="flex-1">
              <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Jam (24h)
              </p>
              <div className="max-h-48 overflow-y-auto pr-1 space-y-1">
                {hoursList.map((h) => (
                  <button
                    key={h}
                    type="button"
                    onClick={() => {
                      onChange(`${h}:${minutes}`);
                    }}
                    className={`flex w-full items-center justify-center rounded-lg px-2 py-1.5 font-mono text-xs transition cursor-pointer ${
                      hours === h
                        ? 'bg-sky-600 font-semibold text-white shadow-xs'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {h}
                  </button>
                ))}
              </div>
            </div>

            <div className="my-2 w-px bg-slate-200 dark:bg-slate-800" />

            {/* Scroll Column: Minutes */}
            <div className="flex-1">
              <p className="mb-2 text-center text-[10px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Menit
              </p>
              <div className="max-h-48 overflow-y-auto pl-1 space-y-1">
                {minutesList.map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onChange(`${hours}:${m}`);
                      setIsOpen(false);
                    }}
                    className={`flex w-full items-center justify-center rounded-lg px-2 py-1.5 font-mono text-xs transition cursor-pointer ${
                      minutes === m
                        ? 'bg-sky-600 font-semibold text-white shadow-xs'
                        : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {m}
                  </button>
                ))}
              </div>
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
}