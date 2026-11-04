import React, { useState, useRef, useEffect } from 'react';
import { Clock, ChevronDown, Check } from 'lucide-react';

interface TimePicker24Props {
  value: string; // "HH:mm" e.g. "09:00", "14:30", "16:45"
  onChange: (val: string) => void;
  label?: string;
  helperText?: string;
  disabled?: boolean;
  compact?: boolean;
  required?: boolean;
}

export function TimePicker24({
  value,
  onChange,
  label,
  helperText,
  disabled = false,
  compact = false,
  required = false
}: TimePicker24Props) {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Local state for free typing before blur/commit
  const [typedValue, setTypedValue] = useState<string>(value || '08:00');

  // Sync internal typed value when external value changes
  useEffect(() => {
    if (value) {
      setTypedValue(value);
    }
  }, [value]);

  const [hours, minutes] = value && value.includes(':') ? value.split(':') : ['09', '00'];

  const hoursList = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, '0'));
  // 5-minute increments for easy legal deed spacing + quick minute chips
  const minutesList = [
    '00', '05', '10', '15', '20', '25',
    '30', '35', '40', '45', '50', '55'
  ];

  const quickPresets = ['08:00', '09:00', '10:00', '11:00', '13:00', '14:00', '15:00', '16:00', '16:45'];

  // Handle typing in input
  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let raw = e.target.value;
    // Allow digits and colon
    raw = raw.replace(/[^\d:]/g, '');

    // Auto-insert colon if user types 4 digits e.g. 1645 -> 16:45
    if (raw.length === 4 && !raw.includes(':')) {
      raw = `${raw.slice(0, 2)}:${raw.slice(2)}`;
    }

    setTypedValue(raw);

    // If matches complete HH:mm, validate and propagate immediately
    if (/^\d{2}:\d{2}$/.test(raw)) {
      const [h, m] = raw.split(':').map(Number);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        onChange(raw);
      }
    }
  };

  const handleInputBlur = () => {
    // Validate on blur
    if (/^\d{1,2}:\d{1,2}$/.test(typedValue)) {
      const [rawH, rawM] = typedValue.split(':').map(Number);
      const safeH = Math.min(23, Math.max(0, isNaN(rawH) ? 9 : rawH));
      const safeM = Math.min(59, Math.max(0, isNaN(rawM) ? 0 : rawM));
      const normalized = `${String(safeH).padStart(2, '0')}:${String(safeM).padStart(2, '0')}`;
      setTypedValue(normalized);
      onChange(normalized);
    } else if (/^\d{1,2}$/.test(typedValue)) {
      const safeH = Math.min(23, Math.max(0, parseInt(typedValue, 10)));
      const normalized = `${String(safeH).padStart(2, '0')}:00`;
      setTypedValue(normalized);
      onChange(normalized);
    } else {
      // Revert to valid value
      setTypedValue(value || '09:00');
    }
  };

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

  const selectHour = (h: string) => {
    const newVal = `${h}:${minutes || '00'}`;
    setTypedValue(newVal);
    onChange(newVal);
  };

  const selectMinute = (m: string) => {
    const newVal = `${hours || '09'}:${m}`;
    setTypedValue(newVal);
    onChange(newVal);
  };

  const applyPreset = (preset: string) => {
    setTypedValue(preset);
    onChange(preset);
  };

  return (
    <div className="space-y-1.5" ref={containerRef}>
      {label && (
        <div className="flex items-center justify-between h5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
            {label} {required && <span className="text-rose-500">*</span>}
          </label>
          <span className="text-[10px] font-mono text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950/50 px-1.5 py-0.5 rounded border border-sky-200/60 dark:border-sky-800/60">
            24 Jam WIB
          </span>
        </div>
      )}

      <div className="relative">
        {/* Integrated Manual Input + "Pilih Jam" Dropdown Control */}
        <div
          className={`flex items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xs transition-all focus-within:border-sky-500 focus-within:ring-3 focus-within:ring-sky-500/15 ${
            disabled ? 'opacity-50 cursor-not-allowed bg-slate-100 dark:bg-slate-800' : ''
          } ${compact ? 'px-2 py-1' : 'px-3 py-1.5 sm:py-2'}`}
        >
          {/* Clock Icon */}
          <Clock className={`text-slate-400 shrink-0 mr-2 ${compact ? 'w-3.5 h-3.5' : 'w-4 h-4'}`} />

          {/* Manual Input for Jam (HH:mm) */}
          <input
            ref={inputRef}
            type="text"
            inputMode="numeric"
            pattern="[0-9]{2}:[0-9]{2}"
            maxLength={5}
            placeholder="09:00"
            disabled={disabled}
            value={typedValue}
            onChange={handleInputChange}
            onBlur={handleInputBlur}
            aria-label="Input manual jam akta (HH:mm)"
            title="Ketik manual jam (contoh: 16:45, 09:30)"
            className={`w-full font-mono font-semibold text-slate-900 dark:text-slate-100 bg-transparent border-none outline-none focus:ring-0 placeholder:text-slate-400 ${
              compact ? 'text-xs py-0.5' : 'text-xs sm:text-sm 1'
            }`}
          />

          <span className="text-[11px] font-mono text-slate-400 mr-2 shrink-0 select-none">
            WIB
          </span>

          {/* "Pilih Jam" Button with Scroll Down Icon (ChevronDown) */}
          <button
            type="button"
            disabled={disabled}
            onClick={() => setIsOpen(!isOpen)}
            className={`flex items-center gap-1.5 font-medium rounded-lg text-slate-700 dark:text-slate-300 bg-slate-100 hover:bg-sky-50 hover:text-sky-700 dark:bg-slate-800 dark:hover:bg-sky-950/60 dark:hover:text-sky-300 border border-slate-200/80 dark:border-slate-700 transition-colors shrink-0 cursor-pointer select-none ${
              compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2.5 py-1 text-xs'
            }`}
            title="Buka pemilih jam scroll-down"
          >
            <span>Pilih Jam</span>
            <ChevronDown className={`transition-transform duration-200 ${isOpen ? 'rotate-180 text-sky-600' : 'text-slate-400'} ${compact ? 'w-3 h-3' : 'w-3.5 h-3.5'}`} />
          </button>
        </div>

        {/* Scroll Down Popover */}
        {isOpen && (
          <div className="absolute right-0 sm:left-0 z-50 mt-2 w-72 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 shadow-2xl backdrop-blur-md animate-in fade-in zoom-in-95 duration-150">
            {/* Header with Quick Presets */}
            <div className="pb-2.5 mb-2.5 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5 text-sky-500" />
                  <span>Pilih Jam Cepat (WIB)</span>
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 font-bold">
                  {typedValue || '09:00'} WIB
                </span>
              </div>

              {/* Quick Preset Chips */}
              <div className="flex flex-wrap gap-1">
                {quickPresets.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => applyPreset(p)}
                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                      typedValue === p
                        ? 'bg-sky-600 text-white border-sky-600 font-bold'
                        : 'bg-slate-50 dark:bg-slate-800/80 text-slate-600 dark:text-slate-400 border-slate-200/60 dark:border-slate-700 hover:bg-sky-50 hover:text-sky-700'
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>

            {/* Scroll Columns: Hours and Minutes */}
            <div className="flex gap-2">
              {/* Scroll Column: Hours */}
              <div className="flex-1">
                <p className="mb-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Jam (00 - 23)
                </p>
                <div className="max-h-48 overflow-y-auto pr-1 space-y-1 scrollbar-thin">
                  {hoursList.map((h) => (
                    <button
                      key={h}
                      type="button"
                      onClick={() => selectHour(h)}
                      className={`flex w-full items-center justify-center rounded-lg px-2 py-1.5 font-mono text-xs transition cursor-pointer ${
                        hours === h
                          ? 'bg-sky-600 font-bold text-white shadow-xs'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {h}
                    </button>
                  ))}
                </div>
              </div>

              <div className="w-px bg-slate-200 dark:border-slate-800 my-1" />

              {/* Scroll Column: Minutes */}
              <div className="flex-1">
                <p className="mb-1.5 text-center text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  Menit
                </p>
                <div className="max-h-48 overflow-y-auto pl-1 space-y-1 scrollbar-thin">
                  {minutesList.map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => selectMinute(m)}
                      className={`flex w-full items-center justify-center rounded-lg px-2 py-1.5 font-mono text-xs transition cursor-pointer ${
                        minutes === m
                          ? 'bg-sky-600 font-bold text-white shadow-xs'
                          : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {m}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Footer action button */}
            <div className="pt-2.5 mt-2.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
              <span className="text-[10px] text-slate-400">Atau ketik langsung di kolom input</span>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="px-3 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Terapkan</span>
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
}
