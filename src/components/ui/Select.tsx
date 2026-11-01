import React from 'react';
import { ChevronDown } from 'lucide-react';

interface SelectOption {
  value: string;
  label: string;
}

interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  options: SelectOption[];
  error?: string;
  helperText?: string;
}

export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({
  label,
  options,
  error,
  helperText,
  className = '',
  id,
  ...props
}, ref) => {
  const selectId = id || (label ? `select-${label.toLowerCase().replace(/\s+/g, '-')}` : undefined);

  // Periksa apakah ada override ukuran teks dari className (misal: text-xs, text-[11px])
  const hasTextSizeClass = /\btext-(xs|sm|base|lg|xl|\[.+?\])\b/.test(className);

  return (
    <div className="w-full">
      {label && (
        <label
          htmlFor={selectId}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5"
        >
          {label}
          {props.required && <span className="text-rose-500 ml-1">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={`w-full rounded-xl border bg-slate-50/50 dark:bg-slate-900/60 px-3.5 py-2 pr-9 text-slate-900 dark:text-slate-100 focus:bg-white dark:focus:bg-slate-900 focus:outline-none transition-all duration-150 appearance-none cursor-pointer ${
            !hasTextSizeClass ? 'text-xs sm:text-sm' : ''
          } ${
            error
              ? 'border-rose-400 dark:border-rose-600 focus:border-rose-500 focus:ring-3 focus:ring-rose-500/15'
              : 'border-slate-200 dark:border-slate-800 focus:border-sky-500 dark:focus:border-sky-500 focus:ring-3 focus:ring-sky-500/15 shadow-2xs'
          } ${className}`}
          {...props}
        >
          {options.map(opt => (
            <option 
              key={opt.value} 
              value={opt.value} 
              className="bg-white dark:bg-slate-900 py-1 text-slate-900 dark:text-slate-100"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none text-slate-400">
          <ChevronDown className="w-4 h-4" />
        </div>
      </div>
      {error ? (
        <p className="mt-1 text-xs text-rose-600 dark:text-rose-400 font-medium">{error}</p>
      ) : helperText ? (
        <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{helperText}</p>
      ) : null}
    </div>
  );
});

Select.displayName = 'Select';