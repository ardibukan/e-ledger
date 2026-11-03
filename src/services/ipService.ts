/**
 * Layanan Pendeteksi dan Pencatatan Alamat IP Pengguna Nyata (Real Client IP)
 * E-Ledger Rekapta - Notaris & PPAT
 *
 * Mengambil IP publik nyata pengguna secara akurat dengan multi-provider fallback,
 * caching sesi instan, dan integrasi otomatis ke Audit Trail & Profil Pengguna.
 */

interface IpDetails {
  ip: string;
  city?: string;
  region?: string;
  country?: string;
  org?: string;
  timezone?: string;
}

const STORAGE_IP_KEY = 'rekapta_client_ip';
const STORAGE_IP_DETAILS_KEY = 'rekapta_client_ip_details';

// In-memory memory cache untuk performa instan tanpa delay async di komponen
let memoryIp: string = (() => {
  if (typeof window !== 'undefined') {
    try {
      const cached = sessionStorage.getItem(STORAGE_IP_KEY) || localStorage.getItem(STORAGE_IP_KEY);
      if (cached && cached !== '127.0.0.1' && cached !== '127.0.0.1 (WIB)') {
        return cached;
      }
    } catch {
      // ignore
    }
  }
  return '';
})();

let memoryIpDetails: IpDetails | null = (() => {
  if (typeof window !== 'undefined') {
    try {
      const raw = sessionStorage.getItem(STORAGE_IP_DETAILS_KEY) || localStorage.getItem(STORAGE_IP_DETAILS_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
  }
  return null;
})();

// let isFetching = false;
let fetchPromise: Promise<string> | null = null;

/**
 * Mengambil IP yang tersimpan di memori secara sinkron (Zero-latency)
 * Ideal digunakan pada logging sinkron seperti saveAuditLog
 */
export function getCachedClientIp(): string {
  if (memoryIp && memoryIp !== '127.0.0.1' && memoryIp !== '127.0.0.1 (WIB)') {
    return memoryIp;
  }

  // Jika belum ada di memori, coba ambil dari storage
  if (typeof window !== 'undefined') {
    try {
      const stored = sessionStorage.getItem(STORAGE_IP_KEY) || localStorage.getItem(STORAGE_IP_KEY);
      if (stored && stored !== '127.0.0.1' && stored !== '127.0.0.1 (WIB)') {
        memoryIp = stored;
        return stored;
      }
    } catch {
      // ignore
    }
  }

  // Picu fetch asinkron di latar belakang jika belum ada
  getClientIp().catch(() => { });

  return memoryIp || '127.0.0.1';
}

/**
 * Mendapatkan detail geolokasi IP pengguna yang tersimpan di memori
 */
export function getCachedIpDetails(): IpDetails | null {
  return memoryIpDetails;
}

/**
 * Fetch IP Address publik asli pengguna dari penyedia tepercaya secara asinkron
 * Mendukung failover ke provider sekunder jika provider primer terhalang firewall
 */
export async function getClientIp(): Promise<string> {
  // Jika sudah ada dan bukan loopback, kembalikan langsung
  if (memoryIp && memoryIp !== '127.0.0.1' && memoryIp !== '127.0.0.1 (WIB)') {
    return memoryIp;
  }

  if (fetchPromise) {
    return fetchPromise;
  }

  fetchPromise = (async () => {
    // isFetching = true;
    let detectedIp = '';
    let detectedDetails: IpDetails | null = null;

    // 1. Coba Provider Primer: ipify (Sangat cepat dan andal secara global)
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 3500);

      const res = await fetch('https://api.ipify.org?format=json', {
        signal: controller.signal
      });
      clearTimeout(timeoutId);

      if (res.ok) {
        const data = await res.json();
        if (data && typeof data.ip === 'string' && data.ip.trim()) {
          detectedIp = data.ip.trim();
        }
      }
    } catch (err) {
      // Provider 1 gagal, lanjut ke provider 2
    }

    // 2. Jika provider 1 gagal atau butuh detail geolokasi, coba ipapi.co
    if (!detectedIp) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch('https://ipapi.co/json/', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.ip === 'string' && data.ip.trim()) {
            detectedIp = data.ip.trim();
            detectedDetails = {
              ip: data.ip,
              city: data.city,
              region: data.region,
              country: data.country_name,
              org: data.org,
              timezone: data.timezone
            };
          }
        }
      } catch (err) {
        // Provider 2 gagal, lanjut ke provider 3
      }
    }

    // 3. Fallback Provider 3: api64.ipify.org (Dual-stack IPv4/IPv6)
    if (!detectedIp) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3500);

        const res = await fetch('https://api64.ipify.org?format=json', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const data = await res.json();
          if (data && typeof data.ip === 'string') {
            detectedIp = data.ip.trim();
          }
        }
      } catch (err) {
        // ignore
      }
    }

    // 4. Fallback Provider 4: icanhazip.com (Plain text)
    if (!detectedIp) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 3000);

        const res = await fetch('https://ipv4.icanhazip.com/', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const text = await res.text();
          if (text && text.trim()) {
            detectedIp = text.trim();
          }
        }
      } catch (err) {
        // ignore
      }
    }

    // Provider Tambahan: Cloudflare trace (sangat cepat dan bebas blokir CORS)
    if (!detectedIp) {
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);

        const res = await fetch('https://www.cloudflare.com/cdn-cgi/trace', {
          signal: controller.signal
        });
        clearTimeout(timeoutId);

        if (res.ok) {
          const text = await res.text();
          const ipLine = text.split('\n').find(line => line.startsWith('ip='));
          if (ipLine) {
            detectedIp = ipLine.split('=')[1].trim();
          }
        }
      } catch {
        // ignore
      }
    }

    // Tetapkan hasil atau fallback loopback jika jaringan sepenuhnya offline
    const finalIp = detectedIp || '127.0.0.1 (Lokal)';
    memoryIp = finalIp;

    if (detectedDetails) {
      memoryIpDetails = detectedDetails;
    } else if (detectedIp) {
      memoryIpDetails = { ip: detectedIp };
    }

    // Simpan ke storage untuk akses cepat antar navigasi tab
    if (typeof window !== 'undefined') {
      try {
        sessionStorage.setItem(STORAGE_IP_KEY, finalIp);
        localStorage.setItem(STORAGE_IP_KEY, finalIp);
        if (memoryIpDetails) {
          sessionStorage.setItem(STORAGE_IP_DETAILS_KEY, JSON.stringify(memoryIpDetails));
          localStorage.setItem(STORAGE_IP_DETAILS_KEY, JSON.stringify(memoryIpDetails));
        }
      } catch {
        // ignore
      }
    }

    // isFetching = false;
    fetchPromise = null;
    return finalIp;
  })();

  return fetchPromise;
}

/**
 * Inisialisasi awal saat aplikasi mulai berjalan
 */
export function initClientIp(): void {
  getClientIp().catch(() => { });
}
