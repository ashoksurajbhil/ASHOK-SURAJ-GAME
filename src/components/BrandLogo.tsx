import React, { useState } from 'react';
import { Gamepad2 } from 'lucide-react';

interface BrandLogoProps {
  alt?: string;
  sizeClass?: string;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  alt = 'ASHOK SURAJ GAME',
  sizeClass = 'w-9 h-9',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        className={`${sizeClass} rounded-full border-2 border-white/80 shadow bg-white/20 backdrop-blur-sm flex items-center justify-center shrink-0`}
        aria-label={alt}
      >
        <Gamepad2 className="w-4 h-4 text-white" />
      </div>
    );
  }

  return (
    <img
      src="/profile.jpg"
      alt={alt}
      onError={() => setImgFailed(true)}
      className={`${sizeClass} rounded-full object-cover border-2 border-white/80 shadow shrink-0 bg-white/15`}
    />
  );
};
