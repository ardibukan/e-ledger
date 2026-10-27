import { getSupabaseClient } from '../core/supabase/client';
import { UserProfile, UserRole } from '../types';

export interface AuthResponse {
  success: boolean;
  user?: UserProfile;
  error?: string;
  message?: string;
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
      return {
        success: false,
        error: authError?.message?.includes('Invalid login credentials')
          ? 'Kata sandi atau identitas login salah.'
          : authError?.message || 'Gagal masuk akun.'
      };
    }

    // 3. Fetch user profile from user_profiles
    const userProfile = await fetchUserProfile(authData.user.id, authData.user.email || resolution.email);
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
  const cleanUsername = username.trim().toLowerCase();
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
    // 1. Check if username already exists in user_profiles
    const { data: existingUser } = await client
      .from('user_profiles')
      .select('id')
      .ilike('username', cleanUsername)
      .maybeSingle();

    if (existingUser) {
      return { success: false, error: `Username "${cleanUsername}" sudah digunakan. Silakan pilih username lain.` };
    }

    // 2. Call Supabase Auth signUp
    const { data: authData, error: authErr } = await client.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          username: cleanUsername,
          full_name: cleanName,
          role
        }
      }
    });

    if (authErr) {
      return { success: false, error: authErr.message };
    }

    if (!authData.user) {
      return { success: false, error: 'Gagal membuat user di Supabase Auth.' };
    }

    // 3. Insert or update user_profiles explicitly in case trigger is delayed
    try {
      await client.from('user_profiles').upsert({
        id: authData.user.id,
        username: cleanUsername,
        full_name: cleanName,
        email: cleanEmail,
        role
      });
    } catch {
      // Trigger handles it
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
 * Fetch profile by User ID.
 */
export async function fetchUserProfile(userId: string, fallbackEmail: string = ''): Promise<UserProfile> {
  const client = getSupabaseClient();
  if (!client) {
    return PRESET_DEMO_USERS.STAF_INPUT;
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
        name: data.full_name || data.username || 'Pengguna',
        role: (data.role as UserRole) || 'STAF_INPUT',
        isActive: true,
        createdAt: data.created_at || new Date().toISOString()
      };
    }
  } catch (err) {
    console.warn('Could not fetch user profile:', err);
  }

  return {
    id: userId,
    email: fallbackEmail,
    name: fallbackEmail.split('@')[0] || 'Pengguna',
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