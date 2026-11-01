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
import { compressAvatar, MAX_AVATAR_SIZE } from '../../utils/compressAvatar';
import { getClientIp, getCachedClientIp, getCachedIpDetails } from '../../services/ipService';

interface ProfilePageProps {
  onNavigate?: (key: any) => void;
}

// Preset Avatar Notaris & PPAT
const AVATAR_PRESETS = [
  {
    id: 'male-01',
    url: 'https://randomuser.me/api/portraits/men/32.jpg',
    description: 'Foto profil pria 1'
  },
  {
    id: 'male-02',
    url: 'https://randomuser.me/api/portraits/men/44.jpg',
    description: 'Foto profil pria 2'
  },
  {
    id: 'male-03',
    url: 'https://randomuser.me/api/portraits/men/75.jpg',
    description: 'Foto profil pria 3'
  },
  {
    id: 'male-04',
    url: 'https://randomuser.me/api/portraits/men/4.jpg',
    description: 'Foto profil pria 4'
  },
  {
    id: 'female-01',
    url: 'https://randomuser.me/api/portraits/women/70.jpg',
    description: 'Foto profil wanita 1'
  },
  {
    id: 'female-02',
    url: 'https://randomuser.me/api/portraits/women/68.jpg',
    description: 'Foto profil wanita 2'
  },
  {
    id: 'female-03',
    url: 'https://randomuser.me/api/portraits/women/32.jpg',
    description: 'Foto profil wanita 3'
  },
  {
    id: 'female-04',
    url: 'https://randomuser.me/api/portraits/women/63.jpg',
    description: 'Foto profil wanita 4'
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
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isCopiedId, setIsCopiedId] = useState(false);

  // State IP Address Pengguna
  const [clientIp, setClientIp] = useState<string>(currentUser.ip_address || getCachedClientIp());
  const [setIpDetails] = useState<any>(getCachedIpDetails());
  const [isFetchingIp, setIsFetchingIp] = useState(false);
  const [isCopiedIp, setIsCopiedIp] = useState(false);

  // State Supabase User detail from auth.getUser()
  const [supabaseAuthUser, setSupabaseAuthUser] = useState<{
    emailConfirmed: boolean;
    confirmedAt: string | null;
    lastSignIn: string | null;
  }>({
    emailConfirmed: false,
    confirmedAt: null,
    lastSignIn: null
  });

  const [sessionInfo, setSessionInfo] = useState({
    isActive: false,
    lastSignIn: null as string | null,
    expiresAt: null as number | null,
    device: '-',
    browser: '-',
  });

  const getDeviceInfo = () => {
    const ua = navigator.userAgent;

    const device =
      /Android|iPhone|iPad|iPod/i.test(ua)
        ? /iPad/i.test(ua)
          ? 'iPad'
          : /iPhone|iPod/i.test(ua)
            ? 'iPhone'
            : 'Android'
        : /Windows/i.test(ua)
          ? 'Windows PC'
          : /Macintosh/i.test(ua)
            ? 'Mac'
            : /Linux/i.test(ua)
              ? 'Linux PC'
              : 'Perangkat tidak dikenal';

    const browser =
      /Edg\//i.test(ua)
        ? 'Microsoft Edge'
        : /Chrome\//i.test(ua)
          ? 'Google Chrome'
          : /Firefox\//i.test(ua)
            ? 'Mozilla Firefox'
            : /Safari\//i.test(ua)
              ? 'Safari'
              : 'Browser tidak dikenal';

    return { device, browser };
  };

  useEffect(() => {
    let mounted = true;

    const loadSessionInfo = async () => {
      const client = getSupabaseClient();

      if (!client) return;

      try {
        const { data: sessionData, error: sessionError } =
          await client.auth.getSession();

        if (sessionError || !sessionData.session) {
          if (mounted) {
            setSessionInfo(prev => ({
              ...prev,
              isActive: false,
            }));
          }
          return;
        }

        const { data: userData } = await client.auth.getUser();

        const { device, browser } = getDeviceInfo();

        if (mounted) {
          setSessionInfo({
            isActive: true,
            lastSignIn: userData.user?.last_sign_in_at ?? null,
            expiresAt: sessionData.session.expires_at ?? null,
            device,
            browser,
          });
        }
      } catch (error) {
        console.error('Gagal mengambil informasi sesi:', error);
      }
    };

    loadSessionInfo();

    return () => {
      mounted = false;
    };
  }, []);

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
    setAvatarFile(null);

    setAvatarPreview(prev => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setCustomAvatarUrl('');

    // Deteksi IP publik nyata pengguna
    getClientIp().then(ip => {
      setClientIp(ip);
      setIpDetails(getCachedIpDetails());
    }).catch(() => { });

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

  // Handle Refresh IP Manual
  const handleRefreshIp = async () => {
    setIsFetchingIp(true);
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('rekapta_client_ip');
      }
      const freshIp = await getClientIp();
      setClientIp(freshIp);
      setIpDetails(getCachedIpDetails());
    } finally {
      setIsFetchingIp(false);
    }
  };

  // Handle Copy IP
  const handleCopyIp = () => {
    if (navigator.clipboard && clientIp) {
      navigator.clipboard.writeText(clientIp.replace(/\s*\(.*\)$/, ''));
      setIsCopiedIp(true);
      setTimeout(() => setIsCopiedIp(false), 2000);
    }
  };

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
      setProfileNotice({
        type: 'error',
        text: 'Nama lengkap tidak boleh kosong.'
      });
      return;
    }

    setIsSavingProfile(true);

    try {
      let avatarToSave = customAvatarUrl.trim() || selectedAvatar;

      // Upload avatar ke Supabase Storage jika ada file baru
      if (avatarFile) {
        if (avatarFile.size > MAX_AVATAR_SIZE) {
          throw new Error('Ukuran foto melebihi batas maksimal 2 MB.');
        }
        const client = getSupabaseClient();

        if (!client) {
          throw new Error('Koneksi Supabase tidak tersedia.');
        }

        const extension = avatarFile.name.split('.').pop()?.toLowerCase();

        if (!extension || !['jpg', 'jpeg', 'png', 'webp'].includes(extension)) {
          throw new Error('Format avatar harus JPG, PNG, atau WebP.');
        }

        const filePath = `${currentUser.id}/${crypto.randomUUID()}.${extension}`;

        const { error: uploadError } = await client.storage
          .from('avatar')
          .upload(filePath, avatarFile, {
            cacheControl: '3600',
            contentType: avatarFile.type,
            upsert: false
          });

        if (uploadError) {
          throw uploadError;
        }

        const { data: publicUrlData } = client.storage
          .from('avatar')
          .getPublicUrl(filePath);

        avatarToSave = publicUrlData.publicUrl;
      }

      // Simpan URL avatar ke profil pengguna
      const res = await updateProfile({
        fullName: fullName.trim(),
        avatarUrl: avatarToSave || undefined
      });

      if (res.success) {
        setSelectedAvatar(avatarToSave);
        setAvatarFile(null);

        setAvatarPreview(prev => {
          if (prev) URL.revokeObjectURL(prev);
          return null;
        });

        setCustomAvatarUrl('');

        setProfileNotice({
          type: 'success',
          text: 'Profil dan avatar berhasil diperbarui!'
        });

        setTimeout(() => setProfileNotice(null), 4000);
      } else {
        setProfileNotice({
          type: 'error',
          text: res.error || 'Gagal memperbarui profil.'
        });
      }

    } catch (err: any) {
      setProfileNotice({
        type: 'error',
        text: err?.message || 'Terjadi kesalahan sistem.'
      });
    } finally {
      setIsSavingProfile(false);
    }
  };

  // Upload Avatar dari File Lokal dengan Kompresi Otomatis
  const handleAvatarFileUpload = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

    if (!allowedTypes.includes(file.type)) {
      setProfileNotice({
        type: 'error',
        text: 'Format foto harus JPG, PNG, atau WebP.',
      });
      e.target.value = '';
      return;
    }

    try {
      const compressedFile = await compressAvatar(file);

      if (avatarPreview) {
        URL.revokeObjectURL(avatarPreview);
      }

      setAvatarFile(compressedFile);
      setAvatarPreview(URL.createObjectURL(compressedFile));
      setCustomAvatarUrl('');

      setProfileNotice({
        type: 'success',
        text:
          file.size > MAX_AVATAR_SIZE
            ? `Foto berhasil dikompresi dari ${(file.size / 1024 / 1024).toFixed(2)} MB menjadi ${(compressedFile.size / 1024 / 1024).toFixed(2)} MB.`
            : 'Foto berhasil dipilih.',
      });
    } catch (error) {
      setProfileNotice({
        type: 'error',
        text:
          error instanceof Error
            ? error.message
            : 'Gagal memproses foto.',
      });
    } finally {
      e.target.value = '';
    }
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
      desc: 'Memiliki otoritas entri data pihak, pencatatan akta satuan, serta input batch staging.'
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
              Profil dan Keamanan Akun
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
            Informasi Akun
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
                  {avatarPreview || selectedAvatar ? (
                    <img
                      src={avatarPreview || selectedAvatar}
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

              <div className="space-y-3">
                <h3 className="text-sm font-semibold text-gray-700">
                  Informasi Sesi Login
                </h3>

                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Status Sesi</span>

                  <span className={` ${sessionInfo.isActive ? 'text-green-600' : 'text-red-600'
                    }`}>
                    {sessionInfo.isActive ? '● Aktif' : '● Tidak Aktif'}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Login Terakhir</span>

                  <span className="text-gray-700">
                    {sessionInfo.lastSignIn
                      ? new Date(sessionInfo.lastSignIn).toLocaleString('id-ID')
                      : '-'}
                  </span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Perangkat</span>
                  <span className="text-gray-700">{sessionInfo.device}</span>
                </div>

                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Browser</span>
                  <span className="text-gray-700">{sessionInfo.browser}</span>
                </div>

                <div className="flex items-center justify-between">
                  <span className="text-slate-500 dark:text-slate-400">Alamat IP Anda:</span>
                  <div className="flex items-center gap-1 font-mono text-[11px] text-slate-800 dark:text-slate-200">
                    <span className="font-semibold px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-800 text-sky-700 dark:text-sky-300">
                      {clientIp || 'Memeriksa IP...'}
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyIp}
                      className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors cursor-pointer"
                      title="Salin Alamat IP"
                    >
                      {isCopiedIp ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
                    </button>
                    <button
                      type="button"
                      onClick={handleRefreshIp}
                      disabled={isFetchingIp}
                      className="p-1 hover:bg-slate-100 dark:hover:bg-slate-800 rounded text-slate-400 hover:text-sky-600 transition-colors cursor-pointer"
                      title="Deteksi Ulang IP"
                    >
                      <RefreshCw className={`w-3 h-3 ${isFetchingIp ? 'animate-spin text-sky-600' : ''}`} />
                    </button>
                  </div>
                </div>


                <div className="flex justify-between items-center">
                  <span className="text-gray-500">Sesi Berakhir</span>

                  <span className="text-gray-700">
                    {sessionInfo.expiresAt
                      ? new Date(sessionInfo.expiresAt * 1000).toLocaleString('id-ID')
                      : '-'}
                  </span>
                </div>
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
                  <span>Informasi Akun &amp; Avatar</span>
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
                    <span>Pilih Foto Profil</span>
                    <span className="text-[11px] font-normal text-slate-400">
                      Klik untuk memilih
                    </span>
                  </label>

                  <div className="grid grid-cols-4 sm:grid-cols-6 md:grid-cols-8 gap-2.5">
                    {AVATAR_PRESETS.map((preset) => {
                      const isSelected = selectedAvatar === preset.url;

                      return (
                        <button
                          key={preset.id}
                          type="button"
                          title={preset.description}
                          aria-label={preset.description}
                          aria-pressed={isSelected}
                          onClick={() => {
                            setSelectedAvatar(preset.url);
                            setCustomAvatarUrl('');
                            setAvatarFile(null);

                            setAvatarPreview(prev => {
                              if (prev) URL.revokeObjectURL(prev);
                              return null;
                            });
                          }}
                          className={`relative aspect-square flex items-center justify-center rounded-xl border-2 overflow-hidden transition-all cursor-pointer ${isSelected
                            ? 'border-blue-600 ring-2 ring-blue-500/20'
                            : 'border-slate-200 dark:border-slate-700 hover:border-blue-400'
                            }`}
                        >
                          <img
                            src={preset.url}
                            alt={preset.description}
                            loading="lazy"
                            className="w-full h-full object-cover"
                          />

                          {isSelected && (
                            <span className="absolute top-1 right-1 flex items-center justify-center w-5 h-5 rounded-full bg-blue-600 text-white shadow">
                              <Check size={12} strokeWidth={3} />
                            </span>
                          )}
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
                        const value = e.target.value;
                        setCustomAvatarUrl(value);
                        if (value.trim()) {
                          setSelectedAvatar(value.trim());
                          setAvatarFile(null);
                          setAvatarPreview(prev => {
                            if (prev) URL.revokeObjectURL(prev);
                            return null;
                          });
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
                    Didukung format PNG, JPG, WebP. Foto akan disimpan di Supabase Storage (bucket avatar), sedangkan URL-nya disimpan pada profil pengguna.
                  </p>
                </div>

                {/* Data Input Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="space-y-1.5">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Nama Lengkap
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
                    <span>Perbarui Profil</span>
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
                      Lupa kata sandi lama Anda? Supabase Auth dapat mengirimkan tautan pemulihan langsung ke alamat email terdaftar (<strong>{currentUser.email}</strong>).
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
