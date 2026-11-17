import React, { useState, useEffect, useRef } from 'react';
import {
  Menu,
  Sun,
  Moon,
  Database,
  PlaySquare,
  FileCode2,
  Calendar,
  Clock,
  LogOut,
  User,
  ShieldCheck,
  ChevronDown,
  LogIn
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
// import { UserRole } from '../../types';

interface TopbarProps {
  onOpenMobileMenu: () => void;
  pageTitle: string;
  onOpenTestModal: () => void;
  onOpenSqlModal: () => void;
  onNavigateToProfile?: () => void;
}

export const Topbar: React.FC<TopbarProps> = ({
  onOpenMobileMenu,
  pageTitle,
  onOpenTestModal,
  onOpenSqlModal,
  onNavigateToProfile
}) => {
  const {
    currentUser,
    actualRole,
    activeRole,
    isAdmin,
    // switchRole,
    logout,
    openAuthPage,
    isAuthenticated
  } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { status, openConfigModal } = useSupabaseConfig();

  // State untuk live Hari dan Tanggal full
  const [currentDateTime, setCurrentDateTime] = useState<Date>(new Date());
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const profileMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const timer = setInterval(() => {
      setCurrentDateTime(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  // Close profile dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(event.target as Node)) {
        setIsProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Format live Hari dan Tanggal full (Bahasa Indonesia)
  const formattedFullDate = currentDateTime.toLocaleDateString('id-ID', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });

  const formattedTime = currentDateTime.toLocaleTimeString('id-ID', {
    hour: '2-digit',
    minute: '2-digit'
  });

  // const roleLabels: Record<UserRole, { label: string; badge: string; desc: string }> = {
  //   STAF_INPUT: { label: 'Staf Input', badge: 'Entri', desc: 'Entri presisi & koreksi akta miliknya' },
  //   NOTARIS: { label: 'Notaris', badge: 'Pengawas', desc: 'Pengawasan penuh & pembatalan resmi' },
  //   ADMIN: { label: 'Admin', badge: 'Sistem', desc: 'Konfigurasi teknis & pengujian sistem' }
  // };

  return (
    <header className="h-16 px-4 md:px-6 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-b border-slate-200/80 dark:border-slate-800/80 flex items-center justify-between gap-3 sticky top-0 z-30 transition-colors">

      {/* Zona 1: Live Date & Time */}
      <div className="hidden xl:flex flex-col justify-center gap-0.5 pl-3 border-l border-slate-200 dark:border-slate-700">
        <div className="flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
          <span className="font-mono text-sm font-semibold leading-tight tracking-wide tabular-nums text-slate-800 dark:text-slate-100">
            {formattedTime}
          </span>
          <span className="text-[10px] font-semibold text-sky-600 dark:text-sky-400">
            WIB
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          <Calendar className="w-3 h-3 text-slate-400 dark:text-slate-500 shrink-0" />
          <span className="text-[11px] leading-tight font-medium capitalize text-slate-500 dark:text-slate-400">
            {formattedFullDate}
          </span>
        </div>
      </div>

      {/* Zona 2: Mobile Hamburger & Judul Halaman */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onOpenMobileMenu}
          className="md:hidden p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          aria-label="Buka navigasi mobile"
        >
          <Menu className="w-5 h-5 cursor-pointer" />
        </button>

        <div className="min-w-0">
          <h1 className="text-sm md:text-base font-bold text-slate-900 dark:text-slate-100 font-display flex items-center gap-2 tracking-tight truncate">
            <span>{pageTitle}</span>
          </h1>
        </div>
      </div>

      {/* Zona 3: Actions & Role Guards */}
      <div className="flex items-center gap-2 shrink-0">
        {/* FITUR KHUSUS ADMIN (Hanya muncul jika login & role ADMIN) */}
        {isAuthenticated && isAdmin && (
          <>
            {/* Segmented Role Switcher */}
            {/* <div className="hidden lg:flex items-center bg-slate-100/90 dark:bg-slate-800/90 p-1 rounded-xl border border-slate-200/70 dark:border-slate-700/60 shadow-2xs text-xs">
              {(['STAF_INPUT', 'NOTARIS', 'ADMIN'] as UserRole[]).map(role => {
                const isSelected = activeRole === role;
                return (
                  <button
                    key={role}
                    onClick={() => switchRole(role)}
                    title={`Uji simulasi tampilan peran: ${roleLabels[role].desc}`}
                    className={`px-2.5 py-1 rounded-lg font-medium transition-all duration-150 flex items-center gap-1.5 cursor-pointer ${isSelected
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs font-semibold'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                      }`}
                  >
                    <span>{roleLabels[role].label}</span>
                    <span
                      className={`text-[9px] px-1 py-0.2 rounded font-mono ${isSelected
                        ? 'bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300'
                        : 'bg-slate-200/70 dark:bg-slate-700/70 text-slate-500 dark:text-slate-400'
                        }`}
                    >
                      {roleLabels[role].badge}
                    </span>
                  </button>
                );
              })}
            </div> */}

            {/* Supabase Connection Status Pill */}
            <button
              onClick={openConfigModal}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium border transition-all duration-150 cursor-pointer shadow-2xs ${status === 'connected'
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200/90 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800/80 hover:bg-emerald-100/70 dark:hover:bg-emerald-900/50'
                : 'bg-slate-50/90 text-slate-700 border-slate-200 dark:bg-slate-800/80 dark:text-slate-300 dark:border-slate-700 hover:bg-slate-100'
                }`}
              title="Uji Koneksi Supabase (Hanya untuk Admin)"
            >
              <Database className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="hidden sm:inline">
                {status === 'connected' ? 'Supabase Aktif' : 'Engine Lokal'}
              </span>
              <span
                className={`w-2 h-2 rounded-full shrink-0 ${status === 'connected' ? 'bg-emerald-500 animate-pulse' : 'bg-amber-500'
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

            {/* Uji Konkuren Trigger */}
            <button
              onClick={onOpenTestModal}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-gradient-to-r from-sky-50 to-indigo-50 dark:from-sky-950/50 dark:to-indigo-950/50 text-sky-700 dark:text-sky-300 border border-sky-200/80 dark:border-sky-800/80 hover:from-sky-100 hover:to-indigo-100 dark:hover:from-sky-900/60 dark:hover:to-indigo-900/60 transition-all cursor-pointer shadow-2xs"
              title="Jalankan Uji Konkuren 10 Worker & Integritas Bisnis"
            >
              <PlaySquare className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
              <span className="hidden md:inline">Uji Konkuren</span>
            </button>
          </>
        )}

        {/* Tampilan Pengguna: Terpisah Antara Sesi Aktif vs Anonim/Belum Login */}
        {currentUser ? (
          <>
            {/* Salam Pengguna */}
            <div className="hidden sm:flex flex-col text-right pl-1">
              <span className="text-[10px] text-slate-400 dark:text-slate-500 leading-none">Selamat Datang,</span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200 truncate max-w-36 leading-tight mt-0.5">
                {currentUser.name}
              </span>
            </div>

            {/* Avatar Profile & Dropdown Sesi */}
            <div className="relative" ref={profileMenuRef}>
              <button
                onClick={() => setIsProfileMenuOpen(!isProfileMenuOpen)}
                className="flex items-center gap-1.5 p-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shadow-2xs transition-all"
                title={`Akun Pengguna: ${currentUser.name}`}
                aria-label="Profil Pengguna"
              >
                <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center font-bold text-xs shadow-2xs overflow-hidden">
                  {currentUser.avatarUrl ? (
                    <img src={currentUser.avatarUrl} alt={currentUser.name} className="w-full h-full object-cover" />
                  ) : (
                    currentUser.name?.charAt(0).toUpperCase() || 'U'
                  )}
                </div>
                <ChevronDown className="w-3.5 h-3.5 text-slate-400 mr-1" />
              </button>

              {/* Profile Popover / Dropdown Menu */}
              {isProfileMenuOpen && (
                <div className="absolute right-0 mt-2 w-64 p-3 bg-white dark:bg-slate-900 rounded-2xl shadow-xl border border-slate-200/90 dark:border-slate-800 z-50 text-xs animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center gap-2.5 pb-3 border-b border-slate-100 dark:border-slate-800">
                    <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center font-bold text-sm shrink-0 shadow-xs overflow-hidden">
                      {currentUser.avatarUrl ? (
                        <img src={currentUser.avatarUrl} alt={currentUser.name} className="w-full h-full object-cover" />
                      ) : (
                        currentUser.name?.charAt(0).toUpperCase() || 'U'
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="font-bold text-slate-900 dark:text-slate-100 truncate">
                        {currentUser.name}
                      </p>
                      <p className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                        {currentUser.email || (currentUser.username ? `@${currentUser.username}` : '')}
                      </p>
                      <div className="flex items-center gap-1 mt-1">
                        <span className="text-[9px] font-semibold px-2 py-0.5 rounded-full bg-sky-100 dark:bg-sky-950 text-sky-800 dark:text-sky-300 border border-sky-200/50 dark:border-sky-800/50">
                          {actualRole.replace('_', ' ')}
                        </span>
                        {isAdmin && activeRole !== actualRole && (
                          <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300">
                            View: {activeRole}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Detail UUID Supabase Auth */}
                  <div className="py-2.5 space-y-1 text-[11px] text-slate-500 dark:text-slate-400 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between">
                      <span>UUID:</span>
                      <span className="font-mono text-[10px] text-slate-700 dark:text-slate-300 truncate max-w-32" title={currentUser.id}>
                        {currentUser.id && currentUser.id.length > 16
                          ? `${currentUser.id.slice(0, 8)}...${currentUser.id.slice(-6)}`
                          : currentUser.id || '-'}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>Status Sesi:</span>
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1">
                        <ShieldCheck className="w-3 h-3" /> Terverifikasi
                      </span>
                    </div>
                  </div>

                  {/* Actions: Profile Saya & Logout */}
                  <div className="pt-2 space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setIsProfileMenuOpen(false);
                        if (onNavigateToProfile) {
                          onNavigateToProfile();
                        } else {
                          openAuthPage();
                        }
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 font-semibold transition-colors text-left cursor-pointer"
                    >
                      <User className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Profile Saya</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        setIsProfileMenuOpen(false);
                        await logout();
                      }}
                      className="w-full flex items-center gap-2 px-2.5 py-2 rounded-xl text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 font-medium transition-colors text-left cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>Keluar (Logout)</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </>
        ) : (
          /* Tombol Masuk/Login jika pengguna belum terautentikasi (currentUser === null) */
          <button
            type="button"
            onClick={openAuthPage}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-all cursor-pointer shadow-md shadow-blue-600/20"
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Masuk</span>
          </button>
        )}

        {/* Tema Toggle (Light/Dark Mode) */}
        <button
          onClick={toggleTheme}
          className="p-2 rounded-xl text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors border border-transparent hover:border-slate-200 dark:hover:border-slate-700 cursor-pointer"
          aria-label="Ganti mode gelap/terang"
          title={`Ganti ke mode ${theme === 'dark' ? 'terang' : 'gelap'}`}
        >
          {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
        </button>
      </div>
    </header>
  );
};