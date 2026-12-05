import React from 'react';
import { Clock } from 'lucide-react';
import { GameModeId } from '../types/game';
import { GAME_MODES } from '../utils/gameLogic';

interface GameModeTabsProps {
  activeMode: GameModeId;
  onSelectMode: (mode: GameModeId) => void;
}

export const GameModeTabs: React.FC<GameModeTabsProps> = ({
  activeMode,
  onSelectMode,
}) => {
  return (
    <div className="px-3.5 mt-3">
      <div className="bg-white rounded-2xl p-1.5 shadow-[0_4px_16px_rgba(0,0,0,0.04)] border border-slate-100 grid grid-cols-4 gap-1.5">
        {GAME_MODES.map((mode) => {
          const isActive = mode.id === activeMode;
          return (
            <button
              key={mode.id}
              type="button"
              onClick={() => onSelectMode(mode.id)}
              className={`relative flex flex-col items-center justify-center py-2.5 px-1 rounded-xl transition-all duration-200 cursor-pointer ${
                isActive
                  ? 'bg-gradient-to-b from-[#FF5E5E] to-[#DE2626] text-white shadow-[0_6px_14px_rgba(222,38,38,0.34)]'
                  : 'bg-transparent text-slate-500 hover:bg-slate-50 hover:text-slate-800'
              }`}
            >
              <div
                className={`w-8 h-8 rounded-full flex items-center justify-center mb-1 transition-colors ${
                  isActive
                    ? 'bg-white/20 text-white ring-1 ring-white/30'
                    : 'bg-slate-100 text-slate-400'
                }`}
              >
                <Clock className="w-4 h-4" strokeWidth={2.3} />
              </div>
              <span className="text-[11px] font-bold leading-tight whitespace-nowrap">
                WinGo
              </span>
              <span
                className={`text-[11px] font-semibold leading-tight mt-0.5 whitespace-nowrap ${
                  isActive ? 'text-white/95' : 'text-slate-400'
                }`}
              >
                {mode.shortLabel}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};
