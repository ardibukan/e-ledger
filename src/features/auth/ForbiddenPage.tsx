
import { useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';

export function ForbiddenPage() {
  const navigate = useNavigate();

  return (
    <div className="min-h-[70vh] flex items-center justify-center p-6">
      <div className="max-w-md text-center space-y-4">
        <h1 className="text-6xl font-bold text-rose-500">
          403
        </h1>

        <h2 className="text-lg font-bold text-slate-800 dark:text-white">
          Akses Ditolak
        </h2>

        <p className="text-sm text-slate-500">
          Akun Anda tidak memiliki hak akses untuk membuka
          halaman ini.
        </p>

        <Button
          variant="gradient"
          onClick={() => navigate('/beranda', { replace: true })}
          className="px-5 py-2.5 rounded-xl bg-indigo-600
          text-white text-sm font-semibold hover:bg-indigo-700 cursor-pointer transition-colors"
        >
          Kembali ke Beranda
        </Button>
      </div>
    </div>
  );
}
