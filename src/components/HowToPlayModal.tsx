import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, ShieldCheck } from 'lucide-react';
import { Language } from '../types/game';

interface HowToPlayModalProps {
  isOpen: boolean;
  language: Language;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({
  isOpen,
  language,
  onClose,
}) => {
  const isHi = language === 'hi';

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/60 backdrop-blur-[2px]"
          />
          <motion.div
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.92, opacity: 0 }}
            className="relative z-10 w-full max-w-sm bg-white rounded-2xl overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="bg-gradient-to-r from-[#F95959] to-[#E52B2B] px-5 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-sm">
                <ShieldCheck className="w-5 h-5 shrink-0" />
                <span>
                  {isHi
                    ? 'कैसे खेलें — WinGo आधिकारिक नियम'
                    : 'How to Play — Official WinGo Rules'}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Close rules"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Body */}
            <div className="p-4 max-h-[68vh] overflow-y-auto space-y-3 text-xs text-slate-600 leading-relaxed">
              {/* Timers & 5-Second Lock */}
              <div className="bg-red-50/70 border border-red-100 rounded-xl p-3 space-y-1">
                <div className="font-extrabold text-red-700">
                  {isHi
                    ? '1. राउंड टाइमर और 5-सेकंड लॉक नियम'
                    : '1. Round Timers & Strict 5-Second Lock'}
                </div>
                <p>
                  {isHi ? (
                    <>
                      WinGo के 4 अलग टाइमर हैं: <strong>30s, 1Min, 3Min, और 5Min</strong>।
                      हर राउंड खत्म होने से ठीक <strong>5 सेकंड पहले (00:05)</strong>{' '}
                      बेटिंग बोर्ड अपने आप लॉक हो जाता है और नया दांव नहीं लगाया जा सकता।
                    </>
                  ) : (
                    <>
                      WinGo runs 4 independent timers:{' '}
                      <strong>30s, 1Min, 3Min, and 5Min</strong>. When{' '}
                      <strong>5 seconds remain (00:05)</strong>, betting locks
                      automatically and no new orders can be placed until the next
                      period opens.
                    </>
                  )}
                </p>
              </div>

              {/* 2% Service Fee & Contract Amount */}
              <div className="bg-amber-50/70 border border-amber-200/70 rounded-xl p-3 space-y-1">
                <div className="font-extrabold text-amber-900">
                  {isHi
                    ? '2. 2% सर्विस फीस और कॉन्ट्रैक्ट राशि (Contract Amount)'
                    : '2. 2% Service Fee & Contract Amount'}
                </div>
                <p className="text-amber-950/80">
                  {isHi ? (
                    <>
                      हर दांव पर <strong>2% सर्विस फीस</strong> कटती है। उदाहरण: यदि आप{' '}
                      <strong>₹100</strong> का दांव लगाते हैं, तो <strong>₹2</strong>{' '}
                      सर्विस फीस कटती है और बचे हुए <strong>₹98 (98%) कॉन्ट्रैक्ट राशि</strong>{' '}
                      पर सभी जीत (Payouts) की गणना होती है।
                    </>
                  ) : (
                    <>
                      Every order has a standard <strong>2% service fee</strong>. For
                      example, on a <strong>₹100</strong> bet, <strong>₹2</strong> is
                      deducted as service fee and the remaining{' '}
                      <strong>₹98 (98%) Contract Amount</strong> is used to calculate
                      all winnings.
                    </>
                  )}
                </p>
              </div>

              {/* Exact Payout Table */}
              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 font-extrabold text-slate-800 border-b border-slate-200">
                  {isHi
                    ? '3. जीत के नियम (₹100 बेट → ₹98 कॉन्ट्रैक्ट पर)'
                    : '3. Exact Payout Rules (Example: ₹100 Bet → ₹98 Contract)'}
                </div>
                <div className="divide-y divide-slate-100 text-[11px]">
                  <div className="px-3 py-2.5 space-y-0.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-[#17B15E]">
                        {isHi ? 'Join Green (हरा)' : 'Join Green'}
                      </span>
                      <span className="font-mono-num text-slate-900">2x / 1.5x</span>
                    </div>
                    <div className="text-slate-500">
                      {isHi
                        ? 'यदि 1, 3, 7, 9 आए → ₹98 × 2 = ₹196 · यदि 5 आए (Green+Violet) → ₹98 × 1.5 = ₹147'
                        : 'Result 1, 3, 7, 9 → ₹98 × 2 = ₹196 · Result 5 (Green+Violet) → ₹98 × 1.5 = ₹147'}
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-0.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-[#EE3E3E]">
                        {isHi ? 'Join Red (लाल)' : 'Join Red'}
                      </span>
                      <span className="font-mono-num text-slate-900">2x / 1.5x</span>
                    </div>
                    <div className="text-slate-500">
                      {isHi
                        ? 'यदि 2, 4, 6, 8 आए → ₹98 × 2 = ₹196 · यदि 0 आए (Red+Violet) → ₹98 × 1.5 = ₹147'
                        : 'Result 2, 4, 6, 8 → ₹98 × 2 = ₹196 · Result 0 (Red+Violet) → ₹98 × 1.5 = ₹147'}
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-0.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-[#9333EA]">
                        {isHi ? 'Join Violet (बैंगनी)' : 'Join Violet'}
                      </span>
                      <span className="font-mono-num text-slate-900">4.5x</span>
                    </div>
                    <div className="text-slate-500">
                      {isHi
                        ? 'यदि 0 या 5 आए → ₹98 × 4.5 = ₹441'
                        : 'Result 0 or 5 → ₹98 × 4.5 = ₹441'}
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-0.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-slate-800">
                        {isHi ? 'Select Number (0–9 नंबर)' : 'Select Number (0–9)'}
                      </span>
                      <span className="font-mono-num text-slate-900">9x</span>
                    </div>
                    <div className="text-slate-500">
                      {isHi
                        ? 'सटीक नंबर मैच होने पर → ₹98 × 9 = ₹882'
                        : 'Exact number match → ₹98 × 9 = ₹882'}
                    </div>
                  </div>

                  <div className="px-3 py-2.5 space-y-0.5">
                    <div className="flex justify-between font-bold">
                      <span className="text-[#F59E0B]">
                        {isHi ? 'Big (5–9) / Small (0–4)' : 'Big (5–9) / Small (0–4)'}
                      </span>
                      <span className="font-mono-num text-slate-900">2x</span>
                    </div>
                    <div className="text-slate-500">
                      {isHi
                        ? 'Big या Small मैच होने पर → ₹98 × 2 = ₹196'
                        : 'Matching Big (5–9) or Small (0–4) → ₹98 × 2 = ₹196'}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Footer */}
            <div className="p-3.5 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white font-bold text-sm cursor-pointer active:scale-[0.98] transition"
              >
                {isHi ? 'समझ गया (Got it)' : 'Got it'}
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
