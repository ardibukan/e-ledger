import React, { createContext, useContext, useEffect, useState } from 'react';
import { getSavedSupabaseConfig, saveSupabaseConfig, testSupabaseConnection, getSupabaseClient } from '../core/supabase/client';

export type ConnectionStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

interface SupabaseConfigContextType {
  url: string;
  anonKey: string;
  status: ConnectionStatus;
  statusMessage: string;
  isConfigModalOpen: boolean;
  openConfigModal: () => void;
  closeConfigModal: () => void;
  saveAndConnect: (url: string, anonKey: string) => Promise<boolean>;
  disconnect: () => void;
  testConnection: (url: string, anonKey: string) => Promise<{ success: boolean; message: string }>;
}

const SupabaseConfigContext = createContext<SupabaseConfigContextType | undefined>(undefined);

export function SupabaseConfigProvider({ children }: { children: React.ReactNode }) {
  const [url, setUrl] = useState('');
  const [anonKey, setAnonKey] = useState('');
  const [status, setStatus] = useState<ConnectionStatus>('disconnected');
  const [statusMessage, setStatusMessage] = useState('Menggunakan Penyimpanan Lokal Transaksional (ACID Mirror). Hubungkan ke Supabase kapan saja.');
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  useEffect(() => {
    const saved = getSavedSupabaseConfig();
    if (saved.url && saved.anonKey) {
      setUrl(saved.url);
      setAnonKey(saved.anonKey);
      // Auto test
      setStatus('connecting');
      testSupabaseConnection(saved.url, saved.anonKey).then(res => {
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
    const res = await testSupabaseConnection(newUrl, newKey);
    if (res.success) {
      saveSupabaseConfig(newUrl, newKey);
      setUrl(newUrl);
      setAnonKey(newKey);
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
    setStatus('disconnected');
    setStatusMessage('Koneksi Supabase diputus. Menggunakan penyimpanan lokal.');
  };

  const testConnection = (targetUrl: string, targetKey: string) => {
    return testSupabaseConnection(targetUrl, targetKey);
  };

  return (
    <SupabaseConfigContext.Provider
      value={{
        url,
        anonKey,
        status,
        statusMessage,
        isConfigModalOpen,
        openConfigModal: () => setIsConfigModalOpen(true),
        closeConfigModal: () => setIsConfigModalOpen(false),
        saveAndConnect,
        disconnect,
        testConnection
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
