import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Gift, CalendarCheck, Users, Sparkles } from 'lucide-react';
import { PromoBannerItem, PromoBannerTarget, SiteConfig } from '../types/game';
import {
  DEFAULT_PROMO_BANNERS,
  sanitizePromoBanners,
} from '../services/firestoreSync';
import { sanitizeSafeQrImageUrl } from '../utils/security';

interface HomePromoSliderProps {
  siteConfig: SiteConfig;
  onSelectTarget: (target: PromoBannerTarget) => void;
}

const ROYAL_SLIDE_GRADIENTS = [
  'from-[#8F0E18] via-[#D9252B] to-[#F59E0B]',
  'from-[#1E1B4B] via-[#7C2D12] to-[#D97706]',
  'from-[#064E3B] via-[#0F766E] to-[#17B15E]',
  'from-[#3B0764] via-[#7E22CE] to-[#EC4899]',
];

function getBannerBadgeIcon(target: PromoBannerTarget) {
  switch (target) {
    case 'first_deposit':
    case 'deposit':
      return <Gift className="w-4 h-4 text-amber-200" />;
    case 'promotion':
      return <Users className="w-4 h-4 text-amber-200" />;
    default:
      return <CalendarCheck className="w-4 h-4 text-amber-200" />;
  }
}

function getBannerActionLabel(target: PromoBannerTarget): string {
  switch (target) {
    case 'first_deposit':
      return 'Claim Bonus';
    case 'deposit':
      return 'Deposit Now';
    case 'promotion':
      return 'Invite Now';
    default:
      return 'View Offer';
  }
}

export const HomePromoSlider: React.FC<HomePromoSliderProps> = ({
  siteConfig,
  onSelectTarget,
}) => {
  const banners: PromoBannerItem[] = useMemo(() => {
    const cleaned = sanitizePromoBanners(siteConfig.promoBanners);
    return cleaned.length > 0 ? cleaned : DEFAULT_PROMO_BANNERS;
  }, [siteConfig.promoBanners]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (activeIndex >= banners.length) {
      setActiveIndex(0);
    }
  }, [activeIndex, banners.length]);

  useEffect(() => {
    if (banners.length <= 1 || paused) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % banners.length);
    }, 3500);
    return () => window.clearInterval(timer);
  }, [banners.length, paused]);

  if (banners.length === 0) return null;

  const currentBanner = banners[activeIndex] ?? banners[0];
  const safeImageUrl = sanitizeSafeQrImageUrl(currentBanner.imageUrl);
  const showCustomImage = Boolean(safeImageUrl) && !failedImages[currentBanner.id];
  const gradient =
    ROYAL_SLIDE_GRADIENTS[activeIndex % ROYAL_SLIDE_GRADIENTS.length];

  const handlePrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev - 1 + banners.length) % banners.length);
  };

  const handleNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    setActiveIndex((prev) => (prev + 1) % banners.length);
  };

  return (
    <section
      className="px-3.5 mt-3"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
      aria-label="Promotional Offers Slider"
    >
      <div className="relative rounded-2xl overflow-hidden shadow-[0_6px_20px_rgba(24,26,32,0.12)] border border-amber-300/40">
        <button
          type="button"
          onClick={() => onSelectTarget(currentBanner.targetTab)}
          className={`w-full text-left relative block h-[126px] bg-gradient-to-r ${gradient} transition-all duration-300 cursor-pointer group`}
        >
          {/* Optional Custom Image / GIF Background */}
          {showCustomImage && (
            <>
              <img
                src={safeImageUrl}
                alt={currentBanner.title}
                referrerPolicy="no-referrer"
                onError={() =>
                  setFailedImages((prev) => ({ ...prev, [currentBanner.id]: true }))
                }
                className="absolute inset-0 w-full h-full object-cover object-center"
              />
              <div
                className="absolute inset-0 bg-gradient-to-r from-black/80 via-black/55 to-black/25"
                aria-hidden="true"
              />
            </>
          )}

          {/* Subtle Decorative Royal Glow */}
          {!showCustomImage && (
            <>
              <div
                className="pointer-events-none absolute -top-10 -right-8 w-36 h-36 rounded-full bg-amber-300/20 blur-xl"
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-12 left-1/3 w-32 h-32 rounded-full bg-white/10 blur-xl"
                aria-hidden="true"
              />
            </>
          )}

          {/* Slide Content */}
          <div className="relative z-10 h-full px-4 py-3.5 flex flex-col justify-between text-white">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0 flex-1 pr-6">
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/30 border border-amber-300/40 text-amber-200 text-[9.5px] font-extrabold uppercase tracking-wider">
                  <Sparkles className="w-2.5 h-2.5 text-amber-300" />
                  <span>Live Promotion</span>
                </div>
                <h3 className="mt-1.5 text-sm sm:text-[15px] font-black tracking-tight leading-snug line-clamp-1 drop-shadow-sm">
                  {currentBanner.title}
                </h3>
                <p className="mt-0.5 text-[11px] text-white/90 font-medium line-clamp-1">
                  {currentBanner.subtitle}
                </p>
              </div>

              <div className="w-10 h-10 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0 shadow-inner">
                {getBannerBadgeIcon(currentBanner.targetTab)}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-400 text-slate-950 text-[10.5px] font-black shadow-xs group-hover:brightness-105 transition">
                <span>{getBannerActionLabel(currentBanner.targetTab)}</span>
                <ChevronRight className="w-3 h-3" />
              </span>

              <span className="text-[10px] font-bold text-white/80 font-mono-num">
                {activeIndex + 1} / {banners.length}
              </span>
            </div>
          </div>
        </button>

        {/* Prev / Next Arrows */}
        {banners.length > 1 && (
          <>
            <button
              type="button"
              onClick={handlePrev}
              aria-label="Previous banner"
              className="absolute left-1.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-black/35 hover:bg-black/55 text-white flex items-center justify-center transition cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleNext}
              aria-label="Next banner"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 z-20 w-6 h-6 rounded-full bg-black/35 hover:bg-black/55 text-white flex items-center justify-center transition cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </>
        )}
      </div>

      {/* Pagination Dots */}
      {banners.length > 1 && (
        <div className="mt-2 flex items-center justify-center gap-1.5">
          {banners.map((b, idx) => (
            <button
              key={b.id}
              type="button"
              onClick={() => setActiveIndex(idx)}
              aria-label={`View banner ${idx + 1}: ${b.title}`}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === activeIndex
                  ? 'w-5 bg-[#E52B2B]'
                  : 'w-1.5 bg-slate-300 hover:bg-slate-400'
              }`}
            />
          ))}
        </div>
      )}
    </section>
  );
};
