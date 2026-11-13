import { getSupabaseClient } from '../core/supabase/client';
import { UserProfile, UserRole } from '../types';
import { getClientIp } from './ipService';
import { saveAuditLog } from './auditService';

export interface AuthResponse {
  success: boolean;
  user?: UserProfile;
  error?: string;
  message?: string;
  requiresEmailConfirmation?: boolean;

}

export const PRESET_DEMO_USERS: Record<UserRole, UserProfile> = {
  STAF_INPUT: {
    id: 'user-staf-input-01',
    email: 'staf.input@rekapta.legal',
    username: 'staf_input',
    name: 'Ardiansyah (Staf Input)',
    role: 'STAF_INPUT',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  },
  NOTARIS: {
    id: 'user-notaris-lia',
    email: 'notaris.lia@rekapta.legal',
    username: 'notaris_lia',
    name: 'Lia Amalia, S.H. (Notaris)',
    role: 'NOTARIS',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  },
  ADMIN: {
    id: 'user-admin-it',
    email: 'admin.it@rekapta.legal',
    username: 'admin_it',
    name: 'Admin Teknis IT',
    role: 'ADMIN',
    isActive: true,
    createdAt: '2026-10-01T08:00:00Z'
  }
};

/**
 * Resolves an email address given either an email or a username.
 */
export async function resolveEmailFromIdentifier(identifier: string): Promise<{ email?: string; error?: string }> {
  const clean = identifier.trim();
  if (!clean) return { error: 'Username atau email wajib diisi.' };

  if (clean.includes('@')) {
    return { email: clean };
  }

  const client = getSupabaseClient();
  if (!client) {
    // Check preset demo users for matching username
    const foundDemo = Object.values(PRESET_DEMO_USERS).find(
      u => u.username?.toLowerCase() === clean.toLowerCase()
    );
    if (foundDemo) {
      return { email: foundDemo.email };
    }
    return { error: 'Supabase belum terhubung dan username tidak ditemukan di preset demo.' };
  }

  try {
    // 1. Try RPC resolve_email_from_username
    const { data: rpcEmail, error: rpcErr } = await client.rpc('resolve_email_from_username', {
      p_username: clean
    });

    if (!rpcErr && rpcEmail) {
      return { email: rpcEmail };
    }

    // 2. Fallback query direct on user_profiles
    const { data, error } = await client
      .from('user_profiles')
      .select('email')
      .ilike('username', clean)
      .maybeSingle();

    if (!error && data?.email) {
      return { email: data.email };
    }

    return { error: `Username "${clean}" tidak ditemukan. Silakan periksa kembali atau gunakan email.` };
  } catch (err: any) {
    return { error: err?.message || 'Gagal mencari identitas pengguna.' };
  }
}

/**
 * Login with either Email or Username + Password.
 */
export async function loginUser(identifier: string, password: string): Promise<AuthResponse> {
  const cleanId = identifier.trim();
  if (!cleanId || !password) {
    return { success: false, error: 'Username/Email dan Password wajib diisi.' };
  }

  const client = getSupabaseClient();
  if (!client) {
    // Demo mode login
    const foundDemo = Object.values(PRESET_DEMO_USERS).find(
      u => u.username?.toLowerCase() === cleanId.toLowerCase() || u.email.toLowerCase() === cleanId.toLowerCase()
    );
    if (foundDemo) {
      return {
        success: true,
        user: foundDemo,
        message: 'Login berhasil dalam Mode Demo (Supabase belum terhubung).'
      };
    }
    return {
      success: false,
      error: 'Koneksi Supabase belum terkonfigurasi. Untuk mencoba demo, gunakan "staf_input", "notaris_lia", atau "admin_it".'
    };
  }

  // 1. Resolve email
  const resolution = await resolveEmailFromIdentifier(cleanId);
  if (resolution.error || !resolution.email) {
    return { success: false, error: resolution.error || 'Username tidak ditemukan.' };
  }

  // 2. Sign in via Supabase Auth
  try {
    const { data: authData, error: authError } = await client.auth.signInWithPassword({
      email: resolution.email,
      password
    });

    if (authError || !authData.user) {
      let customErrorMessage = authError?.message || 'Gagal masuk ke dashboard.';

      if (authError?.message?.includes('Invalid login credentials')) {
        customErrorMessage = 'Kata sandi atau identitas login salah.';
      } else if (authError?.message?.includes('Email not confirmed')) {
        customErrorMessage = 'Email Anda belum dikonfirmasi. Silakan periksa pesan masuk (inbox/spam) pada email Anda untuk mengaktifkan akun.';
      }
        return {
          success: false,
          error: customErrorMessage
        };
      }

      // 3. Fetch user profile from user_profiles
      const userProfile = await fetchUserProfile(authData.user.id, authData.user.email || resolution.email);
      const clientIp = await getClientIp();

      // 4. Update IP ke user metadata dan catat audit log login
      try {
        await client.auth.updateUser({
          data: {
            last_sign_in_ip: clientIp,
            last_ip: clientIp
          }
        });
      } catch {
        // non-fatal
      }

      saveAuditLog(
        userProfile.name,
        userProfile.role,
        'INSERT',
        'user_sessions',
        authData.user.id,
        `Autentikasi Pengguna: ${userProfile.name} (${userProfile.email})`,
        null,
        {
          login_time: new Date().toISOString(),
          client_ip: clientIp,
          email: userProfile.email,
          role: userProfile.role
        }
      );

      return {
        success: true,
        user: userProfile,
        message: 'Login berhasil!'
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Terjadi kesalahan sistem saat login.' };
    }
  }

/**
 * Register new user with username, full_name, email, and password.
 */
export async function registerUser(params: {
    username: string;
    fullName: string;
    email: string;
    password: string;
    role?: UserRole;
  }): Promise<AuthResponse> {
    const { username, fullName, email, password } = params;
    const cleanUsername = username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();

    if (!cleanUsername || !cleanName || !cleanEmail || !password) {
      return { success: false, error: 'Semua kolom pendaftaran wajib diisi lengkap.' };
    }

    if (password.length < 6) {
      return { success: false, error: 'Kata sandi minimal 6 karakter.' };
    }

    const client = getSupabaseClient();
    if (!client) {
      return {
        success: false,
        error: 'Registrasi akun nyata memerlukan koneksi Supabase yang aktif. Silakan hubungkan Supabase terlebih dahulu.'
      };
    }

    const role: UserRole = 'STAF_INPUT';

    try {
      // 1. Pengecekan Username saat Registrasi (Hanya menerima boolean true/false)
      const { data: isTaken, error: checkErr } = await client.rpc('check_username_exists', {
        p_username: cleanUsername
      });

      if (checkErr) {
        console.warn('Gagal memeriksa username:', checkErr.message);
      }

      if (isTaken) {
        return {
          success: false,
          error: `Username "${cleanUsername}" sudah digunakan. Silakan pilih username lain.`
        };
      }

      // 2. Pemanggilan Supabase Auth signUp
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/auth?verified=true`: undefined;
      const { data: authData, error: authErr } = await client.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: {
            username: cleanUsername,
            full_name: cleanName,
            role
          },
          emailRedirectTo: redirectUrl
        }
      });

      if (authErr) {
        return { success: false, error: authErr.message };
      }

      if (!authData.user) {
        return { success: false, error: 'Gagal membuat pengguna pada Supabase Auth.' };
      }

      // 3. Deteksi Email Duplikat (Supabase User Enumeration Protection)
      // Jika email sudah terdaftar, Supabase mengembalikan user dengan array identities kosong
      if (authData.user.identities && authData.user.identities.length === 0) {
        return {
          success: false,
          error: `Alamat email "${cleanEmail}" sudah terdaftar. Silakan gunakan email lain atau lakukan login.`
        };
      }

      // 4. Penanganan Sesi / Konfirmasi Email
      const hasActiveSession = !!authData.session;
      const isEmailConfirmed = !!authData.user.email_confirmed_at;

      if (!hasActiveSession && !isEmailConfirmed) {
        return {
          success: true,
          requiresEmailConfirmation: true,
          user: {
            id: authData.user.id,
            email: cleanEmail,
            username: cleanUsername,
            name: cleanName,
            role,
            isActive: true,
            createdAt: new Date().toISOString()
          },
          message: `Tautan verifikasi telah dikirim ke ${cleanEmail}. Silakan periksa kotak masuk email Anda.`
        };
      }

      const newUserProfile: UserProfile = {
        id: authData.user.id,
        email: cleanEmail,
        username: cleanUsername,
        name: cleanName,
        role,
        isActive: true,
        createdAt: new Date().toISOString()
      };

      return {
        success: true,
        user: newUserProfile,
        message: 'Pendaftaran berhasil! Akun Anda siap digunakan.'
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal melakukan pendaftaran akun.' };
    }
  }

  /**
   * Kirim ulang email verifikasi pendaftaran akun.
   */
  export async function resendConfirmationEmail(email: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Koneksi Supabase belum terkonfigurasi.' };
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Email wajib diisi.' };
    }

    try {
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/` : undefined;
      const { error } = await client.auth.resend({
        type: 'signup',
        email: cleanEmail,
        options: {
          emailRedirectTo: redirectUrl
        }
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return {
        success: true,
        message: `Email verifikasi baru berhasil dikirim ke ${cleanEmail}! Silakan cek inbox/spam Anda.`
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal mengirim ulang email verifikasi.' };
    }
  }

  /**
   * Perbarui metadata profil pengguna (Nama Lengkap dan Avatar).
   */
  export async function updateUserProfileData(params: {
    fullName?: string;
    avatarUrl?: string;
  }): Promise<{ success: boolean; user?: UserProfile; message?: string; error?: string }> {
    const client = getSupabaseClient();

    if (!client) {
      return {
        success: false,
        error: 'Koneksi Supabase belum terkonfigurasi.'
      };
    }

    try {
      // 1. Ambil user yang sedang login
      const { data: authData, error: authError } = await client.auth.getUser();

      if (authError || !authData.user) {
        return {
          success: false,
          error: 'Sesi pengguna tidak ditemukan. Silakan login kembali.'
        };
      }

      const userId = authData.user.id;

      // 2. Siapkan data update
      const dbUpdate: {
        full_name?: string;
        avatar_url?: string;
      } = {};

      if (params.fullName !== undefined) {
        dbUpdate.full_name = params.fullName.trim();
      }

      if (params.avatarUrl !== undefined) {
        dbUpdate.avatar_url = params.avatarUrl;
      }

      if (Object.keys(dbUpdate).length === 0) {
        return {
          success: false,
          error: 'Tidak ada perubahan profil.'
        };
      }

      // 3. Update tabel user_profiles
      const { data: updatedProfile, error: dbError } = await client
        .from('user_profiles')
        .update(dbUpdate)
        .eq('id', userId)
        .select('id, full_name, avatar_url')
        .maybeSingle();

      if (dbError) {
        console.error('Profile database update error:', dbError);

        return {
          success: false,
          error: `Gagal menyimpan profil: ${dbError.message}`
        };
      }

      if (!updatedProfile) {
        return {
          success: false,
          error: 'Profil tidak ditemukan atau tidak memiliki izin untuk diperbarui. Periksa kebijakan RLS.'
        };
      }

      // 4. Sinkronisasi Auth Metadata
      const metadataUpdate: Record<string, string> = {};

      if (params.fullName !== undefined) {
        metadataUpdate.full_name = params.fullName.trim();
      }

      if (params.avatarUrl !== undefined) {
        metadataUpdate.avatar_url = params.avatarUrl;
      }

      const { error: metadataError } = await client.auth.updateUser({
        data: metadataUpdate
      });

      if (metadataError) {
        console.warn('Auth metadata sync warning:', metadataError);
      }

      // 5. Ambil profil terbaru dari database
      const refreshed = await fetchUserProfile(
        userId,
        authData.user.email || ''
      );

      return {
        success: true,
        user: refreshed,
        message: 'Profil berhasil diperbarui!'
      };

    } catch (err: any) {
      console.error('Update profile error:', err);

      return {
        success: false,
        error: err?.message || 'Gagal memperbarui profil pengguna.'
      };
    }
  }

  /**
   * Ganti kata sandi dengan memvalidasi kata sandi saat ini terlebih dahulu.
   */
  export async function changePasswordWithValidation(
    currentPassword: string,
    newPassword: string
  ): Promise<{ success: boolean; message?: string; error?: string }> {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Koneksi Supabase belum terkonfigurasi.' };
    }

    if (!currentPassword) {
      return { success: false, error: 'Kata sandi saat ini wajib diisi untuk verifikasi keamanan.' };
    }

    if (newPassword.length < 8) {
      return { success: false, error: 'Kata sandi baru minimal 8 karakter.' };
    }

    try {
      // 1. Ambil pengguna aktif saat ini
      const { data: { user } } = await client.auth.getUser();
      if (!user || !user.email) {
        return { success: false, error: 'Sesi login tidak ditemukan. Harap masuk kembali.' };
      }

      // 2. Validasi kata sandi saat ini via re-autentikasi signInWithPassword
      const { error: signInError } = await client.auth.signInWithPassword({
        email: user.email,
        password: currentPassword
      });

      if (signInError) {
        return {
          success: false,
          error: 'Kata sandi saat ini salah. Mohon periksa kembali kata sandi lama Anda.'
        };
      }

      // 3. Perbarui ke kata sandi baru
      const { error: updateError } = await client.auth.updateUser({
        password: newPassword
      });

      if (updateError) {
        return { success: false, error: updateError.message };
      }

      return {
        success: true,
        message: 'Kata sandi akun Anda berhasil diperbarui dengan aman!'
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal memperbarui kata sandi.' };
    }
  }

  /**
   * Kirim email reset password via Supabase Auth (resetPasswordForEmail).
   */
  export async function requestPasswordResetEmail(email: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Koneksi Supabase belum terkonfigurasi.' };
    }

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) {
      return { success: false, error: 'Alamat surel (email) wajib diisi.' };
    }

    try {
      const redirectUrl = typeof window !== 'undefined' ? `${window.location.origin}/auth` : undefined;
      const { error } = await client.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return {
        success: true,
        message: `Tautan pemulihan kata sandi telah dikirim ke ${cleanEmail}. Silakan periksa kotak masuk atau spam email Anda.`
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal mengirim email reset kata sandi.' };
    }
  }

  /**
   * Update kata sandi langsung (digunakan saat sesi pemulihan PASSWORD_RECOVERY dari email).
   */
  export async function updatePasswordDirectly(newPassword: string): Promise<{ success: boolean; message?: string; error?: string }> {
    const client = getSupabaseClient();
    if (!client) {
      return { success: false, error: 'Koneksi Supabase belum terkonfigurasi.' };
    }

    if (newPassword.length < 8) {
      return { success: false, error: 'Kata sandi baru minimal 8 karakter.' };
    }

    try {
      const { error } = await client.auth.updateUser({
        password: newPassword
      });

      if (error) {
        return { success: false, error: error.message };
      }

      return {
        success: true,
        message: 'Kata sandi baru berhasil ditetapkan! Anda kini dapat masuk menggunakan kata sandi baru.'
      };
    } catch (err: any) {
      return { success: false, error: err?.message || 'Gagal memperbarui kata sandi.' };
    }
  }

  /**
   * Fetch profile by User ID.
   */
  export async function fetchUserProfile(userId: string, fallbackEmail: string = ''): Promise<UserProfile> {
    const client = getSupabaseClient();
    if (!client) {
      return PRESET_DEMO_USERS.STAF_INPUT;
    }

    let metadataAvatar: string | undefined = undefined;
    let metadataFullName: string | undefined = undefined;
    try {
      const { data: { user } } = await client.auth.getUser();
      if (user && user.id === userId) {
        if (user.user_metadata?.avatar_url) metadataAvatar = user.user_metadata.avatar_url;
        if (user.user_metadata?.full_name) metadataFullName = user.user_metadata.full_name;
      }
    } catch {
      // Non-fatal
    }

    try {
      const { data, error } = await client
        .from('user_profiles')
        .select('*')
        .eq('id', userId)
        .maybeSingle();

      if (!error && data) {
        return {
          id: data.id,
          email: data.email || fallbackEmail,
          username: data.username,
          name: data.full_name || metadataFullName || data.username || 'Pengguna',
          role: (data.role as UserRole) || 'STAF_INPUT',
          isActive: true,
          avatarUrl: data.avatar_url || metadataAvatar,
          createdAt: data.created_at || new Date().toISOString()
        };
      }
    } catch (err) {
      console.warn('Could not fetch user profile:', err);
    }

    return {
      id: userId,
      email: fallbackEmail,
      name: metadataFullName || fallbackEmail.split('@')[0] || 'Pengguna',
      avatarUrl: metadataAvatar,
      role: 'STAF_INPUT',
      isActive: true,
      createdAt: new Date().toISOString()
    };
  }

  /**
   * Sign out current user.
   */
  export async function logoutUser(): Promise<void> {
    const client = getSupabaseClient();
    if (client) {
      try {
        await client.auth.signOut();
      } catch (e) {
        console.warn('Error signing out of Supabase:', e);
      }
    }
  }