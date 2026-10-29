import React, { useState, useEffect } from 'react';
import {
  User,
  Mail,
  ShieldCheck,
  KeyRound,
  Camera,
  CheckCircle2,
  AlertCircle,
  Copy,
  Check,
  RefreshCw,
  EyeOff,
  Send,
  BadgeAlert,
  Eye,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { getSupabaseClient } from '../../core/supabase/client';
import { UserRole } from '../../types';

interface ProfilePageProps {
  onNavigate?: (key: any) => void;
}

// Preset Avatar Resmi Notaris & PPAT
const AVATAR_PRESETS = [
  {
    id: 'notaris-pria',
    name: 'Notaris Pria',
    url: 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&auto=format&fit=crop&q=80',
    description: 'Notaris Pria Jas Formal'
  },
  {
    id: 'notaris-wanita',
    name: 'Notaris Wanita',
    url: 'https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=150&auto=format&fit=crop&q=80',
    description: 'Notaris Wanita Formal'
  },
  {
    id: 'garuda-emas',
    name: 'Garuda Notaris RI',
    url: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?w=150&auto=format&fit=crop&q=80',
    description: 'Simbol Lambang Kenegaraan & Hukum'
  },
  {
    id: 'timbangan-keadilan',
    name: 'Neraca Keadilan',
    url: 'https://images.unsplash.com/photo-1453733197781-704fa5988299?w=150&auto=format&fit=crop&q=80',
    description: 'Simbol Integritas dan Kepastian Hukum'
  },
  {
    id: 'staf-input-pria',
    name: 'Staf Legal Pria',
    url: 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&auto=format&fit=crop&q=80',
    description: 'Staf Administrasi & Entri Akta'
  },
  {
    id: 'staf-input-wanita',
    name: 'Staf Legal Wanita',
    url: 'https://images.unsplash.com/photo-1580489944761-15a19d654956?w=150&auto=format&fit=crop&q=80',
    description: 'Staf Sekretariat & Arsip'
  }
];

export const ProfilePage: React.FC<ProfilePageProps> = ({ }) => {
  const {
    currentUser,
    actualRole,
    updateProfile,
    changePassword,
    requestPasswordReset,
    resendConfirmEmail,
    isLoadingAuth
  } = useAuth();

  // State Profile Info
  const [fullName, setFullName] = useState(currentUser.name || '');
  const [selectedAvatar, setSelectedAvatar] = useState(currentUser.avatarUrl || '');
  const [customAvatarUrl, setCustomAvatarUrl] = useState('');
  const [isCopiedId, setIsCopiedId] = useState(false);

  // State Supabase User detail from auth.getUser()
  const [supabaseAuthUser, setSupabaseAuthUser] = useState<{
    emailConfirmed: boolean;
    confirmedAt: string | null;
    lastSignIn: string | null;
  }>({
    emailConfirmed: true,
    confirmedAt: null,
    lastSignIn: null
  });

  // State Ganti Password
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmNewPassword, setShowConfirmNewPassword] = useState(false);

  // Status Notifikasi
  const [profileNotice, setProfileNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [passwordNotice, setPasswordNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [resetEmailNotice, setResetEmailNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [activeTab, setActiveTab] = useState<'profile' | 'security'>('profile');

  // Loading States
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [isSendingResetEmail, setIsSendingResetEmail] = useState(false);
  const [isResendingConfirm, setIsResendingConfirm] = useState(false);

  // Sync Supabase Auth User metadata
  useEffect(() => {
    setFullName(currentUser.name);
    setSelectedAvatar(currentUser.avatarUrl || '');

    const client = getSupabaseClient();
    if (client) {
      client.auth.getUser().then(({ data: { user } }) => {
        if (user) {
          setSupabaseAuthUser({
            emailConfirmed: !!user.email_confirmed_at,
            confirmedAt: user.email_confirmed_at || null,
            lastSignIn: user.last_sign_in_at || null
          });
        }
      });
    }
  }, [currentUser]);

  // Handle Copy User ID
  const handleCopyId = () => {
    if (navigator.clipboard) {
      navigator.clipboard.writeText(currentUser.id);
      setIsCopiedId(true);
      setTimeout(() => setIsCopiedId(false), 2000);
    }
  };

  // Simpan Nama dan Avatar
  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileNotice(null);

    if (!fullName.trim()) {
      setProfileNotice({ type: 'error', text: 'Nama lengkap tidak boleh kosong.' });
      return;
    }

    setIsSavingProfile(true);
    try {
      const avatarToSave = customAvatarUrl.trim() || selectedAvatar;
      const res = await updateProfile({
        fullName: fullName.trim(),
        avatarUrl: avatarToSave || undefined
      });

      if (res.success) {
        setProfileNotice({ type: 'success', text: 'Profil dan identitas berhasil diperbarui!' });
        setTimeout(() => setProfileNotice(null), 4000);
      } else {
        setProfileNotice({ type: 'error', text: res.error || 'Gagal memperbarui profil.' });
      }
    } catch (err: any) {
      setProfileNotice({ type: 'error', text: err?.message || 'Terjadi kesalahan sistem.' });
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Upload Avatar dari File Lokal (DataURL Base64)
  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 2 * 1024 * 1024) {
      setProfileNotice({ type: 'error', text: 'Ukuran foto maksimal 2MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setSelectedAvatar(reader.result);
        setCustomAvatarUrl('');
      }
    };
    reader.readAsDataURL(file);
  };

  // Ganti Password dengan Validasi Password Saat Ini
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordNotice(null);

    if (!currentPassword) {
      setPasswordNotice({ type: 'error', text: 'Masukkan kata sandi saat ini untuk konfirmasi identitas.' });
      return;
    }

    if (newPassword.length < 8) {
      setPasswordNotice({ type: 'error', text: 'Kata sandi baru minimal 8 karakter.' });
      return;
    }

    if (newPassword !== confirmNewPassword) {
      setPasswordNotice({ type: 'error', text: 'Konfirmasi kata sandi baru tidak cocok.' });
      return;
    }

    setIsSavingPassword(true);
    try {
      const res = await changePassword(currentPassword, newPassword);
      if (res.success) {
        setPasswordNotice({ type: 'success', text: res.message || 'Kata sandi berhasil diperbarui!' });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setTimeout(() => setPasswordNotice(null), 5000);
      } else {
        setPasswordNotice({ type: 'error', text: res.error || 'Gagal memperbarui kata sandi.' });
      }
    } catch (err: any) {
      setPasswordNotice({ type: 'error', text: err?.message || 'Terjadi kesalahan saat mengganti sandi.' });
    } finally {
      setIsSavingPassword(false);
    }
  };

  // Kirim Email Reset Password Supabase Auth
  const handleSendResetEmail = async () => {
    setResetEmailNotice(null);
    if (!currentUser.email) {
      setResetEmailNotice({ type: 'error', text: 'Email akun pengguna tidak ditemukan.' });
      return;
    }

    setIsSendingResetEmail(true);
    try {
      const res = await requestPasswordReset(currentUser.email);
      if (res.success) {
        setResetEmailNotice({
          type: 'success',
          text: res.message || `Tautan reset kata sandi telah dikirim ke ${currentUser.email}.`
        });
      } else {
        setResetEmailNotice({ type: 'error', text: res.error || 'Gagal mengirim email reset kata sandi.' });
      }
    } catch (err: any) {
      setResetEmailNotice({ type: 'error', text: err?.message || 'Gagal mengirim email reset kata sandi.' });
    } finally {
      setIsSendingResetEmail(false);
    }
  };

  // Kirim Ulang Email Konfirmasi (jika belum verified)
  const handleResendConfirm = async () => {
    if (!currentUser.email) return;
    setIsResendingConfirm(true);
    try {
      const res = await resendConfirmEmail(currentUser.email);
      if (res.success) {
        setProfileNotice({
          type: 'success',
          text: res.message || `Email verifikasi telah dikirim ulang ke ${currentUser.email}.`
        });
      } else {
        setProfileNotice({ type: 'error', text: res.error || 'Gagal mengirim ulang email konfirmasi.' });
      }
    } catch (err: any) {
      setProfileNotice({ type: 'error', text: err?.message || 'Terjadi kesalahan.' });
    } finally {
      setIsResendingConfirm(false);
    }
  };

  const roleMeta: Record<UserRole, { title: string; color: string; desc: string }> = {
    STAF_INPUT: {
      title: 'Staf Input & Pengadministrasi Akta',
      color: 'bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300 border-blue-200 dark:border-blue-800',
      desc: 'Memiliki otoritas entri data pihak, pencatatan akta satuan, serta input batch staging sesuai UUJN.'
    },
    NOTARIS: {
      title: 'Notaris & Pejabat Pembuat Akta Tanah (PPAT)',
      color: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
      desc: 'Memiliki otoritas pengawasan penuh, pembatalan resmi akta bermasalah, akta khusus, dan pengesahan repertorium.'
    },
    ADMIN: {
      title: 'Administrator Teknis Sistem IT',
      color: 'bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-300 border-purple-200 dark:border-purple-800',
      desc: 'Konfigurasi teknis database, pengujian konkurensi (FR-07), dan audit integritas tanpa akses data privat para pihak.'
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Halaman */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-2 border-b border-slate-200 dark:border-slate-800">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 bg-blue-600/10 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400 rounded-xl">
              <User className="w-5 h-5" />
            </span>
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 font-display">
              Profil Saya &amp; Keamanan Akun
            </h1>
          </div>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-1">
            Kelola data identitas resmi, avatar profil, verifikasi email Supabase, dan keamanan kata sandi Anda.
          </p>
        </div>

        {/* Tab Navigasi */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 dark:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-700/80 text-xs font-semibold self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'profile'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
          >
            Profil &amp; Avatar
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('security')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${activeTab === 'security'
                ? 'bg-white dark:bg-slate-900 text-blue-600 dark:text-blue-400 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
          >
            Sandi &amp; Keamanan
          </button>
        </div>
      </div>

      {/* Grid Konten Utama */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Kolom Kiri: Kartu Identitas Akun Ringkas */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm">
            {/* Avatar & Identitas */}
            <div className="flex flex-col items-center text-center">
              <div className="relative group mb-4">
                <div className="w-24 h-24 rounded-2xl bg-gradient-to-tr from-sky-600 to-indigo-600 text-white flex items-center justify-center font-bold text-3xl shadow-md overflow-hidden border-2 border-white dark:border-slate-800">
                  {selectedAvatar ? (
                    <img
                      src={selectedAvatar}
                      alt={currentUser.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>{currentUser.name.charAt(0).toUpperCase()}</span>
                  )}
                </div>
                <label
                  htmlFor="avatar-file-input"
                  className="absolute bottom-0 right-0 p-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl shadow-md cursor-pointer transition-transform hover:scale-110"
                  title="Unggah Foto Profil Baru"
                >
                  <Camera className="w-4 h-4" />
                  <input
                    id="avatar-file-input"
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileUpload}
                    className="hidden"
                  />
                </label>
              </div>

              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                {currentUser.name}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono mt-0.5">
                {currentUser.email || (currentUser.username ? `@${currentUser.username}` : '')}
              </p>

              <div className="mt-3">
                <span
                  className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-semibold border ${roleMeta[actualRole].color}`}
                >
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{actualRole.replace('_', ' ')}</span>
                </span>
              </div>
            </div>

            {/* Info Status Akun & Keamanan */}
            <div className="mt-6 pt-5 border-t border-slate-100 dark:border-slate-800 space-y-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Status Email:</span>
                {supabaseAuthUser.emailConfirmed ? (
                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Terverifikasi
                  </span>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="inline-flex items-center gap-1 font-semibold text-amber-600 dark:text-amber-400">
                      <BadgeAlert className="w-3.5 h-3.5" /> Belum Konfirmasi
                    </span>
                    <button
                      type="button"
                      onClick={handleResendConfirm}
                      disabled={isResendingConfirm}
                      className="text-[10px] text-blue-600 dark:text-blue-400 underline font-medium hover:text-blue-700 cursor-pointer"
                    >
                      {isResendingConfirm ? 'Mengirim...' : 'Kirim Ulang'}
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">UUID Supabase:</span>
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-slate-700 dark:text-slate-300">
                  <span title={currentUser.id}>
                    {currentUser.id.length > 16
                      ? `${currentUser.id.slice(0, 8)}...${currentUser.id.slice(-6)}`
                      : currentUser.id}
                  </span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                    title="Salin UUID Lengkap"
                  >
                    {isCopiedId ? (
                      <Check className="w-3 h-3 text-emerald-500" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Status Akun:</span>
                <span className="inline-flex items-center gap-1 font-semibold text-emerald-600 dark:text-emerald-400">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Aktif &amp; Terlindungi RLS
                </span>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-slate-500 dark:text-slate-400">Terdaftar Sejak:</span>
                <span className="text-slate-700 dark:text-slate-300 font-medium">
                  {new Date(currentUser.createdAt || Date.now()).toLocaleDateString('id-ID', {
                    day: 'numeric',
                    month: 'short',
                    year: 'numeric'
                  })}
                </span>
              </div>
            </div>

            {/* Catatan Peran */}
            <div className="mt-5 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/60 dark:border-slate-700/60 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
              <span className="font-semibold text-slate-800 dark:text-slate-200 block mb-1">
                Deskripsi Otoritas Jabatan:
              </span>
              {roleMeta[actualRole].desc}
            </div>
          </div>
        </div>

        {/* Kolom Kanan: Formulir Berdasarkan Tab Aktif */}
        <div className="lg:col-span-8">
          {/* TAB 1: PROFIL & AVATAR */}
          {activeTab === 'profile' && (
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm space-y-6">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                  <User className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                  <span>Informasi Akun &amp; Avatar Resmi</span>
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  Perbarui nama lengkap dan avatar identitas resmi yang tampil pada nota akta, log audit trail, dan topbar.
                </p>
              </div>

              {profileNotice && (
                <div
                  className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 ${profileNotice.type === 'success'
                      ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                      : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                    }`}
                >
                  {profileNotice.type === 'success' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                  )}
                  <span>{profileNotice.text}</span>
                </div>
              )}

              <form onSubmit={handleSaveProfile} className="space-y-6">
                {/* Pilih Avatar Preset */}
                <div className="space-y-2.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between">
                    <span>Pilihan Avatar Resmi Kantor Notaris</span>
                    <span className="text-[11px] font-normal text-slate-400">Klik untuk memilih</span>
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-6 gap-3">
                    {AVATAR_PRESETS.map((preset) => {
                      const isSelected = selectedAvatar === preset.url;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          onClick={() => {
                            setSelectedAvatar(preset.url);
                            setCustomAvatarUrl('');
                          }}
                          className={`flex flex-col items-center p-2 rounded-xl border text-center transition-all cursor-pointer ${isSelected
                              ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 ring-2 ring-blue-500/20'
                              : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40'
                            }`}
                        >
                          <img
                            src={preset.url}
                            alt={preset.name}
                            className="w-12 h-12 rounded-xl object-cover mb-1.5 shadow-2xs"
                          />
                          <span className="text-[11px] font-medium text-slate-800 dark:text-slate-200 truncate w-full">
                            {preset.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Input Custom Avatar URL atau Unggah */}
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Atau Gunakan Tautan URL Foto / Avatar Kustom
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="url"
                      value={customAvatarUrl}
                      onChange={(e) => {
                        setCustomAvatarUrl(e.target.value);
                        if (e.target.value.trim()) {
                          setSelectedAvatar(e.target.value.trim());
                        }
                      }}
                      placeholder="https://domain-anda.com/foto-profil.jpg"
                      className="flex-1 px-3.5 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 transition-all shadow-2xs"
                    />
                    <label
                      htmlFor="custom-avatar-btn"
                      className="px-3.5 py-2.5 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 rounded-xl text-xs font-semibold border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 cursor-pointer transition-colors shrink-0"
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Unggah Foto</span>
                      <input
                        id="custom-avatar-btn"
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Didukung format PNG, JPG, WebP. Foto akan disimpan dalam metadata Supabase Auth.
                  </p>
                </div>

                {/* Data Input Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Nama Lengkap Resmi
                    </label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Contoh: Ardiansyah, S.H. / Lia Amalia, S.H."
                      className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 transition-all shadow-2xs"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Username Sistem
                    </label>
                    <input
                      type="text"
                      disabled
                      value={currentUser.username || '-'}
                      className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-500 cursor-not-allowed"
                    />
                    <p className="text-[10px] text-slate-400">Username bersifat unik dan terdaftar saat registrasi.</p>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Alamat Email (Akun Supabase Auth)
                    </label>
                    <div className="relative">
                      <input
                        type="email"
                        disabled
                        value={currentUser.email || '-'}
                        className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-500 cursor-not-allowed"
                      />
                      <Mail className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Otoritas Jabatan (Role Server)
                    </label>
                    <input
                      type="text"
                      disabled
                      value={`${actualRole} (Role Terverifikasi)`}
                      className="w-full px-3.5 py-2.5 bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm text-slate-500 cursor-not-allowed"
                    />
                  </div>
                </div>

                {/* Tombol Simpan */}
                <div className="pt-2 flex justify-end">
                  <button
                    type="submit"
                    disabled={isSavingProfile || isLoadingAuth}
                    className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition-all shadow-md shadow-blue-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
                  >
                    {isSavingProfile ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                    <span>Simpan Perubahan Profil</span>
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 2: KEAMANAN & GANTI KATA SANDI */}
          {activeTab === 'security' && (
            <div className="space-y-6">
              {/* Form Ganti Kata Sandi dengan Validasi Password Lama */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm space-y-6">
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <KeyRound className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    <span>Ganti Kata Sandi (Dengan Validasi Sandi Saat Ini)</span>
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Sesuai protokol keamanan E-Ledger, Anda wajib memvalidasi kata sandi saat ini sebelum menentukan kata sandi baru.
                  </p>
                </div>

                {passwordNotice && (
                  <div
                    className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 ${passwordNotice.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      }`}
                  >
                    {passwordNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{passwordNotice.text}</span>
                  </div>
                )}

                <form onSubmit={handleChangePassword} className="space-y-4">
                  {/* Kata Sandi Saat Ini */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Kata Sandi Saat Ini
                    </label>
                    <div className="relative">
                      <input
                        type={showCurrentPassword ? 'text' : 'password'}
                        required
                        value={currentPassword}
                        onChange={(e) => setCurrentPassword(e.target.value)}
                        placeholder="Masukkan kata sandi lama Anda"
                        className="w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 transition-all shadow-2xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 cursor-pointer"
                        aria-label="Tampilkan sandi lama"
                      >
                        {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Kata Sandi Baru */}
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPassword ? 'text' : 'password'}
                        required
                        value={newPassword}
                        onChange={(e) => setNewPassword(e.target.value)}
                        placeholder="Minimal 8 karakter"
                        className="w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 transition-all shadow-2xs"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPassword(!showNewPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 cursor-pointer"
                        aria-label="Tampilkan sandi baru"
                      >
                        {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  {/* Konfirmasi Kata Sandi Baru */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Ulangi Kata Sandi Baru
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmNewPassword ? 'text' : 'password'}
                        required
                        value={confirmNewPassword}
                        onChange={(e) => setConfirmNewPassword(e.target.value)}
                        placeholder="Ketik ulang kata sandi baru"
                        className={`w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-[#111] border rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none transition-all shadow-2xs ${confirmNewPassword.length > 0
                            ? newPassword === confirmNewPassword
                              ? 'border-emerald-500'
                              : 'border-red-500'
                            : 'border-slate-200 dark:border-slate-800 focus:border-blue-600'
                          }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmNewPassword(!showConfirmNewPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 cursor-pointer"
                        aria-label="Tampilkan konfirmasi sandi"
                      >
                        {showConfirmNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      type="submit"
                      disabled={isSavingPassword || !currentPassword || !newPassword || newPassword !== confirmNewPassword}
                      className="px-6 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition-all shadow-md shadow-blue-600/20 disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2 cursor-pointer"
                    >
                      {isSavingPassword ? <RefreshCw className="w-4 h-4 animate-spin" /> : null}
                      <span>Perbarui Kata Sandi</span>
                    </button>
                  </div>
                </form>
              </div>

              {/* Opsi Kirim Email Reset Password Supabase Auth */}
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/90 dark:border-slate-800 p-6 shadow-sm space-y-4">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                      <Mail className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Kirim Tautan Reset Password ke Email</span>
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                      Lupa kata sandi lama Anda? Supabase Auth dapat mengirimkan tautan pemulihan resmi langsung ke alamat email terdaftar (<strong>{currentUser.email}</strong>).
                    </p>
                  </div>
                </div>

                {resetEmailNotice && (
                  <div
                    className={`p-3.5 rounded-xl text-xs flex items-center gap-2.5 ${resetEmailNotice.type === 'success'
                        ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-rose-50 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
                      }`}
                  >
                    {resetEmailNotice.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 text-rose-600 dark:text-rose-400" />
                    )}
                    <span>{resetEmailNotice.text}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pt-2">
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    Tautan berlaku selama 1 jam sesuai kebijakan Supabase Auth.
                  </span>
                  <button
                    type="button"
                    onClick={handleSendResetEmail}
                    disabled={isSendingResetEmail || !currentUser.email}
                    className="px-4 py-2 bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-200 font-semibold rounded-xl text-xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSendingResetEmail ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Kirim Email Pemulihan</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
