import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  getSavedSupabaseConfig,
  saveSupabaseConfig,
  testSupabaseConnection,
  purgeSupabaseCache,
  ConnectionTestResult
} from '../core/supabase/client';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface SupabaseConfigContextType {
  url: string;
  anonKey: string;
  status: ConnectionStatus;
  statusMessage: string;
  lastTestResult: ConnectionTestResult | null;
  isConfigModalOpen: boolean;
  openConfigModal: () => void;
  closeConfigModal: () => void;
  saveAndConnect: (url: string, anonKey: string) => Promise<boolean>;
  disconnect: () => void;
  testConnection: (url: string, anonKey: string) => Promise<ConnectionTestResult>;
  purgeAndRefresh: () => Promise<void>;
}

const SupabaseConfigContext = createContext<SupabaseConfigContextType | undefined>(undefined);

export function SupabaseConfigProvider({ children }: { children: React.ReactNode }) {
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState(
    'Menggunakan Penyimpanan Lokal Transaksional (ACID Mirror). Hubungkan ke Supabase kapan saja.'
  );
  const [lastTestResult, setLastTestResult] = useState<ConnectionTestResult | null>(null);
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  useEffect(() => {
    const saved = getSavedSupabaseConfig();
    if (saved.url && saved.anonKey) {
      setUrl(saved.url);
      setAnonKey(saved.anonKey);
      setStatus('connecting');
      testSupabaseConnection(saved.url, saved.anonKey, { checkRpc: false }).then((res) => {
        setLastTestResult(res);
        if (res.success) {
          setStatus('connected');
          setStatusMessage(res.message);
        } else {
          setStatus('error');
          setStatusMessage(res.message);
        }
      });
    } else {
      setStatus('disconnected');
      setStatusMessage('Penyimpanan lokal aktif (Siap dihubungkan ke Supabase).');
    }
  }, []);

  const saveAndConnect = async (newUrl: string, newKey: string): Promise<boolean> => {
    setStatus('connecting');
    setStatusMessage('Menguji koneksi ke Supabase...');
    const res = await testSupabaseConnection(newUrl, newKey, { checkRpc: false });
    setLastTestResult(res);

    if (res.success) {
      saveSupabaseConfig(newUrl, newKey);
      setUrl(newUrl.trim());
      setAnonKey(newKey.trim());
      setStatus('connected');
      setStatusMessage(res.message);
      return true;
    } else {
      setStatus('error');
      setStatusMessage(res.message);
      return false;
    }
  };

  const disconnect = () => {
    saveSupabaseConfig('', '');
    setUrl('');
    setAnonKey('');
    setLastTestResult(null);
    setStatus('disconnected');
    setStatusMessage('Koneksi Supabase diputus. Menggunakan penyimpanan lokal.');
  };

  const testConnection = async (targetUrl: string, targetKey: string): Promise<ConnectionTestResult> => {
    const res = await testSupabaseConnection(targetUrl, targetKey, { checkRpc: true });
    setLastTestResult(res);
    return res;
  };

  const purgeAndRefresh = async () => {
    setStatus('connecting');
    setStatusMessage('Membersihkan cache lokal dan menyinkronkan dengan environment...');
    purgeSupabaseCache();
    const fresh = getSavedSupabaseConfig();
    setUrl(fresh.url);
    setAnonKey(fresh.anonKey);
    if (fresh.url && fresh.anonKey) {
      const res = await testSupabaseConnection(fresh.url, fresh.anonKey, { checkRpc: false });
      setLastTestResult(res);
      setStatus(res.success ? 'connected' : 'error');
      setStatusMessage(res.message);
    } else {
      setLastTestResult(null);
      setStatus('disconnected');
      setStatusMessage('Cache lokal dibersihkan. Menggunakan penyimpanan lokal.');
    }
  };

  return (
    <SupabaseConfigContext.Provider
      value={{
        url,
        anonKey,
        status,
        statusMessage,
        lastTestResult,
        isConfigModalOpen,
        openConfigModal: () => setIsConfigModalOpen(true),
        closeConfigModal: () => setIsConfigModalOpen(false),
        saveAndConnect,
        disconnect,
        testConnection,
        purgeAndRefresh
      }}
    >
      {children}
    </SupabaseConfigContext.Provider>
  );
}

export function useSupabaseConfig() {
  const context = useContext(SupabaseConfigContext);
  if (!context) {
    throw new Error('useSupabaseConfig must be used within a SupabaseConfigProvider');
  }
  return context;
}