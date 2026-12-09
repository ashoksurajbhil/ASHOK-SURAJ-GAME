import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Crown } from 'lucide-react';
import { SiteConfig } from '../types/game';
import { DEFAULT_HERO_GIF_URL } from '../services/firestoreSync';
import { sanitizeSafeQrImageUrl } from '../utils/security';
import { BrandLogo } from './BrandLogo';

interface PostLoginGifSplashProps {
  isOpen: boolean;
  siteConfig: SiteConfig;
  durationMs?: number;
  onFinish: () => void;
}

export const PostLoginGifSplash: React.FC<PostLoginGifSplashProps> = ({
  isOpen,
  siteConfig,
  durationMs = 2500,
  onFinish,
}) => {
  const resolvedGifUrl =
    sanitizeSafeQrImageUrl(siteConfig.heroBannerGifUrl) || DEFAULT_HERO_GIF_URL;
  const [imgSrc, setImgSrc] = useState(resolvedGifUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const finishedRef = useRef(false);

  useEffect(() => {
    setImgSrc(resolvedGifUrl);
    setImgFailed(false);
  }, [resolvedGifUrl]);

  useEffect(() => {
    if (!isOpen) {
      finishedRef.current = false;
      return;
    }
    finishedRef.current = false;
    const timer = window.setTimeout(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      onFinish();
    }, durationMs);
    return () => window.clearTimeout(timer);
  }, [isOpen, durationMs, onFinish]);

  const handleSkip = () => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    onFinish();
  };

  const handleImageError = () => {
    if (imgSrc !== DEFAULT_HERO_GIF_URL) {
      setImgSrc(DEFAULT_HERO_GIF_URL);
      return;
    }
    setImgFailed(true);
  };

  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          key="post-login-gif-splash"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="fixed inset-0 z-50 bg-[#160305] flex justify-center"
          role="dialog"
          aria-modal="true"
          aria-label={`Welcome to ${brandName}`}
        >
          <div className="relative w-full max-w-md h-full overflow-hidden bg-gradient-to-b from-[#45060C] via-[#260306] to-[#120203] flex flex-col items-center justify-between shadow-2xl">
            {/* Subtle Skip Button in Top-Right Corner */}
            <button
              type="button"
              onClick={handleSkip}
              aria-label="Skip intro"
              className="absolute top-4 right-4 z-30 h-8 px-3 rounded-full bg-black/50 hover:bg-black/70 backdrop-blur-md border border-amber-300/35 text-amber-100 text-[11px] font-bold tracking-wide active:scale-95 transition cursor-pointer"
            >
              Skip
            </button>

            {/* Full-Screen Royal Girl & Tiger Animated GIF */}
            {!imgFailed ? (
              <img
                src={imgSrc}
                alt={brandName}
                referrerPolicy="no-referrer"
                onError={handleImageError}
                className="absolute inset-0 w-full h-full object-cover object-center select-none"
              />
            ) : (
              <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center">
                <div className="p-1.5 rounded-full bg-gradient-to-br from-amber-300 via-amber-500 to-red-600 shadow-[0_0_30px_rgba(251,191,36,0.5)]">
                  <BrandLogo alt={brandName} sizeClass="w-16 h-16" />
                </div>
                <div className="mt-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-400/15 border border-amber-300/40 text-amber-200 text-[11px] font-extrabold uppercase tracking-wider">
                  <Crown className="w-3.5 h-3.5 text-amber-300" />
                  <span>Royal Edition</span>
                </div>
                <h1 className="mt-3 text-2xl font-black tracking-tight bg-gradient-to-b from-[#FFF3B0] via-[#FFD15C] to-[#D98A1A] bg-clip-text text-transparent">
                  {brandName}
                </h1>
                <p className="mt-1.5 text-xs font-bold text-white/95">
                  Withdraw fast, safe and stable
                </p>
              </div>
            )}

            {/* Bottom Scrim + Brand Title, Tagline & 2.5s Progress Bar */}
            <div
              className="pointer-events-none absolute inset-x-0 bottom-0 h-44 bg-gradient-to-t from-black/90 via-black/55 to-transparent"
              aria-hidden="true"
            />

            <div className="relative z-20 mt-auto w-full px-6 pb-8 space-y-2.5 text-center">
              <div>
                <div className="text-base font-black tracking-tight bg-gradient-to-b from-[#FFF3B0] via-[#FFD15C] to-[#D98A1A] bg-clip-text text-transparent drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]">
                  {brandName}
                </div>
                <div className="text-xs font-bold text-white/95 drop-shadow-sm">
                  Withdraw fast, safe and stable
                </div>
              </div>

              <div className="h-1.5 w-full rounded-full bg-white/20 overflow-hidden">
                <motion.div
                  initial={{ width: '6%' }}
                  animate={{ width: '100%' }}
                  transition={{ duration: durationMs / 1000, ease: 'linear' }}
                  className="h-full rounded-full bg-gradient-to-r from-amber-300 via-yellow-400 to-amber-500"
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
