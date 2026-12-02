'use client';

import { useState } from 'react';
import Image from 'next/image';
import { getInitials } from '@/lib/avatar';

export function UserAvatar({
  name,
  avatarUrl,
  size = 36,
  className = 'h-9 w-9 rounded-lg border border-tint-maroon-border bg-tint-maroon text-xs font-bold text-primary',
}: {
  name: string;
  avatarUrl?: string | null;
  size?: number;
  className?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const showImage = Boolean(avatarUrl && failedUrl !== avatarUrl);

  return (
    <div
      className={`relative flex shrink-0 items-center justify-center overflow-hidden font-display ${className}`}
    >
      {showImage ? (
        <Image
          src={avatarUrl as string}
          alt={name ? `${name} profile photo` : 'Profile photo'}
          width={size}
          height={size}
          unoptimized
          onError={() => setFailedUrl(avatarUrl ?? null)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span>{getInitials(name)}</span>
      )}
    </div>
  );
}
