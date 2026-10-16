import React from 'react';
import {
  Menu,
  Sun,
  Moon,
  Database,
  CheckCircle2,
  PlaySquare,
  FileCode2,
  UserCheck,
  Shield,
  Layers
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import { UserRole } from '../../types';

interface TopbarProps {
  onOpenMobileMenu: () => void;
  pageTitle: string;
  onOpenTestModal: () => void;
  onOpenSqlModal: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  onOpenMobileMenu,
  pageTitle,
  onOpenTestModal,
  onOpenSqlModal
}) => {
  const { activeRole, switchRole, currentUser } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { status, openConfigModal } = useSupabaseConfig();

  const roleLabels: Record<UserRole, { label: string; badge: string; desc: string }> = {
    STAF_INPUT: { label: 'Staf Input', badge: 'Entri', desc: 'Entri presisi & koreksi akta miliknya' },
    NOTARIS: { label: 'Notaris', badge: 'Pengawas', desc: 'Pengawasan penuh & pembatalan resmi' },
    ADMIN: { label: 'Admin', badge: 'Sistem', desc: 'Konfigurasi teknis & migrasi (Pihak dirahasiakan)' }
  };

  return (
    <header className="h-16 px-4 md:px-6 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-4 sticky top-0 z-30 transition-colors">
      {/* Zone 1: Mobile Hamburger & Page Context */}
      <div className="flex items-center gap-3">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          aria-label="Buka navigasi mobile"
        >
          <Menu className="w-5 h-5" />
        </button>

        <div>
          <h1 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2 tracking-tight">
            <span>{pageTitle}</span>
          </h1>
          <p className="text-[11px] text-slate-400 dark:text-slate-500 hidden sm:block">
            Kantor Notaris & PPAT Lia Amalia, S.H. · Kota Cirebon
          </p>
        </div>
      </div>

      {/* Zone 2: Modern Segmented Role Switcher (SRS Phase 1 Confirmed Choice) */}
      <div className="flex items-center gap-2">
        <div className="hidden lg:flex items-center bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700/60 shadow-2xs text-xs">
          {(['STAF_INPUT', 'NOTARIS', 'ADMIN'] as UserRole[]).map(role => {
            const isSelected = activeRole === role;
            return (
              <button
                key={role}
                onClick={() => switchRole(role)}
                title={roleLabels[role].desc}
                className={`px-3 py-1.5 rounded-lg font-medium transition-all duration-150 flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <span>{roleLabels[role].label}</span>
                <span
                  className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                    isSelected
                      ? 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'
                      : 'bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {roleLabels[role].badge}
                </span>
              </button>
            );
          })}
        </div>

        {/* Small screen role dropdown */}
        <div className="lg:hidden flex items-center">
          <select
            value={activeRole}
            onChange={(e) => switchRole(e.target.value as UserRole)}
            className="text-xs font-medium bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-2.5 py-1.5 text-slate-800 dark:text-slate-200"
          >
            <option value="STAF_INPUT">Peran: Staf Input</option>
            <option value="NOTARIS">Peran: Notaris</option>
            <option value="ADMIN">Peran: Admin</option>
          </select>
        </div>
      </div>

      {/* Zone 3: Actions & System Tools */}
      <div className="flex items-center gap-2">
        {/* Supabase Status Pill */}
        <button
          onClick={openConfigModal}
          className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all duration-150 cursor-pointer shadow-2xs ${
            status === 'connected'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/80 hover:bg-emerald-100/70'
              : 'bg-slate-50/90 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700 hover:bg-slate-100'
          }`}
          title="Status & Pengaturan Basis Data Supabase"
        >
          <Database className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {status === 'connected' ? 'Supabase Aktif' : 'Engine Lokal'}
          </span>
          <span
            className={`w-2 h-2 rounded-full shrink-0 ${
              status === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
            }`}
          />
        </button>

        {/* SQL Script Viewer */}
        <button
          onClick={onOpenSqlModal}
          className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer"
          title="Lihat Skrip SQL Migrasi & Stored Procedure (Supabase)"
          aria-label="Skrip SQL"
        >
          <FileCode2 className="w-4 h-4" />
        </button>

        {/* Automated Concurrency Test Trigger (SRS 6.5) */}
        <button
          onClick={onOpenTestModal}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-sky-50 to-indigo-50 dark:from-sky-950/50 dark:to-indigo-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/80 hover:from-sky-100 hover:to-indigo-100 dark:hover:from-sky-900/60 dark:hover:to-indigo-900/60 transition-all cursor-pointer shadow-2xs"
          title="Jalankan Pengujian Konkurensi & Integritas Otomatis (T-01 - T-12)"
        >
          <PlaySquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
          <span className="hidden md:inline">Uji Konkurensi</span>
        </button>

        {/* Dark Mode Toggle */}
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer"
          aria-label="Ganti mode gelap/terang"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};
