import React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { X, ShieldCheck } from 'lucide-react';

interface HowToPlayModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ isOpen, onClose }) => {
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
            <div className="bg-gradient-to-r from-[#F95959] to-[#E52B2B] px-5 py-3.5 text-white flex items-center justify-between">
              <div className="flex items-center gap-2 font-extrabold text-base">
                <ShieldCheck className="w-5 h-5" />
                <span>How to Play & Pre-Sale Rules</span>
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

            <div className="p-4 max-h-[65vh] overflow-y-auto space-y-3 text-xs text-slate-600 leading-relaxed">
              <p>
                Each WinGo round runs for <strong>30s, 1Min, 3Min, or 5Min</strong>.
                Betting locks automatically during the final <strong>5 seconds</strong>{' '}
                before the draw opens.
              </p>
              <p>
                A standard <strong>2% platform service fee</strong> is deducted from each
                order (e.g., on a ₹100 order, ₹2 is service fee and ₹98 is the active
                contract amount).
              </p>

              <div className="rounded-xl border border-slate-200 overflow-hidden">
                <div className="bg-slate-50 px-3 py-2 font-bold text-slate-800 border-b border-slate-200">
                  Payout Multipliers (on Contract Amount)
                </div>
                <div className="divide-y divide-slate-100">
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-bold text-[#17B15E]">Join Green (1,3,7,9)</span>
                    <span className="font-mono-num font-bold text-slate-800">2x (5 = 1.5x)</span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-bold text-[#EE3E3E]">Join Red (2,4,6,8)</span>
                    <span className="font-mono-num font-bold text-slate-800">2x (0 = 1.5x)</span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-bold text-[#9333EA]">Join Violet (0 or 5)</span>
                    <span className="font-mono-num font-bold text-slate-800">4.5x</span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-bold text-slate-800">Select Number (0–9)</span>
                    <span className="font-mono-num font-bold text-slate-800">9x</span>
                  </div>
                  <div className="px-3 py-2 flex justify-between">
                    <span className="font-bold text-[#F59E0B]">Big (5–9) / Small (0–4)</span>
                    <span className="font-mono-num font-bold text-slate-800">2x</span>
                  </div>
                </div>
              </div>

              <p className="text-[11px] text-slate-400">
                Note: This application uses virtual demo currency stored locally in your
                browser for entertainment and simulation.
              </p>
            </div>

            <div className="p-3.5 border-t border-slate-100">
              <button
                type="button"
                onClick={onClose}
                className="w-full h-10 rounded-full bg-gradient-to-r from-[#F95959] to-[#E52B2B] text-white font-bold text-sm cursor-pointer active:scale-[0.98] transition"
              >
                Got it
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
