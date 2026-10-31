import React, { useState } from 'react';
import { Sidebar, NavItemKey } from './Sidebar';
import { Topbar } from './Topbar';
import { SupabaseConfigModal } from '../../features/database/SupabaseConfigModal';
import { SqlScriptModal } from '../../features/database/SqlScriptModal';
import { ConcurrencyTestModal } from '../../features/testing/ConcurrencyTestModal';
import { AuthModal } from '../../features/auth/AuthModal';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';

interface MainLayoutProps {
  currentNav: NavItemKey;
  onSelectNav: (key: NavItemKey) => void;
  children: React.ReactNode;
}

export const MainLayout: React.FC<MainLayoutProps> = ({
  currentNav,
  onSelectNav,
  children
}) => {
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSqlModalOpen, setIsSqlModalOpen] = useState(false);
  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const { isConfigModalOpen, closeConfigModal } = useSupabaseConfig();

  const navTitles: Record<NavItemKey, string> = {
    dashboard: 'Dashboard & Ringkasan',
    pencatatan: 'Pencatatan Akta Satuan',
    khusus: 'Pencatatan Akta Khusus',
    batch: 'Batch Upload & Pencatatan Massal',
    repertorium: 'Daftar Akta Notaris',
    laporan: 'Rekapitulasi Laporan Bulanan',
    audit: 'Immutable Audit Trail & Verifikasi State',
    migrasi: 'Migrasi Periode Berjalan (September 2026)',
    analitik: 'Analitik Visual & Klasifikasi Jenis Akta',
    profile: 'Profil Saya & Pengaturan Akun'
  };

  return (
    <div className="min-h-screen flex bg-slate-50/60 dark:bg-slate-950 text-slate-900 dark:text-slate-100 font-sans transition-colors duration-150">
      {/* Sidebar Navigation */}
      <Sidebar
        currentNav={currentNav}
        onSelectNav={onSelectNav}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
      />

      {/* Main Content Viewport */}
      <div className="flex-1 flex flex-col min-w-0">
        <Topbar
          onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          pageTitle={navTitles[currentNav] || 'Profil Saya & Pengaturan Akun'}
          onOpenTestModal={() => setIsTestModalOpen(true)}
          onOpenSqlModal={() => setIsSqlModalOpen(true)}
          onNavigateToProfile={() => onSelectNav('profile')}
        />

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
          {children}
        </main>
      </div>

      {/* Database Config Modal */}
      <SupabaseConfigModal
        isOpen={isConfigModalOpen}
        onClose={closeConfigModal}
        onOpenSqlModal={() => setIsSqlModalOpen(true)}
      />

      {/* SQL Migration Script Modal */}
      <SqlScriptModal
        isOpen={isSqlModalOpen}
        onClose={() => setIsSqlModalOpen(false)}
      />

      {/* Automated Concurrency & Integrity Test Runner Modal */}
      <ConcurrencyTestModal
        isOpen={isTestModalOpen}
        onClose={() => setIsTestModalOpen(false)}
      />

      {/* Supabase Auth Login & Register Modal */}
      <AuthModal />
    </div>
  );
};