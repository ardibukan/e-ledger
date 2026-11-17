import React, { useState } from 'react';
import { DatabaseBackup } from 'lucide-react';
import { BackupRecoverySection } from './BackupRecoverySection';
import { AlertBanner } from '../../components/ui/AlertBanner';

export const BackupRecoveryPage: React.FC = () => {
  const [feedback, setFeedback] = useState<string | null>(null);

  const handleRestoreSuccess = async () => {
    // Beri tahu halaman bahwa pemulihan telah berhasil.
    // Refresh data halaman terkait dapat dilakukan saat halaman dibuka kembali.
    setFeedback('Pemulihan sistem berhasil. Data telah diperbarui dari backup.');
  };

  return (
    <div className="space-y-6 max-w-6xl">
      <div>
        <h2 className="text-2xl font-medium text-slate-900 dark:text-slate-100 flex items-center gap-2">
          <span>Pencadangan dan Pemulihan Data</span>
          <DatabaseBackup className="w-5 h-5 text-sky-600" />
        </h2>

        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
          Pengelolaan pencadangan, pengamanan arsip database, dan pemulihan
          sistem ketika terjadi kegagalan atau kehilangan data.
        </p>
      </div>

      {feedback && (
        <AlertBanner type="success" message={feedback} />
      )}

      <BackupRecoverySection
        onRestoreSuccess={handleRestoreSuccess}
      />
    </div>
  );
};