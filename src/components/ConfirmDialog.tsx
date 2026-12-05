import { useEffect } from 'react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  tone?: 'danger' | 'primary';
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  tone = 'danger',
  busy = false,
  onCancel,
  onConfirm,
}: ConfirmDialogProps) {
  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onCancel();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, busy, onCancel]);

  if (!open) return null;

  const confirmButtonClass =
    tone === 'primary'
      ? 'bg-[#1B4D3E] hover:bg-[#143D31]'
      : 'bg-[#B91C1C] hover:bg-[#991B1B]';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
    >
      <div className="bg-white border border-[#E5DFD5] rounded-xl max-w-md w-full p-6 shadow-sm">
        <h2
          id="confirm-dialog-title"
          className="font-editorial text-xl font-medium text-[#1C1917] mb-2"
        >
          {title}
        </h2>
        <p className="text-sm text-[#6B645C] leading-relaxed mb-6">
          {description}
        </p>
        <div className="flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`px-4 py-2 text-sm font-medium text-white ${confirmButtonClass} disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap`}
          >
            {busy
              ? tone === 'primary'
                ? 'Guardando...'
                : 'Eliminando...'
              : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
