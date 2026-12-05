import { X } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import {
  ACCOUNT_BRAND_MAP,
  ACCOUNT_KIND_MAP,
  type AccountBrandKey,
  type FinancialAccount,
} from '../types/finance';
import {
  AccountBrandGrid,
  AccountColorPicker,
  EntityLogoBadge,
} from './EntityLogoBadge';

interface AccountAppearanceModalProps {
  account: FinancialAccount | null;
  onClose: () => void;
  onSaveAppearance: (
    account: FinancialAccount,
    brandKey: AccountBrandKey,
    colorHex: string,
  ) => Promise<void>;
}

export function AccountAppearanceModal({
  account,
  onClose,
  onSaveAppearance,
}: AccountAppearanceModalProps) {
  const [brandKey, setBrandKey] = useState<AccountBrandKey>('custom');
  const [colorHex, setColorHex] = useState('#1B4D3E');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!account) return;
    setBrandKey(account.brandKey);
    setColorHex(account.colorHex);
    setSaving(false);
    setError(null);
  }, [account]);

  useEffect(() => {
    if (!account) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [account, saving, onClose]);

  if (!account) return null;

  const handleSelectBrand = (nextBrand: AccountBrandKey) => {
    setBrandKey(nextBrand);
    setColorHex(ACCOUNT_BRAND_MAP[nextBrand].defaultColorHex);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSaving(true);
    try {
      await onSaveAppearance(account, brandKey, colorHex);
      onClose();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'No pudimos guardar la personalización.';
      setError(
        msg.startsWith('{')
          ? 'No pudimos guardar el color y logo en la nube. Intenta de nuevo.'
          : msg,
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="appearance-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#1C1917]/35"
    >
      <div
        className="fixed inset-0"
        onClick={() => {
          if (!saving) onClose();
        }}
        aria-hidden="true"
      />

      <div className="relative z-10 bg-white border border-[#E5DFD5] rounded-xl max-w-lg w-full max-h-[90vh] flex flex-col shadow-sm">
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <EntityLogoBadge
              brandKey={brandKey}
              colorHex={colorHex}
              institution={account.institution}
              size="lg"
            />
            <div className="min-w-0">
              <p className="text-xs text-[#6B645C] truncate">
                {account.institution} · {ACCOUNT_KIND_MAP[account.kind].label}
              </p>
              <h2
                id="appearance-modal-title"
                className="font-editorial text-xl font-medium text-[#1C1917] mt-0.5 truncate"
              >
                Personalizar · {account.name}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Cerrar"
            className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-[#6B645C] hover:text-[#1C1917] hover:bg-[#FAF8F5] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form
          onSubmit={handleSubmit}
          className="flex-1 overflow-y-auto px-6 py-5 space-y-5"
        >
          <div>
            <p className="text-xs font-medium text-[#6B645C] mb-2">
              Logo de la entidad
            </p>
            <AccountBrandGrid
              selectedBrand={brandKey}
              institution={account.institution}
              onSelectBrand={handleSelectBrand}
              compact
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-xs font-medium text-[#6B645C]">
                Color personalizado
              </p>
              <span className="num-tabular text-[11px] font-medium text-[#8C847A]">
                {colorHex.toUpperCase()}
              </span>
            </div>
            <AccountColorPicker value={colorHex} onChange={setColorHex} />
          </div>

          {error && (
            <p role="alert" className="text-sm text-[#B91C1C]">
              {error}
            </p>
          )}

          <div className="pt-3 border-t border-[#E5DFD5] flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="px-4 py-2 text-sm font-medium text-[#6B645C] hover:text-[#1C1917] hover:bg-[#F3EFE8] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1B4D3E] hover:bg-[#143D31] disabled:opacity-50 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
            >
              {saving ? 'Guardando...' : 'Guardar apariencia'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
