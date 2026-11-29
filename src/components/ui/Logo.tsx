import React from 'react';
import { EAbsensiEmblem } from './EAbsensiLogo';

interface LogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showSubtitle?: boolean;
  variant?: 'light' | 'dark';
  className?: string;
}

export const Logo: React.FC<LogoProps> = ({
  size = 'md',
  showSubtitle = true,
  variant = 'light',
  className = '',
}) => {
  const isDarkText = variant === 'dark';

  const sizeConfig = {
    sm: {
      emblemSize: 28,
      title: 'text-sm',
      tag: 'text-[9px]',
      subtitle: 'text-[9px]',
    },
    md: {
      emblemSize: 34,
      title: 'text-base',
      tag: 'text-[10px]',
      subtitle: 'text-[10px]',
    },
    lg: {
      emblemSize: 44,
      title: 'text-xl',
      tag: 'text-xs',
      subtitle: 'text-xs',
    },
    xl: {
      emblemSize: 56,
      title: 'text-2xl',
      tag: 'text-sm',
      subtitle: 'text-xs',
    },
  }[size];

  return (
    <div className={`flex items-center gap-2.5 select-none ${className}`}>
      {/* Official e-Absensi emblem: Shield person + palm leaves + gold wing */}
      <div className="flex-shrink-0">
        <EAbsensiEmblem size={sizeConfig.emblemSize} className="drop-shadow-xs" />
      </div>

      <div className="flex flex-col leading-tight">
        <div className="flex items-center gap-1.5">
          <span className={`${sizeConfig.title} font-extrabold tracking-tight ${isDarkText ? 'text-[#0a4427]' : 'text-white'}`}>
            e<span className="text-slate-400 font-normal">-</span>Absensi
          </span>
          <span className={`${sizeConfig.tag} font-semibold px-1 py-0.5 rounded ${isDarkText ? 'bg-amber-100 text-amber-800' : 'bg-amber-400/20 text-amber-400'} uppercase tracking-wider`}>
            Web
          </span>
        </div>
        {showSubtitle && (
          <span className={`${sizeConfig.subtitle} font-medium tracking-wide mt-0.5 ${isDarkText ? 'text-slate-500' : 'text-emerald-100/70'}`}>
            PT ETAM BERSAMA LESTARI
          </span>
        )}
      </div>
    </div>
  );
};
