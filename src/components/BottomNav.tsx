import React from 'react';
import { Home, Gift, Diamond, Wallet, User } from 'lucide-react';
import { Language, NavTab } from '../types/game';
import { t } from '../utils/i18n';

interface BottomNavProps {
  activeTab: NavTab;
  language: Language;
  onSelectTab: (tab: NavTab) => void;
}

export const BottomNav: React.FC<BottomNavProps> = ({
  activeTab,
  language,
  onSelectTab,
}) => {
  const items: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }>; center?: boolean }[] = [
    { id: 'home', label: t(language, 'home'), icon: Home },
    { id: 'activity', label: t(language, 'activity'), icon: Gift },
    { id: 'promotion', label: t(language, 'promotion'), icon: Diamond, center: true },
    { id: 'wallet', label: t(language, 'wallet'), icon: Wallet },
    { id: 'account', label: t(language, 'account'), icon: User },
  ];

  return (
    <nav
      aria-label="Primary navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-md z-40 bg-white/95 backdrop-blur-md border-t border-slate-200/80 shadow-[0_-4px_20px_rgba(0,0,0,0.06)]"
    >
      <div className="grid grid-cols-5 items-end h-[62px] px-1 pb-1.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;

          if (item.center) {
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                className="flex flex-col items-center justify-end -mt-5 cursor-pointer group"
              >
                <div
                  className={`w-12 h-12 rounded-full flex items-center justify-center shadow-[0_6px_14px_rgba(230,46,45,0.38)] border-4 border-white transition-transform active:scale-95 ${
                    active
                      ? 'bg-gradient-to-b from-[#FF5E5E] to-[#D92626] text-white scale-105'
                      : 'bg-gradient-to-b from-[#F95959] to-[#E52B2B] text-white'
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span
                  className={`text-[10px] font-bold mt-0.5 leading-none whitespace-nowrap ${
                    active ? 'text-[#E52B2B]' : 'text-slate-500'
                  }`}
                >
                  {item.label}
                </span>
              </button>
            );
          }

          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors cursor-pointer ${
                active ? 'text-[#E52B2B]' : 'text-slate-400 hover:text-slate-600'
              }`}
            >
              <Icon className="w-[21px] h-[21px]" />
              <span className="text-[10px] font-bold leading-none whitespace-nowrap">
                {item.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
