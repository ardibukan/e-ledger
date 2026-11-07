
import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';

export interface BadgeSelectOption {
  value: string;
  label: string;
  badge?: string | number;
}

interface BadgeSelectProps {
  value: string;
  onChange: (value: string) => void;
  options: BadgeSelectOption[];
  placeholder?: string;
  title?: string;
  className?: string;
  triggerClassName?: string;
  menuClassName?: string;
  maxMenuHeight?: number;
  disabled?: boolean;
}

export const BadgeSelect: React.FC<BadgeSelectProps> = ({
  value,
  onChange,
  options,
  placeholder = 'Pilih opsi',
  title,
  className = '',
  triggerClassName = '',
  menuClassName = '',
  maxMenuHeight = 256,
  disabled = false,
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const selectedOption = options.find(
    option => option.value === value
  );

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setIsOpen(false);
      }
    };

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, []);

  const handleSelect = (optionValue: string) => {
    onChange(optionValue);
    setIsOpen(false);
  };

  return (
    <div
      ref={containerRef}
      className="relative w-full"
      title={title}
    >
      {/* Trigger */}
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(prev => !prev)}
        className={`w-full flex items-center justify-between gap-2
  px-3 py-2 rounded-xl
  border border-slate-200 dark:border-slate-700
  bg-slate-50 dark:bg-slate-800
  text-xs font-bold text-slate-800 dark:text-slate-200
  hover:bg-slate-100 dark:hover:bg-slate-700
  focus:outline-none focus:ring-2 focus:ring-sky-500/20
  disabled:opacity-50 cursor-pointer disabled:cursor-not-allowed
  transition-all ${triggerClassName} ${className}`}
      >
        <span className="truncate">
          {selectedOption?.label || placeholder}
        </span>

        <ChevronDown
          className={`w-4 h-4 text-slate-400 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''
            }`}
        />
      </button>

      {/* Dropdown Menu */}
      {isOpen && !disabled && (
        <div
          className={`absolute top-full right-0 mt-2 w-56 z-50
  rounded-xl border border-slate-200 dark:border-slate-700
  bg-white dark:bg-slate-900 shadow-xl overflow-hidden
  ${menuClassName}`}
        >
          <div
            role="listbox"
            aria-label={title || placeholder}
            className="overflow-y-auto p-1.5 space-y-1"
            style={{ maxHeight: maxMenuHeight }}
          >
            {options.length > 0 ? (
              options.map(option => {
                const isActive = value === option.value;

                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onClick={() => handleSelect(option.value)}
                    className={`w-full flex items-center justify-between
                      gap-2 px-3 py-2 rounded-lg text-xs text-left cursor-pointer
                      transition-colors ${isActive
                        ? 'bg-sky-50 dark:bg-sky-950/40 text-sky-700 dark:text-sky-300'
                        : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="font-semibold truncate">
                        {option.label}
                      </span>
                    </span>

                    <span className="flex items-center gap-2 shrink-0">
                      {option.badge !== undefined && (
                        <span
                          className={`px-2 py-0.5 rounded-md
                            text-[10px] font-bold font-mono ${isActive
                              ? 'bg-sky-100 dark:bg-sky-900 text-sky-700 dark:text-sky-300'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                            }`}
                        >
                          {option.badge}
                        </span>
                      )}

                    </span>
                  </button>
                );
              })
            ) : (
              <p className="text-xs text-center text-slate-400 py-4">
                Tidak ada data tersedia
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

BadgeSelect.displayName = 'BadgeSelect';
