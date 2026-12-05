import { X } from 'lucide-react';
import { useEffect } from 'react';

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'neutral' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export function Toast({ toast, onDismiss }: ToastProps) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, 3600);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) return null;

  const isError = toast.tone === 'error';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] lg:bottom-5 left-4 right-4 sm:left-auto sm:right-5 z-50 sm:max-w-sm flex items-center justify-between gap-3 px-4 py-3 rounded-lg border text-sm shadow-sm transition-opacity duration-150 ${
        isError
          ? 'bg-white border-[#B91C1C]/30 text-[#B91C1C]'
          : 'bg-[#1C1917] border-[#1C1917] text-[#FAF8F5]'
      }`}
    >
      <span className="leading-snug">{toast.text}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Cerrar aviso"
        className={`p-1 rounded transition-colors cursor-pointer shrink-0 ${
          isError
            ? 'text-[#B91C1C]/70 hover:text-[#B91C1C]'
            : 'text-[#FAF8F5]/70 hover:text-white'
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
