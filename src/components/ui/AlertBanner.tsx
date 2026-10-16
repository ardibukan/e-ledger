import React from 'react';
import { AlertCircle, CheckCircle2, Info, AlertTriangle } from 'lucide-react';

interface AlertBannerProps {
  type?: 'info' | 'success' | 'warning' | 'error';
  title?: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}

export const AlertBanner: React.FC<AlertBannerProps> = ({
  type = 'info',
  title,
  message,
  action,
  className = ''
}) => {
  const styles = {
    info: {
      bg: 'bg-sky-50/80 dark:bg-sky-950/30 border-sky-200/80 dark:border-sky-800/60 text-sky-950 dark:text-sky-200',
      icon: <Info className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
    },
    success: {
      bg: 'bg-emerald-50/80 dark:bg-emerald-950/30 border-emerald-200/80 dark:border-emerald-800/60 text-emerald-950 dark:text-emerald-200',
      icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
    },
    warning: {
      bg: 'bg-amber-50/80 dark:bg-amber-950/30 border-amber-200/80 dark:border-amber-800/60 text-amber-950 dark:text-amber-200',
      icon: <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
    },
    error: {
      bg: 'bg-rose-50/80 dark:bg-rose-950/30 border-rose-200/80 dark:border-rose-800/60 text-rose-950 dark:text-rose-200',
      icon: <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
    }
  };

  const selected = styles[type];

  return (
    <div className={`flex items-start gap-3 p-3.5 sm:p-4 rounded-xl border text-xs leading-relaxed shadow-xs ${selected.bg} ${className}`}>
      {selected.icon}
      <div className="flex-1">
        {title && <p className="font-bold text-xs mb-0.5 tracking-tight">{title}</p>}
        <p className="text-slate-700 dark:text-slate-300">{message}</p>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
};
