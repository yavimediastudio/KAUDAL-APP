import { useState } from 'react';

type BrandMarkSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

interface BrandMarkProps {
  size?: BrandMarkSize;
  className?: string;
}

const SIZE_CLASSES: Record<BrandMarkSize, { box: string; text: string }> = {
  xs: { box: 'w-5 h-5 rounded-md', text: 'text-[11px]' },
  sm: { box: 'w-6 h-6 rounded-md', text: 'text-xs' },
  md: { box: 'w-7 h-7 rounded-lg', text: 'text-sm' },
  lg: { box: 'w-11 h-11 rounded-xl', text: 'text-lg' },
  xl: { box: 'w-14 h-14 rounded-2xl', text: 'text-2xl' },
};

export function BrandMark({ size = 'md', className = '' }: BrandMarkProps) {
  const [failed, setFailed] = useState(false);
  const spec = SIZE_CLASSES[size];

  if (failed) {
    return (
      <span
        aria-hidden="true"
        className={`inline-flex items-center justify-center bg-[#1B4D3E] text-[#FAF8F5] font-editorial font-semibold select-none shrink-0 ring-1 ring-black/10 ${spec.box} ${spec.text} ${className}`}
      >
        K
      </span>
    );
  }

  return (
    <img
      src="/kaudal-logo.png"
      alt="Kaudal"
      draggable={false}
      onError={() => setFailed(true)}
      className={`object-cover shrink-0 select-none ring-1 ring-black/10 ${spec.box} ${className}`}
    />
  );
}
