/**
 * Utilitas Kriptografi dan Validasi Integritas untuk Backup & Recovery Rekapta
 * Menggunakan Web Crypto API bawaan browser (SHA-256 dan AES-GCM)
 */

export interface EncryptedPayload {
  version: string;
  isEncrypted: boolean;
  algorithm?: string;
  iv?: string; // Base64
  salt?: string; // Base64
  ciphertext?: string; // Base64
  checksum: string; // SHA-256 hex string
  payloadJson?: string; // Plain JSON if not encrypted
}

/**
 * Menghitung checksum SHA-256 dari string data
 */
export async function calculateSha256Checksum(data: string): Promise<string> {
  const encoder = new TextEncoder();
  const buffer = encoder.encode(data);
  const hashBuffer = await crypto.subtle.digest('SHA-256', buffer);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Mengonversi ArrayBuffer ke Base64 string
 */
function bufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

/**
 * Mengonversi Base64 string ke ArrayBuffer
 */
function base64ToBuffer(base64: string): ArrayBuffer {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

/**
 * Menurunkan encryption key dari passphrase menggunakan PBKDF2
 */
async function deriveKeyFromPassphrase(
  passphrase: string,
  salt: Uint8Array
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const passwordKey = await crypto.subtle.importKey(
    'raw',
    encoder.encode(passphrase),
    { name: 'PBKDF2' },
    false,
    ['deriveKey']
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: salt as BufferSource,
      iterations: 100000,
      hash: 'SHA-256'
    },
    passwordKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Mengenkripsi payload JSON dengan AES-GCM jika password diberikan
 */
export async function packageBackupData(
  plainJson: string,
  passphrase?: string
): Promise<EncryptedPayload> {
  const checksum = await calculateSha256Checksum(plainJson);

  if (!passphrase || !passphrase.trim()) {
    // Tanpa enkripsi sandi tambahan (hanya checksum integritas SHA-256)
    return {
      version: '2.4.0',
      isEncrypted: false,
      checksum,
      payloadJson: plainJson
    };
  }

  // Enkripsi dengan AES-GCM
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKeyFromPassphrase(passphrase, salt);

  const encoder = new TextEncoder();
  const encryptedBuffer = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv
    },
    key,
    encoder.encode(plainJson)
  );

  return {
    version: '2.4.0',
    isEncrypted: true,
    algorithm: 'AES-GCM-256-PBKDF2',
    iv: bufferToBase64(iv.buffer),
    salt: bufferToBase64(salt.buffer),
    ciphertext: bufferToBase64(encryptedBuffer),
    checksum
  };
}

/**
 * Membuka dan memverifikasi paket backup
 */
export async function unpackBackupData(
  packageData: EncryptedPayload,
  passphrase?: string
): Promise<{ success: boolean; plainJson?: string; error?: string }> {
  try {
    let rawJson: string;

    if (!packageData.isEncrypted) {
      if (!packageData.payloadJson) {
        return { success: false, error: 'Berkas cadangan tidak memuat payload data.' };
      }
      rawJson = packageData.payloadJson;
    } else {
      if (!passphrase) {
        return {
          success: false,
          error: 'Berkas cadangan ini diproteksi dengan kata sandi enkripsi. Harap masukkan kata sandi.'
        };
      }
      if (!packageData.iv || !packageData.salt || !packageData.ciphertext) {
        return {
          success: false,
          error: 'Format berkas terenkripsi tidak lengkap atau rusak.'
        };
      }

      const saltBuffer = base64ToBuffer(packageData.salt);
      const ivBuffer = base64ToBuffer(packageData.iv);
      const ciphertextBuffer = base64ToBuffer(packageData.ciphertext);

      const key = await deriveKeyFromPassphrase(
        passphrase,
        new Uint8Array(saltBuffer)
      );

      try {
        const decryptedBuffer = await crypto.subtle.decrypt(
          {
            name: 'AES-GCM',
            iv: new Uint8Array(ivBuffer)
          },
          key,
          ciphertextBuffer
        );
        const decoder = new TextDecoder();
        rawJson = decoder.decode(decryptedBuffer);
      } catch (err) {
        return {
          success: false,
          error: 'Kata sandi salah atau berkas cadangan rusak (gagal mendekripsi).'
        };
      }
    }

    // Validasi checksum integritas SHA-256
    const calculatedChecksum = await calculateSha256Checksum(rawJson);
    if (calculatedChecksum !== packageData.checksum) {
      return {
        success: false,
        error: `Integritas berkas cacat! Checksum tidak cocok (Ekspektasi: ${packageData.checksum.slice(0, 10)}..., Aktual: ${calculatedChecksum.slice(0, 10)}...). Berkas mungkin telah dimanipulasi.`
      };
    }

    return { success: true, plainJson: rawJson };
  } catch (err: any) {
    return {
      success: false,
      error: `Gagal membaca berkas cadangan: ${err.message || 'Eror tidak dikenal'}`
    };
  }
}
