import React, { useState, useEffect } from 'react';
import {
  Scale,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Check,
  ShieldCheck,
  DatabaseZap,
  LockKeyhole,
  SearchCode,
  FileLock2,
  ArrowRight,
  Sun,
  Moon,
  Sparkles,
  UserCheck
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useTheme } from '../../context/ThemeContext';
import { UserRole } from '../../types';

interface AuthPagesProps {
  onAuthSuccess?: () => void;
  onBackToApp?: () => void;
  canBackToApp?: boolean;
}

// Data Video Carousel & Copywriting Profesional Notaris & PPAT
const CAROUSEL_SLIDES = [
  {
    id: 1,
    videoUrl: 'https://res.cloudinary.com/dn8riplwe/video/upload/v1792312826/public_videos_05_wzdn9p.mp4',
    title: 'Transformasi Legalitas Digital.',
    description: 'Arsitektur pencatatan akta yang menggabungkan kepatuhan hukum dengan kecepatan otomasi tingkat lanjut.'
  },
  {
    id: 2,
    videoUrl: 'https://res.cloudinary.com/dn8riplwe/video/upload/v1792312352/public_videos_01_rhxrzj.mp4',
    title: 'Integritas Hukum Digital',
    description: 'Otomasi pencatatan akta dan repertorium bulanan dengan jaminan immutability dan keamanan tingkat tinggi.'
  },
  {
    id: 3,
    videoUrl: 'https://res.cloudinary.com/dn8riplwe/video/upload/v1792312347/public_videos_03_vurnmk.mp4',
    title: 'Sinergi & Otorisasi',
    description: 'Alur kerja real-time yang menjembatani Staf Input dan validasi final oleh Notaris/PPAT secara presisi.'
  },
  {
    id: 4,
    videoUrl: 'https://res.cloudinary.com/dn8riplwe/video/upload/v1792312363/public_videos_02_isionz.mp4',
    title: 'Audit Trail Komprehensif',
    description: 'Setiap perubahan data tercatat transparan, menjaga keandalan rekam jejak untuk perlindungan para pihak.'
  }
];

export const AuthPages: React.FC<AuthPagesProps> = ({
  onAuthSuccess,
  onBackToApp,
  canBackToApp = false
}) => {
  const { login, register, isAuthenticated, currentUser } = useAuth();
  const { theme, toggleTheme } = useTheme();

  const [isLogin, setIsLogin] = useState(true);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // Carousel State
  const [activeSlide, setActiveSlide] = useState(0);

  // Form States
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<UserRole>('STAF_INPUT');

  // Password Requirements State
  const [pwdReqs, setPwdReqs] = useState({
    length: false,
    upper: false,
    lower: false,
    number: false,
    special: false
  });

  // Handle Carousel Auto-Slide
  useEffect(() => {
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % CAROUSEL_SLIDES.length);
    }, 6000);
    return () => clearInterval(timer);
  }, []);

  // Handle Password Strength Validation
  useEffect(() => {
    setPwdReqs({
      length: password.length >= 8,
      upper: /[A-Z]/.test(password),
      lower: /[a-z]/.test(password),
      number: /[0-9]/.test(password),
      special: /[^A-Za-z0-9]/.test(password)
    });
  }, [password]);

  const passwordScore = Object.values(pwdReqs).filter(Boolean).length;
  const isPasswordMatch = password === confirmPassword && confirmPassword.length > 0;
  const isFormValid = isLogin || (passwordScore === 5 && isPasswordMatch && username.trim() && fullName.trim());

  const resetForm = () => {
    setErrorMessage(null);
    setSuccessMessage(null);
    setShowPassword(false);
    setShowConfirmPassword(false);
  };

  const handleToggleMode = () => {
    setIsLogin(!isLogin);
    resetForm();
  };

  // Quick fill helper for the 3 registered actors
  const handleQuickFill = (emailVal: string, defaultUsername: string, defaultName: string, roleVal: UserRole) => {
    if (isLogin) {
      setIdentifier(emailVal);
      setPassword('Notaris123!');
      setErrorMessage(null);
      setSuccessMessage(`Form diisi dengan akun ${roleVal}. Klik "Masuk" untuk melanjutkan.`);
    } else {
      setIdentifier(emailVal);
      setUsername(defaultUsername);
      setFullName(defaultName);
      setRole(roleVal);
      setPassword('Notaris123!');
      setConfirmPassword('Notaris123!');
      setErrorMessage(null);
      setSuccessMessage(`Form registrasi diisi dengan preset ${roleVal}.`);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await login(identifier, password);
      if (!res.success) {
        setErrorMessage(res.error || 'Autentikasi ditolak. Verifikasi kembali email dan kata sandi Anda.');
      } else {
        setSuccessMessage('Autentikasi berhasil diverifikasi. Mengalihkan ke dashboard...');
        setTimeout(() => {
          if (onAuthSuccess) onAuthSuccess();
        }, 300);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Autentikasi ditolak. Verifikasi kembali email dan kata sandi Anda.');
    } finally {
      setLoading(false);
    }
  };

  const handleSignUp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isFormValid) return;

    setLoading(true);
    setErrorMessage(null);
    setSuccessMessage(null);

    try {
      const res = await register({
        username: username.trim(),
        fullName: fullName.trim(),
        email: identifier.trim(),
        password,
        role
      });

      if (!res.success) {
        setErrorMessage(res.error || 'Registrasi gagal diproses. Terjadi anomali pada sistem.');
      } else {
        setSuccessMessage('Akun berhasil didaftarkan dan terhubung ke profil pengguna. Menginisialisasi sesi...');
        setTimeout(() => {
          if (onAuthSuccess) onAuthSuccess();
        }, 400);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Registrasi gagal diproses. Terjadi anomali pada sistem.');
    } finally {
      setLoading(false);
    }
  };

  const getStrengthBarColor = (index: number) => {
    if (passwordScore === 0) return 'bg-slate-200 dark:bg-slate-800';
    if (passwordScore <= 2) return index < passwordScore ? 'bg-red-500' : 'bg-slate-200 dark:bg-slate-800';
    if (passwordScore <= 4) return index < passwordScore ? 'bg-amber-500' : 'bg-slate-200 dark:bg-slate-800';
    return 'bg-blue-600 dark:bg-blue-500';
  };

  return (
    <>
      <style>{`
        /* Text Reveal Animation */
        .text-reveal-up {
          animation: revealUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
        }
        @keyframes revealUp {
          from { opacity: 0; transform: translateY(20px); }
          to { opacity: 1; transform: translateY(0); }
        }

        /* Float & Bounce Animation for Glass Icons */
        @keyframes floatBounce1 {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          33% { transform: translate(15px, -25px) rotate(8deg); }
          66% { transform: translate(-10px, 15px) rotate(-5deg); }
        }
        @keyframes floatBounce2 {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          33% { transform: translate(-20px, 15px) rotate(-10deg); }
          66% { transform: translate(10px, -15px) rotate(5deg); }
        }
        @keyframes floatBounce3 {
          0%, 100% { transform: translate(0, 0) rotate(0deg); }
          50% { transform: translate(0px, -30px) rotate(12deg); }
        }

        .animate-glass-1 { animation: floatBounce1 12s infinite ease-in-out; }
        .animate-glass-2 { animation: floatBounce2 15s infinite ease-in-out; }
        .animate-glass-3 { animation: floatBounce3 10s infinite ease-in-out; }
        .animate-glass-4 { animation: floatBounce1 14s infinite ease-in-out reverse; }
        .animate-glass-5 { animation: floatBounce2 18s infinite ease-in-out reverse; }

        /* Custom Scrollbar for Form Area */
        .custom-scrollbar::-webkit-scrollbar {
          width: 6px;
        }
        .custom-scrollbar::-webkit-scrollbar-track {
          background: transparent;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb {
          background: rgba(148, 163, 184, 0.3);
          border-radius: 10px;
        }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover {
          background: rgba(148, 163, 184, 0.5);
        }
      `}</style>

      {/* Main Container - Strict Viewport Height */}
      <div className="flex h-screen w-full bg-white dark:bg-[#0A0A0A] font-sans overflow-hidden transition-colors">

        {/* LEFT PANEL: Sticky Video Banner (55% width, non-scrollable) */}
        <div className="hidden lg:flex lg:w-[55%] h-full relative bg-slate-900 overflow-hidden flex-col justify-between p-12 z-0 select-none">

          {/* Video Backgrounds */}
          {CAROUSEL_SLIDES.map((slide, index) => (
            <video
              key={slide.id}
              autoPlay
              muted
              loop
              playsInline
              className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-1000 ease-in-out ${
                activeSlide === index ? 'opacity-40' : 'opacity-0'
              }`}
              src={slide.videoUrl}
            />
          ))}

          {/* Floating Glassmorphism Icons (E-Ledger Concept) */}
          <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden">
            {/* Top Right */}
            <div className="absolute top-[15%] right-[10%] p-4 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl animate-glass-1 shadow-2xl shadow-sky-900/50">
              <ShieldCheck className="w-8 h-8 text-sky-300" />
            </div>
            {/* Middle Left */}
            <div className="absolute top-[40%] left-[15%] p-3 bg-white/5 backdrop-blur-sm border border-white/10 rounded-xl animate-glass-2 shadow-xl shadow-blue-900/40">
              <FileLock2 className="w-6 h-6 text-blue-300" />
            </div>
            {/* Center Right */}
            <div className="absolute top-[55%] right-[20%] p-5 bg-indigo-500/20 backdrop-blur-lg border border-indigo-300/30 rounded-[2rem] animate-glass-3 shadow-2xl shadow-indigo-900/50">
              <DatabaseZap className="w-10 h-10 text-indigo-300" />
            </div>
            {/* Bottom Left */}
            <div className="absolute bottom-[25%] left-[10%] p-3.5 bg-white/10 backdrop-blur-md border border-white/20 rounded-full animate-glass-4 shadow-lg shadow-sky-900/30">
              <LockKeyhole className="w-5 h-5 text-sky-200" />
            </div>
            {/* Top Center */}
            <div className="absolute top-[25%] left-[45%] p-2.5 bg-blue-500/10 backdrop-blur-sm border border-blue-300/20 rounded-lg animate-glass-5">
              <SearchCode className="w-4 h-4 text-blue-200" />
            </div>
          </div>

          {/* Gradient Overlays */}
          <div className="absolute inset-0 bg-gradient-to-b from-slate-950/60 via-transparent to-slate-950/90 z-10" />
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-blue-900/30 via-transparent to-transparent z-10" />

          {/* Logo Brand (Top relative) */}
          <div className="relative z-20 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center border border-white/20 shadow-lg">
                <Scale className="w-6 h-6 text-white" />
              </div>
              <div>
                <span className="font-sans text-2xl font-bold text-white tracking-tight drop-shadow-md">
                  E-Ledger <span className="font-light text-sky-300">Rekapta</span>
                </span>
                <p className="text-[11px] text-slate-300 font-medium tracking-wide">
                  Kantor Notaris &amp; PPAT Lia Amalia, S.H. · Kota Cirebon
                </p>
              </div>
            </div>

            <div className="px-3 py-1 bg-white/10 backdrop-blur-md rounded-full border border-white/15 text-[11px] text-slate-200 font-mono flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              <span>UUJN &amp; Permenkumham No. 16/2021</span>
            </div>
          </div>

          {/* Carousel Text Copy (Bottom relative) */}
          <div className="relative z-20 w-full max-w-xl flex flex-col justify-end">
            <div className="relative mb-6">
              {CAROUSEL_SLIDES.map((slide, index) => (
                <div
                  key={slide.id}
                  className={`transition-all duration-500 ${
                    activeSlide === index
                      ? 'opacity-100 relative z-10'
                      : 'opacity-0 absolute inset-0 pointer-events-none z-0'
                  }`}
                >
                  <h2 className="text-[2.35rem] font-medium text-white mb-3 tracking-tighter leading-[1.1] text-reveal-up drop-shadow-lg">
                    {slide.title}
                  </h2>
                  <p
                    className="text-slate-300 text-base lg:text-lg leading-relaxed font-light text-reveal-up drop-shadow-md"
                    style={{ animationDelay: '0.1s' }}
                  >
                    {slide.description}
                  </p>
                </div>
              ))}
            </div>

            {/* Pagination Dots */}
            <div className="flex items-center gap-3 pt-2">
              {CAROUSEL_SLIDES.map((_, index) => (
                <button
                  key={index}
                  onClick={() => setActiveSlide(index)}
                  className="group py-2 cursor-pointer focus:outline-none"
                  aria-label={`Pindah ke slide ${index + 1}`}
                >
                  <div
                    className={`h-1.5 rounded-full transition-all duration-500 shadow-sm ${
                      activeSlide === index
                        ? 'w-10 bg-blue-500'
                        : 'w-2 bg-slate-500/50 group-hover:bg-slate-400'
                    }`}
                  />
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT PANEL: Scrollable Form Area with Flex-Centered Layout */}
        <div className="w-full lg:w-[45%] h-full overflow-y-auto overflow-x-hidden bg-white dark:bg-[#0A0A0A] relative custom-scrollbar flex flex-col z-10">

          {/* Decorative Background Blurs */}
          <div className="absolute top-0 right-0 w-96 h-96 bg-blue-500/10 rounded-full blur-[100px] pointer-events-none -translate-y-1/2 translate-x-1/3" />
          <div className="absolute bottom-0 left-0 w-96 h-96 bg-indigo-500/10 rounded-full blur-[100px] pointer-events-none translate-y-1/3 -translate-x-1/3" />

          {/* Top Actions: Theme Toggle & Back to Dashboard */}
          <div className="relative z-30 flex items-center justify-between px-6 sm:px-10 pt-6">
            <div className="flex items-center gap-2">
              {canBackToApp && onBackToApp && (
                <button
                  type="button"
                  onClick={onBackToApp}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  <ArrowRight className="w-3.5 h-3.5 rotate-180" />
                  <span>Ke Dashboard</span>
                </button>
              )}
              {isAuthenticated && (
                <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium flex items-center gap-1 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">
                  <UserCheck className="w-3 h-3" />
                  <span>Aktif: {currentUser.name}</span>
                </span>
              )}
            </div>

            <button
              type="button"
              onClick={toggleTheme}
              className="p-2 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
              title={`Beralih ke mode ${theme === 'dark' ? 'terang' : 'gelap'}`}
              aria-label="Toggle tema"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>

          {/* Centered Content Wrapper */}
          <div className="flex-1 flex flex-col justify-center px-6 sm:px-12 md:px-16 lg:px-20 py-8 min-h-max relative z-20">
            <div className="w-full max-w-[430px] mx-auto space-y-7">

              {/* Mobile Branding Header */}
              <div className="flex lg:hidden items-center justify-center gap-2.5 mb-2">
                <div className="w-10 h-10 bg-slate-900 dark:bg-white rounded-xl flex items-center justify-center shadow-md shadow-slate-900/20">
                  <Scale className="w-5 h-5 text-white dark:text-slate-900" />
                </div>
                <div className="text-left">
                  <span className="font-sans text-xl font-bold tracking-tight text-slate-900 dark:text-white block">
                    Rekapta.
                  </span>
                  <span className="text-[10px] text-slate-400 font-medium">
                    Kantor Notaris &amp; PPAT Lia Amalia, S.H.
                  </span>
                </div>
              </div>

              {/* Headline */}
              <div className="space-y-1.5 text-center lg:text-left">
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {isLogin ? 'Masuk ke Rekapta.' : 'Buat akun Anda.'}
                </h1>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 font-light">
                  {isLogin
                    ? 'Gunakan email atau username terdaftar untuk melanjutkan ke buku ledger.'
                    : 'Lengkapi data identitas untuk pendaftaran hak akses ke sistem legal.'}
                </p>
              </div>

              {/* 3 Aktor Utama yang Terdaftar di Supabase Auth */}
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#121212] border border-slate-200/80 dark:border-slate-800/80">
                <div className="flex items-center justify-between text-[11px] text-slate-600 dark:text-slate-400 mb-2 font-medium">
                  <span className="flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-sky-500" />
                    <span>3 Aktor Terdaftar di Supabase Auth:</span>
                  </span>
                  <span className="text-[10px] text-slate-400">1-Klik Isi Form</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleQuickFill('staf.input@rekapta.legal', 'staf_input', 'Ardiansyah (Staf Input)', 'STAF_INPUT')}
                    className="p-2 rounded-xl text-left bg-white dark:bg-[#1a1a1a] hover:bg-sky-50 dark:hover:bg-sky-950/30 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-300 dark:hover:border-sky-700 transition-all cursor-pointer group"
                  >
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate">
                      Staf Input
                    </div>
                    <div className="text-[9px] text-slate-400 truncate">staf_input</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickFill('notaris.lia@rekapta.legal', 'notaris_lia', 'Lia Amalia, S.H.', 'NOTARIS')}
                    className="p-2 rounded-xl text-left bg-white dark:bg-[#1a1a1a] hover:bg-sky-50 dark:hover:bg-sky-950/30 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-300 dark:hover:border-sky-700 transition-all cursor-pointer group"
                  >
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate">
                      Notaris
                    </div>
                    <div className="text-[9px] text-slate-400 truncate">notaris_lia</div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleQuickFill('admin.it@rekapta.legal', 'admin_it', 'Admin Teknis IT', 'ADMIN')}
                    className="p-2 rounded-xl text-left bg-white dark:bg-[#1a1a1a] hover:bg-sky-50 dark:hover:bg-sky-950/30 border border-slate-200/80 dark:border-slate-700/80 hover:border-sky-300 dark:hover:border-sky-700 transition-all cursor-pointer group"
                  >
                    <div className="text-[11px] font-bold text-slate-800 dark:text-slate-200 group-hover:text-sky-600 dark:group-hover:text-sky-400 truncate">
                      Admin IT
                    </div>
                    <div className="text-[9px] text-slate-400 truncate">admin_it</div>
                  </button>
                </div>
              </div>

              {/* Notifications */}
              {errorMessage && (
                <div className="p-3.5 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl flex items-start gap-2.5 text-xs text-rose-700 dark:text-rose-300 shadow-xs animate-in fade-in">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{errorMessage}</span>
                </div>
              )}
              {successMessage && (
                <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/40 rounded-xl flex items-start gap-2.5 text-xs text-emerald-700 dark:text-emerald-300 shadow-xs animate-in fade-in">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span className="leading-relaxed">{successMessage}</span>
                </div>
              )}

              {/* Form Content */}
              <form onSubmit={isLogin ? handleLogin : handleSignUp} className="space-y-4">

                {!isLogin && (
                  <div className="space-y-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 ml-1">
                          Username
                        </label>
                        <input
                          type="text"
                          required
                          value={username}
                          onChange={(e) => setUsername(e.target.value)}
                          placeholder="staf_ardi"
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all shadow-2xs placeholder-slate-400"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 ml-1">
                          Nama Lengkap
                        </label>
                        <input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Sesuai KTP/SK"
                          className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all shadow-2xs placeholder-slate-400"
                        />
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 ml-1">
                        Otoritas Sistem (Role)
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {(['STAF_INPUT', 'NOTARIS', 'ADMIN'] as UserRole[]).map((r) => (
                          <button
                            key={r}
                            type="button"
                            onClick={() => setRole(r)}
                            className={`py-2 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
                              role === r
                                ? 'bg-blue-600 text-white border-blue-600 shadow-md shadow-blue-600/20'
                                : 'bg-white dark:bg-[#111] text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700 shadow-2xs'
                            }`}
                          >
                            {r.replace('_', ' ')}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 ml-1">
                    {isLogin ? 'Alamat Email atau Username' : 'Alamat Surel (Email)'}
                  </label>
                  <input
                    type={isLogin ? 'text' : 'email'}
                    required
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder={isLogin ? 'email@domain.com atau username' : 'rekapta@domain.com'}
                    className="w-full px-3.5 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all shadow-2xs placeholder-slate-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <div className="flex justify-between items-center ml-1 pr-1">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Kata Sandi
                    </label>
                    {isLogin && (
                      <span className="text-[11px] font-medium text-slate-400">
                        Default: Notaris123!
                      </span>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-[#111] border border-slate-200 dark:border-slate-800 rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 transition-all shadow-2xs placeholder-slate-400"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 rounded-md focus:outline-none transition-colors cursor-pointer"
                      aria-label="Tampilkan sandi"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Complex Password Validation Bar in Register mode */}
                {!isLogin && password.length > 0 && (
                  <div className="space-y-2.5 pt-1">
                    <div className="flex gap-1 h-1.5 px-1">
                      {[0, 1, 2, 3, 4].map((i) => (
                        <div
                          key={i}
                          className={`flex-1 rounded-full transition-colors duration-300 ${getStrengthBarColor(i)}`}
                        />
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-y-1 text-[10px] sm:text-[11px] px-1">
                      <div
                        className={`flex items-center gap-1.5 ${
                          pwdReqs.length ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {pwdReqs.length ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-700 ml-0.5 mr-0.5" />
                        )}{' '}
                        Min. 8 Karakter
                      </div>
                      <div
                        className={`flex items-center gap-1.5 ${
                          pwdReqs.upper ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {pwdReqs.upper ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-700 ml-0.5 mr-0.5" />
                        )}{' '}
                        Huruf Kapital
                      </div>
                      <div
                        className={`flex items-center gap-1.5 ${
                          pwdReqs.lower ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {pwdReqs.lower ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-700 ml-0.5 mr-0.5" />
                        )}{' '}
                        Huruf Kecil
                      </div>
                      <div
                        className={`flex items-center gap-1.5 ${
                          pwdReqs.number ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {pwdReqs.number ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-700 ml-0.5 mr-0.5" />
                        )}{' '}
                        Kombinasi Angka
                      </div>
                      <div
                        className={`flex items-center gap-1.5 ${
                          pwdReqs.special ? 'text-emerald-600 dark:text-emerald-400 font-medium' : 'text-slate-400'
                        }`}
                      >
                        {pwdReqs.special ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <div className="w-2.5 h-2.5 rounded-full border border-slate-300 dark:border-slate-700 ml-0.5 mr-0.5" />
                        )}{' '}
                        Simbol Spesial
                      </div>
                    </div>
                  </div>
                )}

                {!isLogin && (
                  <div className="space-y-1.5 pt-1">
                    <label className="text-xs font-semibold text-slate-800 dark:text-slate-200 ml-1">
                      Verifikasi Kata Sandi
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPassword ? 'text' : 'password'}
                        required
                        value={confirmPassword}
                        onChange={(e) => setConfirmPassword(e.target.value)}
                        placeholder="Ulangi kata sandi"
                        className={`w-full pl-3.5 pr-11 py-2.5 bg-slate-50 dark:bg-[#111] border rounded-xl text-xs sm:text-sm focus:bg-white dark:focus:bg-[#111] focus:outline-none transition-all shadow-2xs placeholder-slate-400 ${
                          confirmPassword.length > 0
                            ? isPasswordMatch
                              ? 'border-emerald-500 focus:ring-1 focus:ring-emerald-500'
                              : 'border-red-500 focus:ring-1 focus:ring-red-500'
                            : 'border-slate-200 dark:border-slate-800 focus:border-blue-600 focus:ring-1 focus:ring-blue-600'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 p-1.5 rounded-md focus:outline-none transition-colors cursor-pointer"
                        aria-label="Tampilkan verifikasi sandi"
                      >
                        {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={loading || (!isLogin && !isFormValid)}
                  className="w-full py-3 bg-blue-600 hover:bg-blue-700 text-white disabled:opacity-50 disabled:cursor-not-allowed font-medium rounded-xl text-sm transition-all shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2 mt-6 cursor-pointer"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : null}
                  <span>{isLogin ? 'Masuk ke Rekapta' : 'Daftar Akun Baru'}</span>
                </button>
              </form>

              {/* Bottom Actions & Mode Toggle */}
              <div className="flex flex-col items-center gap-4 pt-3 pb-2">
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  {isLogin ? 'Belum memiliki akun? ' : 'Sudah memiliki akun? '}
                  <button
                    type="button"
                    onClick={handleToggleMode}
                    className="text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 font-semibold transition-colors underline-offset-4 cursor-pointer"
                  >
                    {isLogin ? 'Daftar sekarang' : 'Log in'}
                  </button>
                </p>

                <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center max-w-[320px] leading-relaxed">
                  Dengan masuk, Anda tunduk pada Kebijakan Privasi dan Protokol Keamanan E-Ledger Rekapta. Enkripsi TLS 1.3 &amp; RLS PostgreSQL aktif.
                </p>
              </div>

            </div>
          </div>
        </div>
      </div>
    </>
  );
};