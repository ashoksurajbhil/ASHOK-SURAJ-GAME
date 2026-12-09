import React, { useEffect, useRef, useState } from 'react';
import { Crown } from 'lucide-react';

interface PostLoginGifSplashProps {
  gifUrl?: string;
  onFinish: () => void;
  durationMs?: number;
}

export const PostLoginGifSplash: React.FC<PostLoginGifSplashProps> = ({
  gifUrl,
  onFinish,
  durationMs = 2200,
}) => {
  const resolvedGifUrl =
    gifUrl && gifUrl.trim() ? gifUrl.trim() : '/royal-hero.gif';
  const [imgSrc, setImgSrc] = useState<string>(resolvedGifUrl);
  const [imgError, setImgError] = useState<boolean>(false);
  const hasCompletedRef = useRef<boolean>(false);
  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const completeOnce = () => {
    if (hasCompletedRef.current) return;
    hasCompletedRef.current = true;
    onFinishRef.current();
  };

  useEffect(() => {
    const timer = window.setTimeout(() => {
      completeOnce();
    }, durationMs);

    return () => {
      window.clearTimeout(timer);
    };
  }, [durationMs]);

  const handleImgError = () => {
    if (imgSrc !== '/royal-hero.gif') {
      setImgSrc('/royal-hero.gif');
      return;
    }
    setImgError(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#2b0202] flex items-center justify-center overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to ASHOK SURAJ GAME"
    >
      <button
        type="button"
        onClick={completeOnce}
        aria-label="Skip intro"
        className="fixed top-4 right-4 z-30 min-h-[36px] px-4 rounded-full bg-black/55 hover:bg-black/75 backdrop-blur-md border border-amber-300/45 text-amber-100 text-xs font-bold tracking-wide active:scale-95 transition cursor-pointer shadow-lg"
      >
        Skip
      </button>

      {!imgError ? (
        <img
          src={imgSrc}
          alt="ASHOK SURAJ GAME"
          referrerPolicy="no-referrer"
          decoding="sync"
          loading="eager"
          onError={handleImgError}
          className="w-full h-full max-w-[440px] mx-auto object-contain select-none"
        />
      ) : (
        <div className="w-full max-w-[440px] mx-auto px-6 text-center flex flex-col items-center justify-center">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#FFF3B0] via-[#FBBF24] to-[#B45309] p-[2px] shadow-[0_8px_28px_rgba(251,191,36,0.45)] mb-4">
            <div className="w-full h-full rounded-[14px] bg-gradient-to-b from-[#5E0912] to-[#2B0307] flex items-center justify-center">
              <Crown className="w-8 h-8 text-amber-300" />
            </div>
          </div>
          <h1 className="text-2xl font-black tracking-tight bg-gradient-to-b from-[#FFF7C2] via-[#FFD15C] to-[#D98A1A] bg-clip-text text-transparent">
            ASHOK SURAJ GAME
          </h1>
          <p className="mt-2 text-xs font-bold text-amber-100/95 tracking-wide">
            Withdraw fast, safe and stable
          </p>
        </div>
      )}
    </div>
  );
};
