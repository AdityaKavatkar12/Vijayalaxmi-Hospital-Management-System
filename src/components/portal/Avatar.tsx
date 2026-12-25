import React, { useState } from 'react';

interface AvatarProps {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_MAP = {
  xs: 'h-7 w-7 text-[10px]',
  sm: 'h-8 w-8 text-[11px]',
  md: 'h-10 w-10 text-xs',
  lg: 'h-12 w-12 text-sm',
  xl: 'h-16 w-16 text-lg',
};

const PALETTE = [
  'bg-[#0F1E36] text-white',
  'bg-[#1D63B8] text-white',
  'bg-[#0D9488] text-white',
  'bg-[#1E4E79] text-white',
  'bg-[#115E59] text-white',
  'bg-[#334155] text-white',
];

function getInitials(name: string): string {
  const parts = (name || 'U')
    .replace(/^Dr\.\s+/i, '')
    .replace(/^Nurse\s+/i, '')
    .trim()
    .split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return parts[0].slice(0, 2).toUpperCase();
}

function getColorIndex(name: string): number {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) % 997;
  }
  return hash % PALETTE.length;
}

export const Avatar: React.FC<AvatarProps> = ({ name, src, size = 'md', className = '' }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const sizeCls = SIZE_MAP[size];

  if (src && !imgFailed) {
    return (
      <img
        src={src}
        alt={name}
        onError={() => setImgFailed(true)}
        className={`${sizeCls} rounded-full object-cover object-top shrink-0 border border-slate-200 bg-slate-100 ${className}`}
      />
    );
  }

  return (
    <div
      aria-label={name}
      className={`${sizeCls} ${PALETTE[getColorIndex(name)]} rounded-full shrink-0 flex items-center justify-center font-semibold tracking-tight select-none ${className}`}
    >
      {getInitials(name)}
    </div>
  );
};
