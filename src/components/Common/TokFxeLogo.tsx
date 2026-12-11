import React from 'react';

interface TokFxeLogoProps {
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showText?: boolean;
  showArabic?: boolean;
  className?: string;
  onClick?: () => void;
}

export const TokFxeLogo: React.FC<TokFxeLogoProps> = ({
  size = 'md',
  showText = true,
  showArabic = false,
  className = '',
  onClick,
}) => {
  const sizeMap = {
    sm: { box: 'w-8 h-8', text: 'text-sm', badge: 'text-[9px]' },
    md: { box: 'w-10 h-10', text: 'text-base', badge: 'text-[10px]' },
    lg: { box: 'w-14 h-14', text: 'text-xl', badge: 'text-xs' },
    xl: { box: 'w-24 h-24', text: 'text-2xl', badge: 'text-sm' },
  };

  const currentSize = sizeMap[size];

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      onKeyDown={onClick ? (event) => {
        if (event.key === 'Enter' || event.key === ' ') onClick();
      } : undefined}
      aria-label="Tok Fxe"
      className={`inline-flex items-center gap-2 select-none ${onClick ? 'cursor-pointer active:scale-95 transition-transform' : ''} ${className}`}
    >
      <div className={`relative ${currentSize.box} shrink-0 rounded-xl p-[2px] bg-gradient-to-br from-[#D42BFF] via-[#00CFFF] to-[#FF315D] shadow-[0_0_16px_rgba(0,207,255,0.28)]`}>
        <img
          src="/icon.svg"
          alt="شعار Tok Fxe"
          className="w-full h-full rounded-[10px] object-cover"
          draggable={false}
        />
      </div>

      {showText && (
        <div className="flex flex-col leading-none">
          <div className="flex items-center tracking-tight font-heading font-black">
            <span className={`${currentSize.text} text-white`}>Tok</span>
            <span className={`${currentSize.text} text-[#FF8A35] ml-1 drop-shadow-[0_0_8px_rgba(255,100,45,0.55)]`}>
              Fxe
            </span>
          </div>
          {showArabic && (
            <span className={`${currentSize.badge} text-slate-400 font-bold tracking-wider mt-0.5`}>
              توك فيكس
            </span>
          )}
        </div>
      )}
    </div>
  );
};
