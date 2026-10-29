import React, { useState } from 'react';
import { Modal } from '../../components/ui/Modal';
import { Button } from '../../components/ui/Button';
import { AlertBanner } from '../../components/ui/AlertBanner';
import { useAuth } from '../../context/AuthContext';
import { useSupabaseConfig } from '../../context/SupabaseConfigContext';
import { UserRole } from '../../types';
import {
  LogIn,
  UserPlus,
  User,
  Mail,
  Lock,
  Eye,
  EyeOff,
  Database,
  Sparkles
} from 'lucide-react';

export const AuthModal: React.FC = () => {
  const {
    isAuthModalOpen,
    closeAuthModal,
    login,
    register,
    isLoadingAuth,
  } = useAuth();
  const { status: supabaseStatus, openConfigModal } = useSupabaseConfig();

  const [activeTab, setActiveTab] = useState<'LOGIN' | 'REGISTER'>('LOGIN');

  // Login form state
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);

  // Register form state
  const [regUsername, setRegUsername] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [regRole, setRegRole] = useState<UserRole>('STAF_INPUT');
  const [showRegPassword, setShowRegPassword] = useState(false);

  // Status feedback
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!loginIdentifier.trim() || !loginPassword) {
      setFeedback({ type: 'error', message: 'Harap masukkan Username/Email dan Kata Sandi.' });
      return;
    }

    const res = await login(loginIdentifier, loginPassword);
    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Gagal masuk akun.' });
    } else {
      setFeedback({ type: 'success', message: res.message || 'Berhasil masuk!' });
      setTimeout(() => {
        closeAuthModal();
      }, 700);
    }
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);

    if (!regUsername.trim() || !regFullName.trim() || !regEmail.trim() || !regPassword) {
      setFeedback({ type: 'error', message: 'Semua kolom pendaftaran wajib diisi.' });
      return;
    }

    if (regPassword.length < 6) {
      setFeedback({ type: 'error', message: 'Kata sandi minimal 6 karakter.' });
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setFeedback({ type: 'error', message: 'Konfirmasi kata sandi tidak cocok.' });
      return;
    }

    const res = await register({
      username: regUsername,
      fullName: regFullName,
      email: regEmail,
      password: regPassword,
      role: regRole
    });

    if (!res.success) {
      setFeedback({ type: 'error', message: res.error || 'Pendaftaran gagal.' });
    } else if (res.requiresEmailConfirmation) {
      setFeedback({
        type: 'success',
        message: `Tautan verifikasi telah dikirim ke ${regEmail}. Buka inbox/spam email Anda dan klik konfirmasi untuk mengaktifkan akun.`
      });
    } else {
      setFeedback({ type: 'success', message: res.message || 'Akun berhasil dibuat dan siap digunakan!' });
      setTimeout(() => {
        closeAuthModal();
      }, 1000);
    }
  };

  // const fillQuickDemo = (role: UserRole) => {
  //   switchRole(role);
  //   setFeedback({
  //     type: 'success',
  //     message: `Beralih ke mode pengujian UI sebagai ${role === 'STAF_INPUT' ? 'Staf Input' : role === 'NOTARIS' ? 'Notaris' : 'Admin'}!`
  //   });
  //   setTimeout(() => {
  //     closeAuthModal();
  //   }, 600);
  // };

  return (
    <Modal
      isOpen={isAuthModalOpen}
      onClose={closeAuthModal}
      title={activeTab === 'LOGIN' ? 'Masuk ke Sistem E-LEDGER' : 'Pendaftaran Pengguna Baru'}
      description="Autentikasi terhubung langsung dengan Supabase Auth & tabel user_profiles."
      maxWidth="md"
    >
      <div className="space-y-4">
        {/* Supabase status header */}
        <div className="flex items-center justify-between p-3 rounded-xl bg-slate-50 dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 text-xs">
          <div className="flex items-center gap-2">
            <Database className="w-4 h-4 text-sky-600 dark:text-sky-400" />
            <span className="text-slate-600 dark:text-slate-400">Database SOT:</span>
            <span className="font-semibold text-slate-800 dark:text-slate-200">
              {supabaseStatus === 'connected' ? 'Supabase Cloud Terhubung' : 'Mode Engine Lokal'}
            </span>
          </div>
          {supabaseStatus !== 'connected' && (
            <button
              type="button"
              onClick={openConfigModal}
              className="text-[11px] font-medium text-sky-600 hover:text-sky-700 underline cursor-pointer"
            >
              Konfigurasi URL
            </button>
          )}
        </div>

        {/* Tab switch */}
        <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl text-xs">
          <button
            type="button"
            onClick={() => {
              setActiveTab('LOGIN');
              setFeedback(null);
            }}
            className={`flex-1 py-2 font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'LOGIN'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>Masuk (Login)</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('REGISTER');
              setFeedback(null);
            }}
            className={`flex-1 py-2 font-medium rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer ${activeTab === 'REGISTER'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-2xs font-semibold'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
              }`}
          >
            <UserPlus className="w-3.5 h-3.5" />
            <span>Daftar Akun (Register)</span>
          </button>
        </div>

        {feedback && <AlertBanner type={feedback.type} message={feedback.message} />}

        {/* LOGIN FORM */}
        {activeTab === 'LOGIN' && (
          <form onSubmit={handleLoginSubmit} className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Username atau Alamat Email
              </label>
              <div className="relative">
                <input
                  type="text"
                  value={loginIdentifier}
                  onChange={(e) => setLoginIdentifier(e.target.value)}
                  placeholder="misal: staf_input atau staf@rekapta.legal"
                  autoComplete="username"
                  className="w-full pl-9 pr-3.5 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <User className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
              </div>
              <p className="text-[11px] text-slate-400 mt-1">
                Mendukung login via <strong>Username</strong> singkat atau <strong>Email</strong> terdaftar.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Kata Sandi (Password)
              </label>
              <div className="relative">
                <input
                  type={showLoginPassword ? 'text' : 'password'}
                  value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="Masukkan kata sandi..."
                  autoComplete="current-password"
                  className="w-full pl-9 pr-10 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
                <button
                  type="button"
                  onClick={() => setShowLoginPassword(!showLoginPassword)}
                  className="absolute right-3 top-2.5 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                  tabIndex={-1}
                >
                  {showLoginPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              isLoading={isLoadingAuth}
              className="w-full justify-center mt-2"
            >
              <LogIn className="w-4 h-4 mr-1.5" />
              <span>Masuk Sekarang</span>
            </Button>
          </form>
        )}

        {/* REGISTER FORM */}
        {activeTab === 'REGISTER' && (
          <form onSubmit={handleRegisterSubmit} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Username Unik
                </label>
                <div className="relative">
                  <input
                    type="text"
                    value={regUsername}
                    onChange={(e) => setRegUsername(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))}
                    placeholder="misal: ardi_staf"
                    className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <span className="text-slate-400 text-xs absolute left-3 top-2 font-mono">@</span>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Peran Akun
                </label>
                <select
                  value={regRole}
                  onChange={(e) => setRegRole(e.target.value as UserRole)}
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                >
                  <option value="STAF_INPUT">Staf Input (Default)</option>
                  <option value="NOTARIS">Notaris / Pejabat</option>
                  <option value="ADMIN">Administrator Sistem</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Nama Lengkap &amp; Gelar
              </label>
              <input
                type="text"
                value={regFullName}
                onChange={(e) => setRegFullName(e.target.value)}
                placeholder="misal: Ardiansyah, S.H."
                className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Alamat Email
              </label>
              <div className="relative">
                <input
                  type="email"
                  value={regEmail}
                  onChange={(e) => setRegEmail(e.target.value)}
                  placeholder="nama@rekapta.legal"
                  className="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
                <Mail className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Kata Sandi
                </label>
                <div className="relative">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Min. 6 karakter"
                    className="w-full px-3 pr-9 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword(!showRegPassword)}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
                    tabIndex={-1}
                    aria-label={showRegPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  >
                    {showRegPassword ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Ulangi Kata Sandi
                </label>
                <input
                  type={showRegPassword ? 'text' : 'password'}
                  value={regConfirmPassword}
                  onChange={(e) => setRegConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi"
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>

            <Button
              type="submit"
              variant="primary"
              isLoading={isLoadingAuth}
              className="w-full justify-center mt-2"
            >
              <UserPlus className="w-4 h-4 mr-1.5" />
              <span>Daftar Akun Baru</span>
            </Button>
          </form>
        )}

        {/* 3 Aktor Utama yang Terdaftar di Supabase Auth */}
        <div className="pt-3 border-t border-slate-200/80 dark:border-slate-800">
          <div className="flex items-center justify-between text-[11px] text-slate-500 mb-2">
            <span className="flex items-center gap-1 font-semibold text-slate-700 dark:text-slate-300">
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              3 Aktor Utama (Supabase Auth):
            </span>
            <span className="text-[10px] text-slate-400">Pilih untuk autofill form</span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => {
                setActiveTab('LOGIN');
                setLoginIdentifier('staf_input');
                setFeedback(null);
              }}
              className="p-2 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer text-left transition-colors"
            >
              <div className="font-bold text-slate-900 dark:text-slate-100">Staf Input</div>
              <div className="text-[10px] text-slate-400 truncate">@staf_input</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('LOGIN');
                setLoginIdentifier('notaris_lia');
                setFeedback(null);
              }}
              className="p-2 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer text-left transition-colors"
            >
              <div className="font-bold text-slate-900 dark:text-slate-100">Notaris</div>
              <div className="text-[10px] text-slate-400 truncate">@notaris_lia</div>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveTab('LOGIN');
                setLoginIdentifier('admin_it');
                setFeedback(null);
              }}
              className="p-2 text-[11px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 cursor-pointer text-left transition-colors"
            >
              <div className="font-bold text-slate-900 dark:text-slate-100">Admin IT</div>
              <div className="text-[10px] text-slate-400 truncate">@admin_it</div>
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
};