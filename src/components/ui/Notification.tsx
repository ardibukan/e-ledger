import { toast } from 'sonner';
import { AlertBanner } from './AlertBanner';

export class ShowNotification {
  static success(message: string, title?: string) {
    toast.custom((t) => (
      <div className="w-full max-w-sm animate-in fade-in slide-in-from-bottom-3 duration-200">
        <AlertBanner
          type="success"
          title={title || 'Berhasil'}
          message={message}
          onClose={() => toast.dismiss(t)}
        />
      </div>
    ));
  }

  static error(message: string, title?: string) {
    toast.custom((t) => (
      <div className="w-full max-w-sm animate-in fade-in slide-in-from-bottom-3 duration-200">
        <AlertBanner
          type="error"
          title={title || 'Gagal'}
          message={message}
          onClose={() => toast.dismiss(t)}
        />
      </div>
    ));
  }
}