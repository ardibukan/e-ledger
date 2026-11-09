// import { useState, useEffect } from 'react';
// import { ThemeProvider } from './context/ThemeContext';
// import { AuthProvider, useAuth } from './context/AuthContext';
// import { SupabaseConfigProvider } from './context/SupabaseConfigContext';
// import { MainLayout } from './components/layout/MainLayout';
// import { NavItemKey } from './components/layout/Sidebar';
// import { DashboardPage } from './features/dashboard/DashboardPage';
// import { PencatatanAktaPage } from './features/pencatatan/PencatatanAktaPage';
// import { BatchPage } from './features/batch/BatchPage';
// import { RepertoriumPage } from './features/repertorium/RepertoriumPage';
// import { LaporanBulananPage } from './features/laporan/LaporanBulananPage';
// import { AuditTrailPage } from './features/audit/AuditTrailPage';
// import { MigrasiDataPage } from './features/migrasi/MigrasiDataPage';
// import { AnalitikPage } from './features/analitik/AnalitikPage';
// import { FormAktaKhusus } from './features/khusus/formAktaKhusus';
// import { ProfilePage } from './features/profile/ProfilePage';
// import { AuthPages } from './features/auth/AuthPages';

// function AppContent() {
//   const [currentNav, setCurrentNav] = useState<NavItemKey>('dashboard');
//   const { isAuthenticated, isAuthPageOpen, closeAuthPage } = useAuth();

//   // Keyboard navigation shortcuts
//   useEffect(() => {
//     const handleKeyDown = (e: KeyboardEvent) => {
//       if (e.altKey) {
//         if (e.key === 'd' || e.key === 'D') {
//           e.preventDefault();
//           setCurrentNav('dashboard');
//         } else if (e.key === 'n' || e.key === 'N') {
//           e.preventDefault();
//           setCurrentNav('pencatatan');
//         } else if (e.key === 'b' || e.key === 'B') {
//           e.preventDefault();
//           setCurrentNav('batch');
//         } else if (e.key === 'r' || e.key === 'R') {
//           e.preventDefault();
//           setCurrentNav('repertorium');
//         } else if (e.key === 'l' || e.key === 'L') {
//           e.preventDefault();
//           setCurrentNav('laporan');
//         }
//       }
//     };
//     window.addEventListener('keydown', handleKeyDown);
//     return () => window.removeEventListener('keydown', handleKeyDown);
//   }, []);

//   // Display the dedicated full-screen AuthPage if not authenticated or explicitly opened
//   if (!isAuthenticated || isAuthPageOpen) {
//     return (
//       <AuthPages
//         onAuthSuccess={() => {
//           closeAuthPage();
//         }}
//         onBackToApp={() => {
//           closeAuthPage();
//         }}
//         canBackToApp={isAuthenticated}
//       />
//     );
//   }

//   return (
//     <MainLayout currentNav={currentNav} onSelectNav={setCurrentNav}>
//       {currentNav === 'dashboard' && <DashboardPage onNavigate={setCurrentNav} />}
//       {currentNav === 'pencatatan' && (
//         <PencatatanAktaPage onNavigateToRepertorium={() => setCurrentNav('repertorium')} />
//       )}
//       {currentNav === 'khusus' && <FormAktaKhusus />}
//       {currentNav === 'batch' && (
//         <BatchPage onNavigateToRepertorium={() => setCurrentNav('repertorium')} />
//       )}
//       {currentNav === 'repertorium' && <RepertoriumPage />}
//       {currentNav === 'laporan' && <LaporanBulananPage />}
//       {currentNav === 'audit' && <AuditTrailPage />}
//       {currentNav === 'migrasi' && <MigrasiDataPage />}
//       {currentNav === 'analitik' && <AnalitikPage />}
//       {currentNav === 'profile' && <ProfilePage onNavigate={setCurrentNav} />}
//     </MainLayout>
//   );
// }

// export default function App() {
//   return (
//     <ThemeProvider>
//       <AuthProvider>
//         <SupabaseConfigProvider>
//           <AppContent />
//         </SupabaseConfigProvider>
//       </AuthProvider>
//     </ThemeProvider>
//   );
// }

// for testing auth pages only, uncomment the following lines and comment out the above App function
// export default function App() {
//   return <AuthPages />;
// }


import { useEffect } from 'react';
import {
  Routes,
  Route,
  Navigate,
  useLocation,
  useNavigate,
} from 'react-router-dom';

import { ThemeProvider } from './context/ThemeContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { SupabaseConfigProvider } from './context/SupabaseConfigContext';

import { MainLayout } from './components/layout/MainLayout';
import { NavItemKey } from './components/layout/Sidebar';

import { DashboardPage } from './features/dashboard/DashboardPage';
import { PencatatanAktaPage } from './features/pencatatan/PencatatanAktaPage';
import { BatchPage } from './features/batch/BatchPage';
import { RepertoriumPage } from './features/repertorium/RepertoriumPage';
import { LaporanBulananPage } from './features/laporan/LaporanBulananPage';
import { AuditTrailPage } from './features/audit/AuditTrailPage';
import { MigrasiDataPage } from './features/migrasi/MigrasiDataPage';
import { AnalitikPage } from './features/analitik/AnalitikPage';
import { FormAktaKhusus } from './features/khusus/formAktaKhusus';
import { ProfilePage } from './features/profile/ProfilePage';
import { AuthPages } from './features/auth/AuthPages';

// Pemetaan menu ke URL
const navPaths: Record<NavItemKey, string> = {
  dashboard: '/beranda',
  pencatatan: '/pencatatan',
  khusus: '/akta-khusus',
  batch: '/batch',
  repertorium: '/repertorium',
  laporan: '/laporan',
  audit: '/audit-trail',
  migrasi: '/migrasi',
  analitik: '/analitik',
  profile: '/profil',
};

// Pemetaan URL ke menu
const pathToNav: Record<string, NavItemKey> = Object.fromEntries(
  Object.entries(navPaths).map(([key, path]) => [path, key])
) as Record<string, NavItemKey>;

function AppContent() {
  const navigate = useNavigate();
  const location = useLocation();

  const { isAuthenticated, isAuthPageOpen, closeAuthPage } = useAuth();

  const currentNav = pathToNav[location.pathname] || 'dashboard';

  // Navigasi berdasarkan menu
  const handleNavigate = (key: NavItemKey) => {
    navigate(navPaths[key]);
  };

  // Keyboard navigation shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!e.altKey) return;

      const shortcuts: Record<string, NavItemKey> = {
        d: 'dashboard',
        n: 'pencatatan',
        b: 'batch',
        r: 'repertorium',
        l: 'laporan',
      };

      const target = shortcuts[e.key.toLowerCase()];

      if (target) {
        e.preventDefault();
        handleNavigate(target);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Auth page
  if (!isAuthenticated || isAuthPageOpen) {
    return (
      <AuthPages
        onAuthSuccess={closeAuthPage}
        onBackToApp={closeAuthPage}
        canBackToApp={isAuthenticated}
      />
    );
  }

  return (
    <MainLayout
      currentNav={currentNav}
      onSelectNav={handleNavigate}
    >
      <Routes>
        <Route
          path="/beranda"
          element={<DashboardPage onNavigate={handleNavigate} />}
        />

        <Route
          path="/pencatatan"
          element={
            <PencatatanAktaPage
              onNavigateToRepertorium={() => handleNavigate('repertorium')}
            />
          }
        />

        <Route path="/akta-khusus" element={<FormAktaKhusus />} />

        <Route
          path="/batch"
          element={
            <BatchPage
              onNavigateToRepertorium={() => handleNavigate('repertorium')}
            />
          }
        />

        <Route path="/repertorium" element={<RepertoriumPage />} />
        <Route path="/laporan" element={<LaporanBulananPage />} />
        <Route path="/audit-trail" element={<AuditTrailPage />} />
        <Route path="/migrasi" element={<MigrasiDataPage />} />
        <Route path="/analitik" element={<AnalitikPage />} />

        <Route
          path="/profil"
          element={<ProfilePage onNavigate={handleNavigate} />}
        />

        <Route path="*" element={<Navigate to="/beranda" replace />} />
      </Routes>
    </MainLayout>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AuthProvider>
        <SupabaseConfigProvider>
          <AppContent />
        </SupabaseConfigProvider>
      </AuthProvider>
    </ThemeProvider>
  );
}