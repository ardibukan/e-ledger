import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  Layers,
  BookOpen,
  FileSpreadsheet,
  ShieldAlert,
  Database,
  BarChart3,
  Scale,
  ChevronRight,
  HardDrive,
  LogOut
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { NavLink } from 'react-router-dom';

export type NavItemKey =
  | 'dashboard'
  | 'pencatatan'
  | 'khusus'
  | 'batch'
  | 'repertorium'
  | 'laporan'
  | 'audit'
  | 'migrasi'
  | 'backup'
  | 'analitik'
  | 'profile';

const navPaths: Record<NavItemKey, string> = {
  dashboard: '/beranda',
  pencatatan: '/pencatatan',
  khusus: '/akta-khusus',
  batch: '/batch',
  repertorium: '/repertorium',
  laporan: '/laporan',
  audit: '/audit-trail',
  migrasi: '/migrasi',
  backup: '/backup',
  analitik: '/analitik',
  profile: '/profil',
};

interface SidebarProps {
  isOpenMobile: boolean;
  onCloseMobile: () => void;
}

export const Sidebar: React.FC<SidebarProps> = ({
  isOpenMobile,
  onCloseMobile
}) => {
  const { activeRole, currentUser, permissions, logout } = useAuth();
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const coreNavItems: {
    key: NavItemKey;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
    badge?: string;
  }[] = [
      {
        key: 'dashboard',
        label: 'Beranda',
        icon: <LayoutDashboard className="w-4 h-4" />,
        visible: true
      },
      {
        key: 'pencatatan',
        label: 'Catat Akta Satuan',
        icon: <FilePlus2 className="w-4 h-4" />,
        visible: permissions.canRecordSingle,
        // badge: 'FR-01'
      },
      {
        key: 'khusus',
        label: 'Catat Akta Khusus',
        icon: <Scale className="w-4 h-4" />,
        visible: activeRole === 'NOTARIS',
        badge: 'Notaris'
      },
      {
        key: 'batch',
        label: 'Catat Akta Massal',
        icon: <Layers className="w-4 h-4" />,
        visible: permissions.canRecordBatch,
        badge: 'Staging'
      },
      {
        key: 'repertorium',
        label: 'Buku Notaris',
        icon: <BookOpen className="w-4 h-4" />,
        visible: true
      },
      {
        key: 'laporan',
        label: 'Laporan Bulanan',
        icon: <FileSpreadsheet className="w-4 h-4" />,
        visible: permissions.canExportReports || activeRole === 'NOTARIS'
      }
    ];

  const secondaryNavItems: {
    key: NavItemKey;
    label: string;
    icon: React.ReactNode;
    visible: boolean;
    badge?: string;
  }[] = [
      {
        key: 'audit',
        label: 'Jejak Audit',
        icon: <ShieldAlert className="w-4 h-4" />,
        visible: permissions.canViewAuditTrail,
        badge: activeRole === 'ADMIN' ? 'Masked' : 'Append'
      },
      {
        key: 'migrasi',
        label: 'Migrasi dan Counter',
        icon: <Database className="w-4 h-4" />,
        // visible: activeRole === 'ADMIN' || activeRole === 'NOTARIS'
        visible: activeRole === 'ADMIN'
      },

      {
        key: 'backup',
        label: 'Cadangan dan Pemulihan',
        icon: <HardDrive className="w-4 h-4" />,
        // visible: activeRole === 'ADMIN' || activeRole === 'NOTARIS'
        visible: activeRole === 'ADMIN'
      },

      {
        key: 'analitik',
        label: 'Ringkasan Statistik',
        icon: <BarChart3 className="w-4 h-4" />,
        visible: true
      },
    ];

  useEffect(() => {
    if (!isOpenMobile) return;

    const previousOverflow = document.body.style.overflow;
    const previousTouchAction = document.body.style.touchAction;

    document.body.style.overflow = 'hidden';
    document.body.style.touchAction = 'none';

    return () => {
      document.body.style.overflow = previousOverflow;
      document.body.style.touchAction = previousTouchAction;
    };
  }, [isOpenMobile]);

  const renderNavGroup = (items: typeof coreNavItems, groupTitle: string) => (
    <div className="space-y-1">
      <p className="px-3.5 py-1 text-[11px] font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
        {groupTitle}
      </p>
      {items
        .filter(item => item.visible)
        .map(item => {
          return (
            <NavLink
              to={navPaths[item.key]}
              key={item.key}
              onClick={() => {
                // onSelectNav(item.key);
                onCloseMobile();
              }}
              className={({ isActive }) =>
                `w-full group flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-medium transition-colors duration-150 text-left cursor-pointer ${isActive
                  ? 'bg-gradient-to-r from-sky-50 to-indigo-50/50 dark:from-sky-950/60 dark:to-indigo-950/30 text-sky-700 dark:text-sky-300 font-semibold border border-sky-200/70 dark:border-sky-800/60 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-white border border-transparent'
                }`
              }
            >
              {({ isActive }) => (
                <>
                  <div className="flex items-center gap-3">
                    <span className={`transition-colors ${isActive ? 'text-sky-600 dark:text-sky-400' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'}`}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </div>
                  {item.badge ? (
                    <span
                      className={`text-[9px] px-2 py-0.5 rounded-full font-mono font-medium ${isActive
                        ? 'bg-sky-200/80 text-sky-900 dark:bg-sky-900/80 dark:text-sky-200'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                        }`}
                    >
                      {item.badge}
                    </span>
                  ) : isActive ? (
                    <ChevronRight className="w-3.5 h-3.5 text-sky-500 dark:text-sky-400 opacity-80" />
                  ) : null}
                </>
              )}
            </NavLink>
          );
        })}
    </div>
  );

  const content = (
    <aside className="w-64 h-full max-h-dvh bg-white dark:bg-slate-900/95 border-r border-slate-200/80 dark:border-slate-800/80 flex flex-col overflow-hidden select-none shadow-xs">
      <div className="flex flex-col flex-1 min-h-0 overflow-hidden">

        {/* Brand Bar */}
        <div className="shrink-0 px-5 py-4 border-b border-slate-100 dark:border-slate-800/80 flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl overflow-hidden bg-white/40 dark:bg-slate-900/40 backdrop-blur-xl border border-white/20 dark:border-white/10 flex items-center justify-center shadow-lg shadow-black/5">
            {/* <Scale className="w-5 h-5 text-sky-300 dark:text-white" /> */}
            <img src="/rekapta-logo.svg" alt="Logo" className="w-8 h-8 object-cover" />
          </div>
          <div>
            <div className="flex flex-col text-[18px] leading-none tracking-[-0.02em] select-none">
              <span className="font-display font-bold uppercase text-[20px] leading-[1.2] tracking-[-0.04em] bg-[linear-gradient(315deg,#259b67_20%,#4a5fd9_100%)] dark:bg-[linear-gradient(315deg,#42d392_25%,#647eff_100%)] bg-clip-text text-transparent"
              >
                E-Ledger
              </span>
              <span className="font-display tracking-[0.4em] text-[15px] text-slate-500 dark:text-slate-400">
                Rekapta
              </span>
            </div>
          </div>
        </div>

        {/* Navigation Section */}
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain p-3 space-y-4">
          {renderNavGroup(coreNavItems, 'Modul Utama')}
          {renderNavGroup(secondaryNavItems, 'Sistem Dan Regulasi')}
        </div>
      </div>

      {/* User Profile Card & Legal Footer */}
      <div className="shrink-0 p-3.5 border-t border-slate-100 dark:border-slate-800/80 bg-slate-50/50 dark:bg-slate-950/40 space-y-2.5">
        <NavLink
          to={navPaths['profile']}
          onClick={() => {
            onCloseMobile();
          }}
          className={({ isActive }) => `w-full flex items-center gap-2.5 p-2 rounded-xl border shadow-2xs transition-colors text-left cursor-pointer group ${isActive
            ? 'bg-blue-50/70 dark:bg-blue-950/40 border-blue-500/50 ring-1 ring-blue-500/30'
            : 'bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800/80 border-slate-200/80 dark:border-slate-800'
            }`}
          title="Buka Halaman Profil Saya & Pengaturan Akun"
        >
          <div className="w-8 h-8 rounded-lg bg-sky-100 dark:bg-sky-950 text-sky-700 dark:text-sky-300 flex items-center justify-center font-bold text-xs uppercase shrink-0 group-hover:bg-sky-200 dark:group-hover:bg-sky-900 transition-colors">
            {currentUser.avatarUrl ? (
              <img src={currentUser.avatarUrl} alt={currentUser.name} className="w-full h-full object-cover rounded-md" />
            ) : (
              currentUser.name.substring(0, 2)
            )}
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-600 dark:group-hover:text-blue-400 transition-colors">
              {currentUser.name}
            </p>
            <p className="text-[10px] text-slate-500 dark:text-slate-400 capitalize">
              {activeRole.replace('_', ' ')}
            </p>
          </div>
        </NavLink>

        <button
          type="button"
          disabled={isLoggingOut}
          onClick={async () => {
            try {
              setIsLoggingOut(true);
              onCloseMobile();
              await logout();
            } finally {
              setIsLoggingOut(false);
            }
          }}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 border border-transparent hover:border-rose-200/80 dark:hover:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-50 disabled:pointer-events-none transition-colors text-left cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate">
            {isLoggingOut ? 'Sedang keluar...' : 'Keluar (Logout)'}
          </span>
        </button>

        <div className="flex items-center justify-between text-[10px] text-slate-400 dark:text-slate-500 px-1">
          <span className="flex items-center gap-1.5">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-pulse" />
            Rekapta v1.0
          </span>
          <span className="font-mono">Copyright © 2026</span>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {/* Desktop view */}
      <div className="hidden md:block h-dvh sticky top-0 shrink-0 overflow-hidden">
        {content}
      </div>

      {/* Mobile view Drawer version 1.0 - Flicker */}
      {/* <div
        className={`fixed inset-0 z-50 md:hidden flex h-dvh overflow-hidden ${isOpenMobile
          ? 'visible pointer-events-auto'
          : 'invisible pointer-events-none'
          }`}
      > */}

      {/* Mobile view Drawer */}
      <div
        aria-hidden={!isOpenMobile}
        className={`fixed inset-0 z-50 md:hidden flex h-dvh overflow-hidden ${isOpenMobile
          ? 'pointer-events-auto'
          : 'pointer-events-none'
          }`}
      >

        {/* Background Overlay */}
        <div
          className={`fixed inset-0 bg-slate-950/60 backdrop-blur-sm transition-opacity duration-300 ease-out ${isOpenMobile ? 'opacity-100' : 'opacity-0'
            }`}
          onClick={onCloseMobile}
        />
        {/* Sidebar Slide */}
        <div
          className={`relative z-10 w-64 h-full min-h-0 overflow-hidden bg-white dark:bg-slate-900 shadow-2xl transition-transform duration-300 ease-out ${isOpenMobile ? 'translate-x-0' : '-translate-x-full'
            }`}
        >
          {content}
        </div>
      </div>
    </>
  );
};