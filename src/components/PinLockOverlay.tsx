import { Delete, LogOut } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { verifyPinCode } from '../utils/pinLock';
import { BrandMark } from './BrandMark';

interface PinLockOverlayProps {
  open: boolean;
  userId: string;
  displayName: string;
  onUnlock: () => void;
  onSignOut: () => void;
}

export function PinLockOverlay({
  open,
  userId,
  displayName,
  onUnlock,
  onSignOut,
}: PinLockOverlayProps) {
  const [digits, setDigits] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  const attemptVerify = useCallback(
    async (candidate: string) => {
      setChecking(true);
      try {
        const ok = await verifyPinCode(userId, candidate);
        if (ok) {
          setDigits('');
          setError(null);
          onUnlock();
        } else {
          setError('PIN incorrecto. Intenta nuevamente.');
          setDigits('');
        }
      } finally {
        setChecking(false);
      }
    },
    [userId, onUnlock],
  );

  const appendDigit = useCallback(
    (digit: string) => {
      if (checking) return;
      setError(null);
      setDigits((prev) => {
        if (prev.length >= 4) return prev;
        const next = `${prev}${digit}`;
        if (next.length === 4) {
          void attemptVerify(next);
        }
        return next;
      });
    },
    [checking, attemptVerify],
  );

  const removeLastDigit = useCallback(() => {
    if (checking) return;
    setError(null);
    setDigits((prev) => prev.slice(0, -1));
  }, [checking]);

  useEffect(() => {
    if (!open) {
      setDigits('');
      setError(null);
      return;
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendDigit(e.key);
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        removeLastDigit();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, appendDigit, removeLastDigit]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] bg-[#FAF8F5] flex items-center justify-center p-6"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pin-lock-title"
    >
      <div className="w-full max-w-sm surface-card rounded-2xl p-8 text-center space-y-6">
        <div className="space-y-2">
          <BrandMark size="xl" className="mx-auto shadow-sm" />
          <h1
            id="pin-lock-title"
            className="font-editorial text-2xl font-medium text-[#1C1917]"
          >
            Kaudal bloqueado
          </h1>
          <p className="text-xs text-[#6B645C]">
            Hola, {displayName}. Ingresa tu PIN de 4 dígitos para continuar.
          </p>
        </div>

        {/* 4-dot PIN indicator */}
        <div
          className="flex items-center justify-center gap-4 py-1"
          aria-label={`${digits.length} de 4 dígitos ingresados`}
        >
          {[0, 1, 2, 3].map((slot) => {
            const filled = slot < digits.length;
            return (
              <div
                key={slot}
                className={`h-3.5 w-3.5 rounded-full border transition-all ${
                  filled
                    ? 'bg-[#1B4D3E] border-[#1B4D3E] scale-110'
                    : 'bg-transparent border-[#D8D0C4]'
                }`}
              />
            );
          })}
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-[#B91C1C]">
            {error}
          </p>
        )}

        {/* Numeric Keypad */}
        <div className="grid grid-cols-3 gap-2.5 max-w-[240px] mx-auto">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((num) => (
            <button
              key={num}
              type="button"
              disabled={checking}
              onClick={() => appendDigit(num)}
              className="h-13 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] active:scale-95 border border-[#E5DFD5] text-lg font-semibold num-tabular text-[#1C1917] transition-all cursor-pointer"
            >
              {num}
            </button>
          ))}
          <div />
          <button
            type="button"
            disabled={checking}
            onClick={() => appendDigit('0')}
            className="h-13 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] active:scale-95 border border-[#E5DFD5] text-lg font-semibold num-tabular text-[#1C1917] transition-all cursor-pointer"
          >
            0
          </button>
          <button
            type="button"
            disabled={checking || digits.length === 0}
            onClick={removeLastDigit}
            aria-label="Borrar último dígito"
            className="h-13 rounded-xl bg-[#FAF8F5] hover:bg-[#F3EFE8] disabled:opacity-40 border border-[#E5DFD5] text-[#6B645C] hover:text-[#1C1917] flex items-center justify-center transition-colors cursor-pointer"
          >
            <Delete className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div className="pt-3 border-t border-[#E5DFD5]">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#6B645C] hover:text-[#1C1917] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>¿Olvidaste tu PIN? Cerrar sesión y volver a entrar</span>
          </button>
        </div>
      </div>
    </div>
  );
}
