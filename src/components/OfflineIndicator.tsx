import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-5 left-4 right-4 sm:right-auto z-40 max-w-md bg-[#1C1917] text-[#FAF8F5] border border-[#3A3530] rounded-xl px-4 py-2.5 shadow-lg flex items-center gap-2.5 text-xs"
    >
      <WifiOff className="w-4 h-4 text-[#D8C9B4] shrink-0" aria-hidden="true" />
      <span className="leading-snug">
        Sin conexión — Mostrando interfaz en caché. Los cambios se sincronizarán al reconectar.
      </span>
    </div>
  );
}
