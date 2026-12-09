import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import QRCode from 'qrcode';
import { Copy, Download, Globe, QrCode, Share2, X } from 'lucide-react';
import { SiteConfig } from '../types/game';
import { sanitizeSafeQrImageUrl, sanitizeWebsiteUrl } from '../utils/security';

export const DEFAULT_WEBSITE_URL = 'https://ashok-suraj-game.vercel.app';

export function resolveOfficialWebsiteUrl(websiteUrl?: string): string {
  const cleaned = sanitizeWebsiteUrl(websiteUrl);
  if (cleaned) return cleaned;
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin;
  }
  return DEFAULT_WEBSITE_URL;
}

/**
 * Resolves the official Website QR image source:
 * - Uses Admin-configured `websiteQrUrl` when valid & loadable
 * - Automatically generates a crisp client-side QR PNG data URL for `websiteUrl` otherwise
 */
export function useWebsiteQrCode(
  websiteUrl?: string,
  websiteQrUrl?: string
): {
  resolvedUrl: string;
  qrImageSrc: string;
  autoQrDataUrl: string;
  isCustomQr: boolean;
  handleCustomImageError: () => void;
} {
  const resolvedUrl = useMemo(
    () => resolveOfficialWebsiteUrl(websiteUrl),
    [websiteUrl]
  );
  const safeCustomQr = useMemo(
    () => sanitizeSafeQrImageUrl(websiteQrUrl),
    [websiteQrUrl]
  );
  const [customFailed, setCustomFailed] = useState(false);
  const [autoQrDataUrl, setAutoQrDataUrl] = useState('');

  useEffect(() => {
    setCustomFailed(false);
  }, [safeCustomQr]);

  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(resolvedUrl, {
      width: 280,
      margin: 2,
      color: { dark: '#111827', light: '#FFFFFF' },
      errorCorrectionLevel: 'M',
    })
      .then((url) => {
        if (!cancelled) setAutoQrDataUrl(url);
      })
      .catch(() => {
        if (!cancelled) setAutoQrDataUrl('');
      });
    return () => {
      cancelled = true;
    };
  }, [resolvedUrl]);

  const isCustomQr = Boolean(safeCustomQr && !customFailed);
  const qrImageSrc = isCustomQr ? safeCustomQr : autoQrDataUrl;

  return {
    resolvedUrl,
    qrImageSrc,
    autoQrDataUrl,
    isCustomQr,
    handleCustomImageError: () => setCustomFailed(true),
  };
}

export function triggerQrDownload(
  qrImageSrc: string,
  autoQrDataUrl: string,
  siteName: string
): boolean {
  const downloadable = qrImageSrc.startsWith('data:image/')
    ? qrImageSrc
    : autoQrDataUrl.startsWith('data:image/')
    ? autoQrDataUrl
    : '';
  if (!downloadable) return false;

  const slug =
    siteName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'ashok-suraj-game';
  const ext = downloadable.startsWith('data:image/jpeg') ? 'jpg' : 'png';
  const link = document.createElement('a');
  link.href = downloadable;
  link.download = `${slug}-website-qr.${ext}`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  return true;
}

interface WebsiteQrModalProps {
  isOpen: boolean;
  siteConfig: SiteConfig;
  onClose: () => void;
  onCopy: (text: string, label: string) => void;
}

export const WebsiteQrModal: React.FC<WebsiteQrModalProps> = ({
  isOpen,
  siteConfig,
  onClose,
  onCopy,
}) => {
  const brandName = siteConfig.siteName?.trim() || 'ASHOK SURAJ GAME';
  const {
    resolvedUrl,
    qrImageSrc,
    autoQrDataUrl,
    isCustomQr,
    handleCustomImageError,
  } = useWebsiteQrCode(siteConfig.websiteUrl, siteConfig.websiteQrUrl);

  const handleDownload = () => {
    const ok = triggerQrDownload(qrImageSrc, autoQrDataUrl, brandName);
    if (!ok) {
      onCopy(resolvedUrl, 'Website link');
    }
  };

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: brandName,
          text: `Join ${brandName} using our official website link:`,
          url: resolvedUrl,
        });
        return;
      } catch {
        // User canceled share sheet or unsupported payload; fall back to copy if needed
        return;
      }
    }
    onCopy(resolvedUrl, 'Website link');
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={onClose}
        >
          <motion.div
            initial={{ y: 36, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 36, opacity: 0 }}
            transition={{ type: 'spring', damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-[#F5F6FA] rounded-t-3xl sm:rounded-3xl shadow-2xl overflow-hidden"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#DF2626] via-[#EC3A35] to-[#F95959] px-4 py-3.5 text-white flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                  <QrCode className="w-5 h-5 text-white" />
                </div>
                <div className="min-w-0">
                  <h2 className="text-sm font-extrabold tracking-tight truncate">
                    Official Website QR Code
                  </h2>
                  <div className="text-[11px] text-white/85 truncate">
                    Scan to open {brandName}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Website QR Modal"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center transition cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-5 flex flex-col items-center text-center space-y-4">
              <div className="bg-white p-3.5 rounded-2xl border border-slate-200 shadow-sm">
                {qrImageSrc ? (
                  <img
                    src={qrImageSrc}
                    alt={`${brandName} Website QR Code`}
                    onError={isCustomQr ? handleCustomImageError : undefined}
                    className="w-52 h-52 object-contain rounded-lg"
                  />
                ) : (
                  <div className="w-52 h-52 rounded-lg bg-slate-100 flex items-center justify-center text-xs font-semibold text-slate-400">
                    Generating QR...
                  </div>
                )}
              </div>

              <div className="w-full bg-white rounded-xl px-3.5 py-2.5 border border-slate-200/80 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Globe className="w-4 h-4 text-[#E52B2B] shrink-0" />
                  <span className="font-mono-num text-xs font-bold text-slate-800 truncate">
                    {resolvedUrl}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onCopy(resolvedUrl, 'Website link')}
                  className="shrink-0 px-2.5 py-1 rounded-lg bg-red-50 hover:bg-red-100 text-[#E52B2B] text-[11px] font-extrabold inline-flex items-center gap-1 transition cursor-pointer active:scale-95"
                >
                  <Copy className="w-3 h-3" />
                  <span>Copy</span>
                </button>
              </div>

              <div className="w-full grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleDownload}
                  className="h-10 rounded-xl bg-white border border-slate-200 hover:bg-slate-50 active:scale-[0.98] text-slate-800 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#E52B2B]" />
                  <span>Download QR</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShare()}
                  className="h-10 rounded-xl bg-gradient-to-r from-[#F95959] to-[#E52B2B] hover:brightness-105 active:scale-[0.98] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-sm transition cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share Link</span>
                </button>
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
