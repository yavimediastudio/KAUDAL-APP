import { Check } from 'lucide-react';
import {
  ACCOUNT_BRANDS,
  PRODUCT_COLOR_SWATCHES,
  type AccountBrandKey,
} from '../types/finance';

/**
 * Computes perceived brightness (WCAG relative luminance approximation)
 * to ensure crisp icon & text contrast on any custom user-selected hex color.
 */
export function isLightHexColor(hex: string): boolean {
  const cleaned = hex.replace('#', '');
  if (cleaned.length !== 6) return false;
  const r = parseInt(cleaned.slice(0, 2), 16);
  const g = parseInt(cleaned.slice(2, 4), 16);
  const b = parseInt(cleaned.slice(4, 6), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64;
}

function getInitials(institution: string, fallback = 'CU'): string {
  const words = institution
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0);
  if (words.length === 0) return fallback;
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

interface BrandGlyphProps {
  brandKey: AccountBrandKey;
  institution: string;
  inkColor: string;
  bgColor: string;
}

function BrandGlyph({
  brandKey,
  institution,
  inkColor,
  bgColor,
}: BrandGlyphProps) {
  switch (brandKey) {
    case 'nu':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M6.5 22V12.5c0-2.1 1.4-3.5 3.4-3.5 1.9 0 3.3 1.4 3.3 3.5V22m-6.7-9.8V22"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M17.8 9.8v8.6c0 2.2 1.4 3.6 3.5 3.6s3.5-1.4 3.5-3.6V9.8"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'bancolombia':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M7 11.5c5-2.6 12.2-2.6 18 0"
            fill="none"
            stroke="#FDDA24"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path
            d="M7 16.5c5.2-2.2 12.4-2.2 18 0"
            fill="none"
            stroke="#0061A0"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
          <path
            d="M7 21.5c5.2-1.8 12.4-1.8 18 0"
            fill="none"
            stroke="#EF3340"
            strokeWidth="3.1"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'nequi':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect x="6.5" y="19.5" width="4.2" height="4.2" rx="1" fill={inkColor} />
          <path
            d="M13 22.5V9.5l9.5 13V9.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'binance':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M16 6.2l3.8 3.8-3.8 3.8-3.8-3.8L16 6.2z"
            fill={inkColor}
          />
          <path
            d="M16 18.2l3.8 3.8-3.8 3.8-3.8-3.8 3.8-3.8z"
            fill={inkColor}
          />
          <path
            d="M9.8 12.4l3.6 3.6-3.6 3.6-3.6-3.6 3.6-3.6z"
            fill={inkColor}
          />
          <path
            d="M22.2 12.4l3.6 3.6-3.6 3.6-3.6-3.6 3.6-3.6z"
            fill={inkColor}
          />
          <path
            d="M16 13.7l2.3 2.3-2.3 2.3-2.3-2.3 2.3-2.3z"
            fill={inkColor}
          />
        </svg>
      );

    case 'davivienda':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M6.5 15.2L16 7.8l9.5 7.4"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M9.5 14.5V23h13v-8.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.3"
            strokeLinejoin="round"
          />
          <rect x="14.2" y="17.2" width="3.6" height="5.8" rx="0.6" fill={inkColor} />
        </svg>
      );

    case 'daviplata':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M9.5 11.5L16 7l6.5 4.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text
            x="16"
            y="23"
            textAnchor="middle"
            fill={inkColor}
            fontSize="11.5"
            fontWeight="700"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="-0.5"
          >
            DP
          </text>
        </svg>
      );

    case 'lulo':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <circle
            cx="16"
            cy="16"
            r="9.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.2"
          />
          <path
            d="M13 10.5v10.5h6.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'rappipay':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M10.5 23V9.5h6.2c2.7 0 4.6 1.5 4.6 4.1 0 2.3-1.6 3.8-4 4l4.5 5.4"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M10.5 17.5h6"
            stroke={inkColor}
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'bogota':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M16 6.5l8.2 3.2v6.2c0 4.6-3.3 8.1-8.2 9.7-4.9-1.6-8.2-5.1-8.2-9.7V9.7L16 6.5z"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <text
            x="16"
            y="19.6"
            textAnchor="middle"
            fill={inkColor}
            fontSize="10.5"
            fontWeight="700"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            B
          </text>
        </svg>
      );

    case 'bbva':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <text
            x="16"
            y="19.5"
            textAnchor="middle"
            fill={inkColor}
            fontSize="8.8"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="0.2"
          >
            BBVA
          </text>
        </svg>
      );

    case 'colpatria':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <circle
            cx="16"
            cy="16"
            r="8.8"
            fill="none"
            stroke={inkColor}
            strokeWidth="2"
          />
          <path
            d="M19.5 12.2c-.8-.9-2-1.4-3.5-1.4-2.1 0-3.5 1-3.5 2.4 0 1.4 1.2 2 3.6 2.5 2.5.5 3.9 1.2 3.9 2.9 0 1.7-1.6 2.8-4 2.8-1.7 0-3.1-.6-4-1.6"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
        </svg>
      );

    case 'falabella':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect
            x="7"
            y="7"
            width="18"
            height="18"
            rx="3.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.1"
          />
          <path
            d="M13 21.5v-11h7m-7 5.3h5.4"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );

    case 'uala':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <path
            d="M10.5 9.5v8.2c0 3.1 2.3 5.3 5.5 5.3s5.5-2.2 5.5-5.3V9.5"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.8"
            strokeLinecap="round"
          />
          <circle cx="22.8" cy="21.5" r="2.2" fill="#EF4444" />
        </svg>
      );

    case 'bold':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <text
            x="16"
            y="20"
            textAnchor="middle"
            fill={inkColor}
            fontSize="10.2"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="-0.3"
          >
            bold
          </text>
        </svg>
      );

    case 'pibank':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <text
            x="16"
            y="20.5"
            textAnchor="middle"
            fill={inkColor}
            fontSize="12.5"
            fontWeight="800"
            fontFamily="system-ui, -apple-system, sans-serif"
          >
            Pi
          </text>
        </svg>
      );

    case 'efectivo':
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect
            x="6.5"
            y="10"
            width="19"
            height="12"
            rx="2.2"
            fill="none"
            stroke={inkColor}
            strokeWidth="2.1"
          />
          <circle
            cx="16"
            cy="16"
            r="2.8"
            fill="none"
            stroke={inkColor}
            strokeWidth="2"
          />
          <circle cx="10.2" cy="16" r="1" fill={inkColor} />
          <circle cx="21.8" cy="16" r="1" fill={inkColor} />
        </svg>
      );

    case 'custom':
    default: {
      const initials = getInitials(institution);
      return (
        <svg viewBox="0 0 32 32" className="w-full h-full" aria-hidden="true">
          <rect
            x="1"
            y="1"
            width="30"
            height="30"
            rx="6"
            fill={bgColor}
            fillOpacity="0"
          />
          <text
            x="16"
            y="20.2"
            textAnchor="middle"
            fill={inkColor}
            fontSize="11.5"
            fontWeight="700"
            fontFamily="system-ui, -apple-system, sans-serif"
            letterSpacing="0.4"
          >
            {initials}
          </text>
        </svg>
      );
    }
  }
}

interface EntityLogoBadgeProps {
  brandKey: AccountBrandKey;
  colorHex: string;
  institution: string;
  size?: 'sm' | 'md' | 'lg';
}

export function EntityLogoBadge({
  brandKey,
  colorHex,
  institution,
  size = 'md',
}: EntityLogoBadgeProps) {
  const lightBg = isLightHexColor(colorHex);
  const inkColor = lightBg ? '#1C1917' : '#FFFFFF';
  const sizeClass =
    size === 'sm'
      ? 'w-7 h-7 rounded-md p-0.5'
      : size === 'lg'
        ? 'w-10 h-10 rounded-lg p-1'
        : 'w-9 h-9 rounded-lg p-1';

  return (
    <span
      className={`${sizeClass} inline-flex items-center justify-center shrink-0 ring-1 ring-inset ring-black/10 select-none`}
      style={{ backgroundColor: colorHex }}
      aria-hidden="true"
    >
      <BrandGlyph
        brandKey={brandKey}
        institution={institution}
        inkColor={inkColor}
        bgColor={colorHex}
      />
    </span>
  );
}

interface AccountColorPickerProps {
  value: string;
  onChange: (nextHex: string) => void;
  compact?: boolean;
}

export function AccountColorPicker({
  value,
  onChange,
  compact = false,
}: AccountColorPickerProps) {
  const normalized = value.toUpperCase();

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {PRODUCT_COLOR_SWATCHES.map((swatch) => {
          const active = swatch.hex.toUpperCase() === normalized;
          const light = isLightHexColor(swatch.hex);
          return (
            <button
              key={swatch.hex}
              type="button"
              title={swatch.label}
              aria-label={`Color ${swatch.label}`}
              aria-pressed={active}
              onClick={() => onChange(swatch.hex.toUpperCase())}
              className={`${
                compact ? 'w-7 h-7' : 'w-8 h-8'
              } rounded-lg inline-flex items-center justify-center transition-transform cursor-pointer ring-1 ring-inset ring-black/10 ${
                active
                  ? 'ring-2 ring-offset-2 ring-[#1C1917] scale-105'
                  : 'hover:scale-105'
              }`}
              style={{ backgroundColor: swatch.hex }}
            >
              {active && (
                <Check
                  className={`w-3.5 h-3.5 ${
                    light ? 'text-[#1C1917]' : 'text-white'
                  }`}
                />
              )}
            </button>
          );
        })}

        {/* Custom Native Hex Color Picker */}
        <label
          title="Elegir cualquier color personalizado"
          className={`${
            compact ? 'h-7 px-2' : 'h-8 px-2.5'
          } inline-flex items-center gap-1.5 rounded-lg border border-[#E5DFD5] bg-white hover:bg-[#FAF8F5] text-xs font-medium text-[#1C1917] cursor-pointer transition-colors`}
        >
          <span
            className="w-3.5 h-3.5 rounded-sm ring-1 ring-inset ring-black/15 shrink-0"
            style={{ backgroundColor: normalized }}
            aria-hidden="true"
          />
          <span className="whitespace-nowrap">Otro</span>
          <input
            type="color"
            aria-label="Color personalizado"
            value={normalized}
            onChange={(e) => onChange(e.target.value.toUpperCase())}
            className="sr-only"
          />
        </label>
      </div>
    </div>
  );
}

interface AccountBrandGridProps {
  selectedBrand: AccountBrandKey;
  institution: string;
  onSelectBrand: (brandKey: AccountBrandKey) => void;
  compact?: boolean;
}

export function AccountBrandGrid({
  selectedBrand,
  institution,
  onSelectBrand,
  compact = false,
}: AccountBrandGridProps) {
  return (
    <div
      className={`grid ${
        compact ? 'grid-cols-4 gap-1.5' : 'grid-cols-3 sm:grid-cols-4 gap-2'
      }`}
    >
      {ACCOUNT_BRANDS.map((brand) => {
        const active = selectedBrand === brand.key;
        return (
          <button
            key={brand.key}
            type="button"
            onClick={() => onSelectBrand(brand.key)}
            aria-pressed={active}
            className={`px-2 py-2 rounded-lg border text-left flex items-center gap-2 transition-colors cursor-pointer min-w-0 ${
              active
                ? 'border-[#1B4D3E] bg-[#1B4D3E]/[0.06]'
                : 'border-[#E5DFD5] bg-white hover:bg-[#FAF8F5]'
            }`}
          >
            <EntityLogoBadge
              brandKey={brand.key}
              colorHex={brand.defaultColorHex}
              institution={
                brand.key === 'custom'
                  ? institution || 'MI'
                  : brand.defaultInstitution
              }
              size="sm"
            />
            <span
              className={`text-xs truncate ${
                active ? 'font-semibold text-[#1B4D3E]' : 'font-medium text-[#1C1917]'
              }`}
            >
              {brand.shortLabel}
            </span>
          </button>
        );
      })}
    </div>
  );
}
