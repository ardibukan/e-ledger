import { useEffect, useState } from 'react';
import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
  Outlet
} from 'react-router-dom';

import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SupabaseConfigProvider } from './context/SupabaseConfigContext';

import { MainLayout } from './components/layout/MainLayout';
import type { NavItemKey } from './components/layout/Sidebar';

import { DashboardPage } from './features/dashboard/DashboardPage';
import { PencatatanAktaPage } from './features/pencatatan/PencatatanAktaPage';
import { BatchPage } from './features/batch/BatchPage';
import { RepertoriumPage } from './features/repertorium/RepertoriumPage';
import { LaporanBulananPage } from './features/laporan/LaporanBulananPage';
import { AuditTrailPage } from './features/audit/AuditTrailPage';
import { MigrasiDataPage } from './features/migrasi/MigrasiDataPage';
import { BackupRecoveryPage } from './features/migrasi/BackupRecoveryPage';
import { AnalitikPage } from './features/analitik/AnalitikPage';
import { FormAktaKhusus } from './features/khusus/formAktaKhusus';
import { ProfilePage } from './features/profile/ProfilePage';
import { AuthPages } from './features/auth/AuthPages';
import { Toaster } from 'sonner';
import 'sonner/dist/styles.css';
import { RequireAccess } from './features/auth/RequireAccess';
import { ForbiddenPage } from './features/auth/ForbiddenPage';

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

const pathToNav: Record<string, NavItemKey> = Object.fromEntries(
  Object.entries(navPaths).map(([key, path]) => [path, key])
) as Record<string, NavItemKey>;

// Komponen Pelindung Rute (Clean Pattern)
function ProtectedLayout() {
  // const { isAuthenticated, isLoadingAuth } = useAuth();
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  const currentNav = pathToNav[location.pathname] || 'dashboard';

  const handleNavigate = (key: NavItemKey) => {
    navigate(navPaths[key]);
  };

  // if (isLoadingAuth) {
  //   return (
  //     <div className="flex h-screen w-full items-center justify-center bg-slate-900 text-white">
  //       <div className="text-center">
  //         <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent mx-auto mb-4"></div>
  //         <p className="text-sm text-slate-400">Memverifikasi sesi pengguna...</p>
  //       </div>
  //     </div>
  //   );
  // }

  if (!isAuthenticated) {
    // Simpan lokasi awal agar setelah login bisa kembali ke URL asal
    return <Navigate to="/auth" state={{ from: location }} replace />;
  }

  return (
    <MainLayout currentNav={currentNav} onSelectNav={handleNavigate}>
      <Outlet />
    </MainLayout>
  );
}

function AppContent() {
  const navigate = useNavigate();
  const { isAuthenticated, isLoadingAuth, isPasswordRecovery } = useAuth();
  const location = useLocation();

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const targetElement = e.target as HTMLElement;

      const isTyping =
        targetElement.tagName === 'INPUT' ||
        targetElement.tagName === 'TEXTAREA' ||
        targetElement.tagName === 'SELECT' ||
        targetElement.isContentEditable;

      if (isTyping || !e.altKey || e.ctrlKey || e.metaKey) return;

      const shortcuts: Record<string, NavItemKey> = {
        d: 'dashboard',
        n: 'pencatatan',
        b: 'batch',
        r: 'repertorium',
        l: 'laporan',
        a: 'audit',
        m: 'migrasi',
        k: 'backup',
        y: 'analitik',
        p: 'profile',
      };

      const destination = shortcuts[e.key.toLowerCase()];

      if (destination) {
        e.preventDefault();
        navigate(navPaths[destination]);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [navigate]);

  if (isLoadingAuth) {
    return (
      <div className="flex h-screen w-full items-center justify-center bg-slate-900 text-white">
        <div className="text-center">
          <div className="h-8 w-8 animate-spin rounded-full border-4 border-indigo-500 border-t-transparent mx-auto mb-4"></div>
          <p className="text-sm font-light font-sans text-slate-400">Memverifikasi sesi pengguna...</p>
        </div>
      </div>
    );
  }

  const from = location.state?.from?.pathname || '/beranda';

  return (
    <Routes>
      {/* Route Auth */}
      <Route
        path="/auth"
        element={
          isAuthenticated && !isPasswordRecovery ? (
            <Navigate to={from} replace />
          ) : (
            <AuthPages
              onAuthSuccess={() => navigate(from, { replace: true })}
              onBackToApp={() => navigate(from, { replace: true })}
              canBackToApp={isAuthenticated && !isPasswordRecovery}
            />
          )
        }
      />

      {/* Rute Terproteksi dengan Outlet */}
      <Route element={<ProtectedLayout />}>
        <Route path="/beranda" element={<DashboardPage onNavigate={(key) => navigate(navPaths[key as NavItemKey])} />} />
        <Route
          path="/pencatatan"
          element={
            <RequireAccess permission="canRecordSingle">
              <PencatatanAktaPage onNavigateToRepertorium={() => navigate(navPaths.repertorium)} />
            </RequireAccess>
          }
        />
        <Route path="/akta-khusus" element={
          <RequireAccess allowedRoles={['NOTARIS']}>
            <FormAktaKhusus />
          </RequireAccess>
        } />
        <Route
          path="/batch"
          element={
            <RequireAccess permission="canRecordBatch">
              <BatchPage onNavigateToRepertorium={() => navigate(navPaths.repertorium)} />
            </RequireAccess>
          }
        />
        <Route path="/repertorium" element={<RepertoriumPage />} />
        <Route path="/laporan" element={
          <RequireAccess permission="canExportReports">
            <LaporanBulananPage />
          </RequireAccess>
        } />
        <Route path="/audit-trail" element={
          <RequireAccess permission="canViewAuditTrail">
            <AuditTrailPage />
          </RequireAccess>
        } />
        <Route path="/migrasi" element={
          <RequireAccess permission="canImportMigration">
            <MigrasiDataPage />
          </RequireAccess>
        } />
        <Route path="/backup" element={
          <RequireAccess permission="canManageBackups">
            <BackupRecoveryPage />
          </RequireAccess>
        } />
        <Route path="/analitik" element={<AnalitikPage />} />
        <Route path="/profil" element={<ProfilePage onNavigate={(key) => navigate(navPaths[key as NavItemKey])} />} />
        <Route path="/403" element={<ForbiddenPage />} />
        <Route path="/" element={<Navigate to="/beranda" replace />} />
        <Route path="*" element={<Navigate to="/beranda" replace />} />
      </Route>
    </Routes>
  );
}

export default function App() {
  const [isMobile, setIsMobile] = useState<boolean>(false);

  useEffect(() => {
    const checkMobile = () => {
      setIsMobile(window.innerWidth < 640); // 640px adalah breakpoint sm di Tailwind CSS
    };

    // Jalankan saat pertama kali mount
    checkMobile();

    // Dengarkan perubahan ukuran layar (resize)
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  return (
    <ThemeProvider>
      <AuthProvider>
        <SupabaseConfigProvider>
          <AppContent />
          <Toaster
            position={isMobile ? 'top-center' : 'bottom-right'}
            richColors
            closeButton
            toastOptions={{
              className: '!rounded-2xl !border !border-slate-200 dark:!border-slate-800 !shadow-lg !font-sans !text-xs',
              style: {
                zIndex: 999999,
              },
            }}
          />
        </SupabaseConfigProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}