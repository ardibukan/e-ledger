import React from 'react';
import { Loader2 } from 'lucide-react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:
  | 'primary'
  | 'secondary'
  | 'danger'
  | 'outline-danger'
  | 'outline-success'
  | 'ghost'
  | 'outline'
  | 'gradient'
  | 'green';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
  icon?: React.ReactNode;
}

export const Button: React.FC<ButtonProps> = ({
  children,
  variant = 'primary',
  size = 'md',
  isLoading = false,
  icon,
  className = '',
  disabled,
  ...props
}) => {
  const baseClasses = 'inline-flex items-center justify-center font-medium transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none rounded-xl shrink-0 cursor-pointer active:scale-[0.98] select-none min-w-0';

  const sizeClasses = {
    sm: 'text-xs px-3 py-1.5 gap-1.5 min-h-[32px] h-auto font-medium',
    md: 'text-xs sm:text-sm px-4 py-2 gap-2 min-h-[36px] sm:min-h-[40px] h-auto font-semibold',
    lg: 'text-sm sm:text-base px-5 py-2.5 gap-2.5 min-h-[44px] h-auto font-semibold'
  };

  const variantClasses = {
    primary: 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 focus-visible:ring-slate-900 dark:focus-visible:ring-sky-500 shadow-sm hover:shadow',
    gradient: 'bg-gradient-to-r from-sky-600 to-indigo-600 hover:from-sky-500 hover:to-indigo-500 text-white shadow-sm hover:shadow-md focus-visible:ring-sky-500 border-0',
green: 'bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white shadow-sm hover:shadow-md focus-visible:ring-emerald-500 border-0 dark:from-emerald-500 dark:to-teal-500 dark:hover:from-emerald-600 dark:hover:to-teal-600 dark:focus-visible:ring-emerald-400',    secondary: 'bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700/80 border border-slate-200/60 dark:border-slate-700/60',
    danger: 'bg-rose-600 text-white hover:bg-rose-700 dark:bg-rose-600 dark:hover:bg-rose-500 focus-visible:ring-rose-500 shadow-sm',
    'outline-danger': 'border border-rose-200 dark:border-rose-900/80 bg-white dark:bg-slate-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 focus-visible:ring-rose-500 shadow-xs',
    'outline-success': 'border border-emerald-200 dark:border-emerald-900/80 bg-white dark:bg-slate-900/60 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 focus-visible:ring-emerald-500 shadow-xs',
    ghost: 'text-slate-600 hover:text-slate-900 hover:bg-slate-100/80 dark:text-slate-300 dark:hover:text-white dark:hover:bg-slate-800/70',
    outline: 'border border-slate-200 dark:border-slate-700/80 bg-white dark:bg-slate-900/60 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-xs'
  };

  return (
    <button
      disabled={disabled || isLoading}
      className={`${baseClasses} ${sizeClasses[size]} ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {isLoading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
      ) : icon ? (
        <span className="shrink-0 inline-flex items-center justify-center">{icon}</span>
      ) : null}
      <span className="whitespace-normal break-words leading-tight min-w-0">{children}</span>
    </button>
  );
};