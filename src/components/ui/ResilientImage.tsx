import React, { useState } from 'react';
import { Utensils } from 'lucide-react';

interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
  icon?: React.ReactNode;
}

export function ResilientImage({
  src,
  alt,
  className = '',
  fallbackLabel,
  icon,
}: ResilientImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#EDF2F1] to-[#E2E8F0] text-[#475569] ${className}`}
        role="img"
        aria-label={alt}
      >
        <div className="mb-1 opacity-70">{icon ?? <Utensils className="h-5 w-5" />}</div>
        {fallbackLabel && (
          <span className="px-2 text-center text-xs font-medium text-[#334155]">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
