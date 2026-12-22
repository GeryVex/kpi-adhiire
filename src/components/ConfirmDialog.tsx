import { useId, useState, type ReactNode } from 'react';
import { AlertTriangle } from 'lucide-react';
import { Modal } from './Modal';

interface ConfirmDialogProps {
  title: string;
  message: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'danger' | 'default';
  /**
   * Bila diisi, pengguna harus mengetik persis string ini untuk mengaktifkan
   * tombol konfirmasi — pengaman untuk aksi yang tidak bisa dibatalkan.
   */
  requireTypedConfirmation?: string;
  onConfirm: () => void;
  onClose: () => void;
}

/**
 * Dialog konfirmasi in-app pengganti window.confirm — bergaya konsisten dengan
 * app, aksesibel (focus-trap + Escape dari Modal), dan bisa meminta ketikan
 * konfirmasi untuk aksi destruktif.
 */
export function ConfirmDialog({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Batal',
  tone = 'default',
  requireTypedConfirmation,
  onConfirm,
  onClose,
}: ConfirmDialogProps) {
  const titleId = useId();
  const [typed, setTyped] = useState('');
  const isDanger = tone === 'danger';
  const confirmDisabled =
    requireTypedConfirmation !== undefined && typed.trim() !== requireTypedConfirmation;

  const confirmClasses = isDanger
    ? 'bg-rose-600 hover:bg-rose-700'
    : 'bg-blue-700 hover:bg-blue-800';

  return (
    <Modal titleId={titleId} onClose={onClose} panelClassName="max-w-md">
      <div className="p-6 space-y-4">
        <div className="flex items-start gap-3">
          {isDanger && (
            <div className="shrink-0 mt-0.5 flex h-9 w-9 items-center justify-center rounded-full bg-rose-50">
              <AlertTriangle className="h-5 w-5 text-rose-600" aria-hidden="true" />
            </div>
          )}
          <div className="space-y-1">
            <h2 id={titleId} className="text-base font-semibold text-slate-900">
              {title}
            </h2>
            <div className="text-sm leading-relaxed text-slate-600">{message}</div>
          </div>
        </div>

        {requireTypedConfirmation !== undefined && (
          <div>
            <label htmlFor={`${titleId}-typed`} className="block text-sm text-slate-600 mb-1">
              Ketik{' '}
              <span className="font-mono font-semibold text-slate-900">
                {requireTypedConfirmation}
              </span>{' '}
              untuk melanjutkan
            </label>
            <input
              id={`${titleId}-typed`}
              type="text"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20"
              autoComplete="off"
            />
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 min-h-11 sm:min-h-0 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              if (confirmDisabled) return;
              onConfirm();
            }}
            disabled={confirmDisabled}
            className={`px-4 py-2 min-h-11 sm:min-h-0 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${confirmClasses}`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </Modal>
  );
}
